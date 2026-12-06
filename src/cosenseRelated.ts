import type { SortOrder } from "./settings/sortOptions";
import { runSteps, Steps } from "./performance";

/**
 * Related-page ordering modelled on Cosense's related page list.
 *
 * - Links: pages the note links to and pages that link to the note.
 * - Groups ("2-hop"): one group per link in the note, in the order the links
 *   are written. A group lists other pages that share that link. Each page is
 *   shown once, under the first group it matches. Groups larger than
 *   LARGE_GROUP_SIZE move to the end, smallest first.
 * - New links: links to missing notes that no other page shares.
 *
 * The Related order ranks a page by its strongest relation to the note: the
 * note links to it, then it links to the note, then it shares one of the
 * note's links (earlier links in the note rank higher). Each relation adds a
 * small bonus, and ties go to the most recently modified page.
 */

export const LARGE_GROUP_SIZE = 100;
const RELATION_STEP = 100;

export interface Headword {
  /** LinkKey of the link target. */
  key: string;
  /** The link as written in the note, without subpath. */
  linkText: string;
  /** Path of the existing note, or null for a missing note. */
  path: string | null;
}

export interface PageInfo {
  title: string;
  mtime: number;
  ctime: number;
  linked: number;
}

export interface RelatedPage extends PageInfo {
  path: string;
  linkTo: boolean;
  linkFrom: boolean;
  score: number;
}

export interface RelatedGroup {
  headword: Headword;
  pages: RelatedPage[];
  /** All pages sharing the link, including those shown elsewhere. */
  size: number;
}

export interface RelatedResult {
  links: RelatedPage[];
  groups: RelatedGroup[];
  newLinks: Headword[];
}

export interface RankingContext {
  /** Log-normalized PageRank in [0, 1] for a note path. */
  rankNormOf: (path: string) => number;
  /** Number of notes linking to a link key (used for Adamic-Adar rarity weight). */
  keyDegreeOf: (key: string) => number;
  isDaily: (path: string) => boolean;
  isDown: (path: string) => boolean;
}

export interface RelatedInput {
  activePath: string;
  headwords: Headword[];
  linkTo: Iterable<string>;
  linkFrom: Iterable<string>;
  sourcesOf: (key: string) => Iterable<string>;
  /** Link keys of a page in its own note order (used by the Related order). */
  orderedKeysOf: (path: string) => readonly string[];
  /** Unordered link keys of a page, when already indexed. */
  outKeysOf?: (path: string) => ReadonlySet<string>;
  /** Ranking inputs used when sortOrder is "ranked". */
  ranking?: RankingContext;
  infoOf: (path: string) => PageInfo;
  isExcluded: (path: string) => boolean;
  sortOrder: SortOrder;
}

export function compareRelatedPages(
  sortOrder: SortOrder
): (a: RelatedPage, b: RelatedPage) => number {
  const byTitle = (a: RelatedPage, b: RelatedPage) =>
    a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
  switch (sortOrder) {
    case "related":
    case "ranked":
      return (a, b) => b.score - a.score || b.mtime - a.mtime || byTitle(a, b);
    case "modifiedDesc":
      return (a, b) => b.mtime - a.mtime || byTitle(a, b);
    case "createdDesc":
      return (a, b) => b.ctime - a.ctime || byTitle(a, b);
    case "mostLinkedDesc":
      return (a, b) => b.linked - a.linked || byTitle(a, b);
    case "titleAsc":
      return byTitle;
  }
}

export function buildRelatedPages(input: RelatedInput): RelatedResult {
  return runSteps(relatedPageSteps(input));
}

/**
 * buildRelatedPages as small steps. Each yield reports roughly how much work
 * the step did, so a caller can give the main thread back on big hub notes.
 */
