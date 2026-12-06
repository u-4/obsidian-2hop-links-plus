import type { App } from "obsidian";

export interface LinkRankOptions {
  rankWeakDaily: boolean;
  rankDownFolders: string[];
  iterations?: number;
  damping?: number;
}

export interface LinkRankResult {
  ranks: Map<string, number>;
  maxRank: number;
}

const RANK_MAX_AGE_MS = 5 * 60 * 1000;

export function inFolders(path: string, folders: readonly string[]): boolean {
  for (let i = 0; i < folders.length; i++) {
    const folder = folders[i];
    if (!folder) continue;
    if (path === folder || path.startsWith(folder + "/")) return true;
  }
  return false;
}

/** Reads the core Daily Notes plugin folder if configured (feature-detected). */
export function dailyFolderOf(app: App): string | null {
  const internalPlugins = (
    app as unknown as {
      internalPlugins?: {
        plugins?: Record<
          string,
          { instance?: { options?: { folder?: unknown } } }
        >;
      };
    }
  ).internalPlugins;
  const folder = internalPlugins?.plugins?.["daily-notes"]?.instance?.options
    ?.folder;
  return typeof folder === "string" && folder.trim()
    ? folder.trim().replace(/\/+$/, "") + "/"
    : null;
}

export function linkGraphSize(
  resolvedLinks: Record<string, Record<string, number>> | undefined,
  unresolvedLinks: Record<string, Record<string, number>> | undefined
): number {
  let size = 0;
  for (const links of [resolvedLinks, unresolvedLinks]) {
    if (!links) continue;
    const sources = Object.keys(links);
    size += sources.length;
    for (let i = 0; i < sources.length; i++) {
      const targets = links[sources[i]];
      if (targets) size += Object.keys(targets).length;
    }
  }
  return size;
}

/**
 * PageRank over resolved and unresolved Markdown links, aligned with
 * PalmWiki Home's linkRanks(): flat typed-array CSR adjacency, daily notes
 * pass on 0.25 of their weight, unresolved links connect notes that share
 * them, and configured archive folders keep a tenth of their final rank.
 */