export function* relatedPageSteps(input: RelatedInput): Steps<RelatedResult> {
  const { activePath, headwords } = input;
  const isCandidate = (path: string) =>
    path !== activePath && !input.isExcluded(path);

  const linkTo = new Set(Array.from(input.linkTo).filter(isCandidate));
  const linkFrom = new Set(Array.from(input.linkFrom).filter(isCandidate));
  const oneHop = new Set([...linkTo, ...linkFrom]);

  const headwordRank = new Map<string, number>();
  headwords.forEach((headword, index) => {
    if (!headwordRank.has(headword.key)) headwordRank.set(headword.key, index);
  });
  const rankCount = 2 + headwords.length;

  // Work done since the last yield: one per new page plus its links scanned.
  let cost = 0;
  const takeCost = (): number => {
    const done = cost + 1;
    cost = 0;
    return done;
  };

  const pages = new Map<string, RelatedPage>();
  const pageOf = (path: string): RelatedPage => {
    let page = pages.get(path);
    if (!page) {
      const isLinkTo = linkTo.has(path);
      const isLinkFrom = linkFrom.has(path);
      cost++;
      page = {
        path,
        ...input.infoOf(path),
        linkTo: isLinkTo,
        linkFrom: isLinkFrom,
        score:
          input.sortOrder === "related"
            ? relatedScore(path, isLinkTo, isLinkFrom)
            : input.sortOrder === "ranked"
            ? rankedScore(path, isLinkTo, isLinkFrom)
            : 0,
      };
      pages.set(path, page);
    }
    return page;
  };

  /**
   * Plan C (refined): preserves the direct-link hierarchy (outgoing links
   * before backlinks-only), demotes daily and archive notes, and orders within
   * each tier by rare shared-link overlap (Adamic-Adar) + log-compressed
   * unified PageRank.
   */
  function rankedScore(
    path: string,
    isLinkTo: boolean,
    isLinkFrom: boolean
  ): number {
    const ranking = input.ranking;
    let aa = 0;
    if (input.outKeysOf) {
      const outKeys = input.outKeysOf(path);
      cost += outKeys.size;
      if (outKeys.size <= headwordRank.size) {
        for (const key of outKeys) {
          if (headwordRank.has(key)) {
            const deg = Math.max(1, ranking?.keyDegreeOf(key) ?? 1);
            aa += 1 / Math.log2(2 + deg);
          }
        }
      } else {
        for (const key of headwordRank.keys()) {
          if (outKeys.has(key)) {
            const deg = Math.max(1, ranking?.keyDegreeOf(key) ?? 1);
            aa += 1 / Math.log2(2 + deg);
          }
        }
      }
    } else {
      const seen = new Set<string>();
      const keys = input.orderedKeysOf(path);
      cost += keys.length;
      for (const key of keys) {
        if (!headwordRank.has(key) || seen.has(key)) continue;
        seen.add(key);
        const deg = Math.max(1, ranking?.keyDegreeOf(key) ?? 1);
        aa += 1 / Math.log2(2 + deg);
      }
    }
    const daily = ranking?.isDaily(path) ?? false;
    const down = ranking?.isDown(path) ?? false;
    const mult = (daily ? 0.3 : 1.0) * (down ? 0.25 : 1.0);
    const aaTerm = Math.min(aa * 1.5, 2.5);
    const prTerm = (ranking?.rankNormOf(path) ?? 0) * 1.2;
    if (isLinkTo) {
      // Regular outgoing links always stay above backlinks-only notes;
      // outgoing links to daily/archive notes sit just below regular ones.
      const tier = daily || down ? 20 : 30;
      const mutualBonus = isLinkFrom ? 0.4 : 0;
      return tier + (mutualBonus + aaTerm + prTerm) * (daily || down ? mult : 1);
    }
    const tier = daily || down ? 0 : 10;
    return tier + (1.0 + aaTerm + prTerm) * mult;
  }

  function relatedScore(
    path: string,
    isLinkTo: boolean,
    isLinkFrom: boolean
  ): number {
    let firstRank: number | null = null;
    let relations = 0;
    if (isLinkTo) {
      firstRank = 0;
      relations++;
    }
    if (isLinkFrom) {
      if (firstRank === null) firstRank = 1;
      relations++;
    }
    if (input.outKeysOf) {
      const outKeys = input.outKeysOf(path);
      cost += outKeys.size;
      let sharedCount = 0;
      let onlyRank = -1;
      if (outKeys.size <= headwordRank.size) {
        for (const key of outKeys) {
          const rank = headwordRank.get(key);
          if (rank !== undefined) {
            sharedCount++;
            onlyRank = rank;
          }
        }
      } else {
        for (const [key, rank] of headwordRank) {
          if (outKeys.has(key)) {
            sharedCount++;
            onlyRank = rank;
          }
        }
      }
      relations += sharedCount;
      if (firstRank === null) {
        if (sharedCount === 1) {
          firstRank = 2 + onlyRank;
        } else if (sharedCount >= 2) {
          const ordered = input.orderedKeysOf(path);
          cost += ordered.length;
          for (const key of ordered) {
            const rank = headwordRank.get(key);
            if (rank !== undefined) {
              firstRank = 2 + rank;
              break;
            }
          }
        }
      }
    } else {
      const counted = new Set<string>();
      const keys = input.orderedKeysOf(path);
      cost += keys.length;
      for (const key of keys) {
        const rank = headwordRank.get(key);
        if (rank === undefined || counted.has(key)) continue;
        counted.add(key);
        firstRank ??= 2 + rank;
        relations++;
      }
    }
    return firstRank === null
      ? 0
      : (rankCount - firstRank) * RELATION_STEP + relations;
  }

  const compare = compareRelatedPages(input.sortOrder);
  const linkPages: RelatedPage[] = [];
  for (const path of oneHop) {
    linkPages.push(pageOf(path));
    yield takeCost();
  }
  const links = linkPages.sort(compare);

  const assigned = new Set<string>();
  const groups: RelatedGroup[] = [];
  const groupedKeys = new Set<string>();
  for (const headword of headwords) {
    if (groupedKeys.has(headword.key) || headword.path === activePath) continue;
    groupedKeys.add(headword.key);
    let size = 0;
    const groupPages: RelatedPage[] = [];
    // A copy, so the index may change while this gives the thread back.
    for (const path of Array.from(input.sourcesOf(headword.key))) {
      if (!isCandidate(path)) continue;
      size++;
      if (oneHop.has(path) || assigned.has(path)) continue;
      assigned.add(path);
      groupPages.push(pageOf(path));
      yield takeCost();
    }
    if (groupPages.length > 0) {
      groups.push({ headword, pages: groupPages.sort(compare), size });
    }
    yield takeCost();
  }

  const regular = groups.filter((group) => group.size <= LARGE_GROUP_SIZE);
  const large = groups
    .filter((group) => group.size > LARGE_GROUP_SIZE)
    .sort((a, b) => a.size - b.size);

  const shownGroupKeys = new Set(groups.map((group) => group.headword.key));
  const seenNewLinks = new Set<string>();
  const newLinks = headwords.filter((headword) => {
    if (headword.path !== null || shownGroupKeys.has(headword.key)) {
      return false;
    }
    if (seenNewLinks.has(headword.key)) return false;
    seenNewLinks.add(headword.key);
    return true;
  });

  return { links, groups: [...regular, ...large], newLinks };
}