export function computeLinkRanks(
  resolvedLinks: Record<string, Record<string, number>> | undefined,
  unresolvedLinks: Record<string, Record<string, number>> | undefined,
  options: {
    weakSources?: (path: string) => boolean;
    downFolders?: readonly string[];
    iterations?: number;
    damping?: number;
  } = {}
): LinkRankResult {
  const weakSources = options.weakSources ?? (() => false);
  const downFolders = options.downFolders ?? [];
  const iterations = options.iterations ?? 30;
  const damping = options.damping ?? 0.85;

  const index = new Map<string, number>();
  const paths: string[] = [];
  const addMd = (path: string) => {
    if (!path.endsWith(".md") || index.has(path)) return;
    index.set(path, paths.length);
    paths.push(path);
  };

  const resolved = resolvedLinks ?? {};
  const resolvedKeys = Object.keys(resolved);
  for (let i = 0; i < resolvedKeys.length; i++) {
    const from = resolvedKeys[i];
    addMd(from);
    const links = resolved[from];
    if (!links) continue;
    const targets = Object.keys(links);
    for (let j = 0; j < targets.length; j++) addMd(targets[j]);
  }

  const ranks = new Map<string, number>();
  const noteCount = paths.length;
  if (noteCount === 0) return { ranks, maxRank: 0 };

  const edgeFrom: number[] = [];
  const edgeTo: number[] = [];
  const unresolved = unresolvedLinks ?? {};
  const empty = new Map<string, number>();

  for (let i = 0; i < noteCount; i++) {
    const path = paths[i];
    const links = resolved[path];
    if (links) {
      const targets = Object.keys(links);
      for (let j = 0; j < targets.length; j++) {
        const to = targets[j];
        if (to === path) continue;
        const idx = index.get(to);
        if (idx !== undefined) {
          edgeFrom.push(i);
          edgeTo.push(idx);
        }
      }
    }
    const unres = unresolved[path];
    if (unres) {
      const names = Object.keys(unres);
      for (let j = 0; j < names.length; j++) {
        const name = names[j];
        let node = empty.get(name);
        if (node === undefined) {
          node = noteCount + empty.size;
          empty.set(name, node);
        }
        edgeFrom.push(i, node);
        edgeTo.push(node, i);
      }
    }
  }

  const n = noteCount + empty.size;
  const deg = new Int32Array(n);
  const edgeCount = edgeFrom.length;
  for (let e = 0; e < edgeCount; e++) deg[edgeFrom[e]]++;

  const offsets = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + deg[i];
  const targets = new Int32Array(edgeCount);
  const cursor = offsets.slice(0, n);
  for (let e = 0; e < edgeCount; e++) targets[cursor[edgeFrom[e]]++] = edgeTo[e];

  const factor = new Float64Array(n);
  const poolFactor = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const d = deg[i];
    const passed = i < noteCount && weakSources(paths[i]) ? 0.25 : 1;
    if (d === 0) {
      poolFactor[i] = 1;
    } else {
      poolFactor[i] = 1 - passed;
      factor[i] = (damping * passed) / d;
    }
  }

  let rank = new Float64Array(n).fill(1 / n);
  let next = new Float64Array(n);
  const base = (1 - damping) / n;
  for (let round = 0; round < iterations; round++) {
    next.fill(base);
    let pool = 0;
    for (let i = 0; i < n; i++) {
      const r = rank[i];
      const pf = poolFactor[i];
      if (pf) pool += r * pf;
      const start = offsets[i];
      const end = offsets[i + 1];
      if (start < end) {
        const share = r * factor[i];
        for (let e = start; e < end; e++) next[targets[e]] += share;
      }
    }
    const spread = (damping * pool) / n;
    for (let i = 0; i < n; i++) next[i] += spread;
    const swap = rank;
    rank = next;
    next = swap;
  }

  let maxRank = 0;
  for (let i = 0; i < noteCount; i++) {
    const path = paths[i];
    const value =
      downFolders.length > 0 && inFolders(path, downFolders)
        ? rank[i] / 10
        : rank[i];
    ranks.set(path, value);
    if (value > maxRank) maxRank = value;
  }
  return { ranks, maxRank };
}

/** Log-compressed PageRank in [0, 1] so giant hubs do not drown local context. */
export function normalizeLinkRank(rank: number, maxRank: number): number {
  if (rank <= 0 || maxRank <= 0) return 0;
  return Math.log1p(rank * 5000) / Math.log1p(maxRank * 5000);
}

interface CachedRanks {
  result: LinkRankResult;
  at: number;
  size: number;
  configKey: string;
}

export class LinkRankCache {
  private cache: CachedRanks | null = null;
  private dirty = false;

  markDirty(): void {
    this.dirty = true;
  }

  invalidate(): void {
    this.cache = null;
    this.dirty = false;
  }

  get(app: App, options: LinkRankOptions): LinkRankResult {
    const { resolvedLinks, unresolvedLinks } = app.metadataCache;
    const daily = options.rankWeakDaily ? dailyFolderOf(app) : null;
    const configKey = JSON.stringify([daily, options.rankDownFolders]);
    const now = Date.now();
    const cached = this.cache;
    if (cached && cached.configKey === configKey) {
      if (!this.dirty) return cached.result;
      if (now - cached.at < RANK_MAX_AGE_MS) {
        const size = linkGraphSize(resolvedLinks, unresolvedLinks);
        if (size === cached.size) return cached.result;
      }
    }
    const result = computeLinkRanks(resolvedLinks, unresolvedLinks, {
      weakSources: (path) => Boolean(daily && path.startsWith(daily)),
      downFolders: options.rankDownFolders,
      iterations: options.iterations,
      damping: options.damping,
    });
    this.cache = {
      result,
      at: now,
      size: linkGraphSize(resolvedLinks, unresolvedLinks),
      configKey,
    };
    this.dirty = false;
    return result;
  }
}
