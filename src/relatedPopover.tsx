// Light popups for related cards: Cmd+hover on a card opens the note's related
// cards above a read-only preview. Cmd+hover on a card or link inside a popup
// opens the next popup, so notes can be followed; clicking inside hands over to
// Hover Editor (or Obsidian's page preview) through the hover-link event.
// Adapted from CardPopover in palmwiki-home/main.js (1.7.1, commit c0db2d0).
import { Keymap, Scope, TFile } from "obsidian";
import React from "react";
import ReactDOM from "react-dom";
import type TwohopLinksPlugin from "./main";
import { FileEntity } from "./model/FileEntity";
import { NotePreview, PreviewFocus } from "./notePreview";
import LinkView from "./ui/LinkView";

export const HOVER_EDIT_SOURCE = "2hop-links-edit";
const MARGIN = 8;
const POPOVER_WIDTH = 560;
const POPOVER_HEIGHT = 600;
const MIN_HEIGHT = 240;
const OPEN_DELAY_MS = 60;
const SWITCH_DELAY_MS = 150;
const CLOSE_DELAY_MS = 300;
// Hover-only mode: open after the pointer rests this long on a card or link,
// and not right after typing.
export const HOVER_REST_MS = 300;
export const TYPING_PAUSE_MS = 1000;

// A deeper popup closes this long after the pointer goes back to the popup
// below it (anywhere but the link or card it came from).
export const CHILD_CLOSE_DELAY_MS = 250;

export type PopupTrigger = "mod" | "hover";
export type PopupCardsPosition = "above" | "below" | "auto";

/**
 * How long to wait before opening a popup for the pointed-at anchor, or null
 * to not open. Cmd/Ctrl opens quickly in both modes. Hover-only mode opens
 * when the pointer rests (each move restarts the wait), never while a mouse
 * button is down (dragging, selecting) or just after typing.
 */
export function hoverOpenDelay(input: {
  trigger: PopupTrigger;
  isMod: boolean;
  buttons: number;
  msSinceTyping: number;
}): number | null {
  if (input.isMod) return OPEN_DELAY_MS;
  if (input.trigger !== "hover") return null;
  if (input.buttons !== 0) return null;
  if (input.msSinceTyping < TYPING_PAUSE_MS) return null;
  return HOVER_REST_MS;
}

/** Whether the related cards go below the preview. */
export function cardsBelowPreview(
  position: PopupCardsPosition,
  isAbove: boolean
): boolean {
  if (position === "below") return true;
  // Auto keeps the preview next to the pointer and the cards on the far side.
  if (position === "auto") return !isAbove;
  return false;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Placement {
  left: number;
  top: number;
  width: number;
  height: number;
  /** True when the popup opens above its anchor: the cards go at its bottom. */
  isAbove: boolean;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(min, value), Math.max(min, max));

// How far a card's popup overlaps the card's corner (as in PalmWiki Home).
const CORNER_OVERLAP = 20;

/**
 * Where a popup goes, by the free space around its anchor.
 *
 * A card's popup opens off one of the card's corners, overlapping it a little
 * so it reads as belonging to the card while the cards beside and below stay
 * free to point at: bottom-right first, then top-right, bottom-left and
 * top-left, taking the first that fits (as PalmWiki Home 1.7.3 does), or the
 * one with the most room. A link's popup goes below the link when there is
 * room, otherwise above, and shrinks to the larger space.
 */
export function placePopover(
  anchor: Rect,
  viewport: { width: number; height: number },
  beside: boolean
): Placement {
  const width = Math.min(POPOVER_WIDTH, viewport.width - 2 * MARGIN);
  const maxHeight = Math.min(POPOVER_HEIGHT, viewport.height - 2 * MARGIN);
  if (beside) {
    const height = maxHeight;
    const o = CORNER_OVERLAP;
    const corners: Array<{ left: number; top: number; isAbove: boolean }> = [
      { left: anchor.right - o, top: anchor.bottom - o, isAbove: false },
      { left: anchor.right - o, top: anchor.top + o - height, isAbove: true },
      { left: anchor.left + o - width, top: anchor.bottom - o, isAbove: false },
      {
        left: anchor.left + o - width,
        top: anchor.top + o - height,
        isAbove: true,
      },
    ];
    const room = (corner: { left: number; top: number }) =>
      Math.max(
        0,
        Math.min(corner.left + width, viewport.width - MARGIN) -
          Math.max(corner.left, MARGIN)
      ) *
      Math.max(
        0,
        Math.min(corner.top + height, viewport.height - MARGIN) -
          Math.max(corner.top, MARGIN)
      );
    const best =
      corners.find((corner) => room(corner) === width * height) ??
      corners.reduce((a, b) => (room(b) > room(a) ? b : a));
    return {
      left: clamp(best.left, MARGIN, viewport.width - MARGIN - width),
      top: clamp(best.top, MARGIN, viewport.height - MARGIN - height),
      width,
      height,
      isAbove: best.isAbove,
    };
  }

  const spaceBelow = viewport.height - MARGIN - (anchor.bottom + 4);
  const spaceAbove = anchor.top - 4 - MARGIN;
  let top: number;
  let height: number;
  let isAbove = false;
  if (spaceBelow >= maxHeight) {
    top = anchor.bottom + 4;
    height = maxHeight;
  } else if (spaceAbove >= maxHeight) {
    height = maxHeight;
    top = anchor.top - 4 - height;
    isAbove = true;
  } else if (spaceBelow >= spaceAbove) {
    height = Math.max(Math.min(maxHeight, MIN_HEIGHT), spaceBelow);
    top = anchor.bottom + 4;
  } else {
    height = Math.max(Math.min(maxHeight, MIN_HEIGHT), spaceAbove);
    top = anchor.top - 4 - height;
    isAbove = true;
  }
  return {
    left: clamp(anchor.left, MARGIN, viewport.width - MARGIN - width),
    top: clamp(top, MARGIN, viewport.height - MARGIN - height),
    width,
    height,
    isAbove,
  };
}

interface PopoverEntry {
  el: HTMLElement;
  cardsEl: HTMLElement;
  preview: NotePreview;
  file: TFile;
  anchor: HTMLElement;
}

interface HoverTarget {
  anchor: HTMLElement;
  file: TFile;
  /** Where the anchor points to inside the file, as a note path or heading. */
  revealPath?: string;
  heading?: string;
}

export class RelatedPopover {
  private stack: PopoverEntry[] = [];
  private hovered: HoverTarget | null = null;
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private keyDoc: Document | null = null;
  private readonly scope: Scope;
  private isScoped = false;

  constructor(private readonly plugin: TwohopLinksPlugin) {
    // Obsidian takes Escape before page listeners, so popups hold a key scope.
    this.scope = new Scope(plugin.app.scope);
    this.scope.register([], "Escape", () => {
      this.close();
      return false;
    });
  }

  private lastTypedAt = 0;
  private lastButtons = 0;
  private lastClientX = Number.NaN;
  private lastClientY = Number.NaN;
  private lastPointerDoc: Document | null = null;
  private lastScreenX = Number.NaN;
  private lastScreenY = Number.NaN;

  private get trigger(): PopupTrigger {
    return this.plugin.settings.popupTrigger === "hover" ? "hover" : "mod";
  }

  /** Typing (not Cmd/Ctrl alone) holds hover-only popups back for a moment. */
  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (["Meta", "Control", "Shift", "Alt"].includes(event.key)) return;
    this.lastTypedAt = Date.now();
    this.cancelOpen();
  };

  /**
   * Hover-only mode opens a popup once the pointer rests on the anchor. Only
   * real pointer movement counts, so content scrolling under a still pointer
   * or a new note appearing under it opens nothing.
   */
  readonly onPointerMove = (event: MouseEvent): void => {
    this.lastButtons = event.buttons;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    this.lastPointerDoc = (event.target as Node | null)?.ownerDocument ?? null;
    if (!this.hovered && this.stack.length === 0) return;
    // The browser also reports a move when content scrolls or shifts under a
    // still pointer (for example when a new popup scrolls to its highlighted
    // line). Only a change of the pointer's screen position counts.
    if (
      event.screenX === this.lastScreenX &&
      event.screenY === this.lastScreenY
    ) {
      return;
    }
    this.lastScreenX = event.screenX;
    this.lastScreenY = event.screenY;
    this.trackReturnToParent(event.target);
    if (this.trigger !== "hover") return;
    const target = this.hovered;
    if (!target || !(event.target instanceof Node)) return;
    if (!target.anchor.contains(event.target)) return;
    const level = this.levelToOpen(target.anchor);
    if (level === null || this.stack[level]?.anchor === target.anchor) return;
    const delay = hoverOpenDelay({
      trigger: this.trigger,
      isMod: Keymap.isModifier(event, "Mod"),
      buttons: event.buttons,
      msSinceTyping: Date.now() - this.lastTypedAt,
    });
    if (delay === null) {
      this.cancelOpen();
      return;
    }
    this.schedule(() => {
      if (
        this.hovered !== target ||
        this.lastButtons !== 0 ||
        Date.now() - this.lastTypedAt < TYPING_PAUSE_MS
      ) {
        return;
      }
      this.openFor(target);
    }, delay);
  };

  private childCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private childCloseLevel: number | null = null;

  /**
   * Back on a lower popup, away from the link or card that opened the popup
   * above it: close the popups above after a short pause, so crossing the
   * lower popup on the way up does not close them.
   */
  private trackReturnToParent(target: EventTarget | null): void {
    if (this.stack.length < 2 || !(target instanceof Node)) {
      this.cancelChildClose();
      return;
    }
    let level = -1;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      if (this.stack[i].el.contains(target)) {
        level = i;
        break;
      }
    }
    const child = this.stack[level + 1];
    if (level < 0 || !child || child.anchor.contains(target)) {
      this.cancelChildClose();
      return;
    }
    if (this.childCloseLevel === level + 1) return;
    this.cancelChildClose();
    this.childCloseLevel = level + 1;
    this.childCloseTimer = setTimeout(() => {
      this.childCloseTimer = null;
      this.childCloseLevel = null;
      // Only the popup that was there when the pointer came back.
      if (this.stack[level + 1] === child) this.closeFrom(level + 1);
    }, CHILD_CLOSE_DELAY_MS);
  }

  private cancelChildClose(): void {
    if (this.childCloseTimer !== null) clearTimeout(this.childCloseTimer);
    this.childCloseTimer = null;
    this.childCloseLevel = null;
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key !== "Meta" && event.key !== "Control") return;
    const target = this.hovered;
    if (target && this.levelToOpen(target.anchor) !== null) {
      this.schedule(() => this.openFor(target), OPEN_DELAY_MS);
    }
  };

  /** A card or link under the pointer. Cmd opens its popup. */
  enter(
    anchor: HTMLElement,
    file: TFile,
    event: MouseEvent,
    hint: { revealPath?: string; heading?: string } = {}
  ): void {
    const target: HoverTarget = { anchor, file, ...hint };
    this.hovered = target;
    this.cancelClose();
    this.listen(anchor.ownerDocument);
    const level = this.levelToOpen(anchor);
    if (level === null || this.stack[level]?.anchor === anchor) return;
    if (Keymap.isModifier(event, "Mod")) {
      this.schedule(() => this.openFor(target), OPEN_DELAY_MS);
    } else if (
      this.trigger === "mod" &&
      level === 0 &&
      this.stack.length > 0 &&
      anchor.classList.contains("twohop-links-card")
    ) {
      // While a popup is open, pointing at another card switches to it,
      // a little slower so crossing a card on the way does not.
      this.schedule(() => this.openFor(target), SWITCH_DELAY_MS);
    }
  }

  leave(anchor: HTMLElement): void {
    if (this.hovered?.anchor === anchor) this.hovered = null;
    this.cancelOpen();
    // Inside a popup the pointer is still over it; the popup's own mouseleave
    // closes the stack when the pointer really goes away.
    if (anchor.closest(".twohop-popover")) return;
    if (this.stack.length > 0) this.scheduleClose();
  }

  /**
   * After opening another note (for example by clicking the link a popup came
   * from), look again at what is under the pointer: popups stay only while
   * the pointer is on them or on the link or card they came from.
   */
  recheckAfterNavigation(): void {
    if (this.stack.length === 0) return;
    if (this.hovered && !this.hovered.anchor.isConnected) this.hovered = null;
    const root = this.stack[0];
    const doc = this.lastPointerDoc ?? root.anchor.ownerDocument;
    const under = Number.isFinite(this.lastClientX)
      ? doc.elementFromPoint(this.lastClientX, this.lastClientY)
      : null;
    const isOnPopups =
      !!under &&
      ((root.anchor.isConnected && root.anchor.contains(under)) ||
        this.stack.some((entry) => entry.el.contains(under)));
    if (!isOnPopups) this.close();
  }

  isOpen(): boolean {
    return this.stack.length > 0;
  }

  close(): void {
    this.cancelClose();
    this.cancelOpen();
    this.cancelChildClose();
    this.closeFrom(0);
    if (this.isScoped) {
      this.plugin.app.keymap.popScope(this.scope);
      this.isScoped = false;
    }
  }

  dispose(): void {
    this.close();
    this.hovered = null;
    this.keyDoc?.removeEventListener("keydown", this.onKey, true);
    this.keyDoc = null;
  }

  /** The stack level a popup for this anchor opens at, or null. */
  private levelToOpen(anchor: HTMLElement): number | null {
    for (let level = this.stack.length - 1; level >= 0; level--) {
      if (this.stack[level].el.contains(anchor)) return level + 1;
    }
    return anchor.closest(".twohop-popover") ? null : 0;
  }

  private openFor(target: HoverTarget): void {
    if (!target.anchor.isConnected) return;
    const level = this.levelToOpen(target.anchor);
    if (level === null) return;
    // The preview shows where the note links back to where the pointer came
    // from: the link the card stands for, the popup's note, or the open note.
    const contextPath =
      level > 0
        ? this.stack[level - 1]?.file.path
        : this.plugin.app.workspace.getActiveFile()?.path;
    const linkTargets = [target.revealPath, contextPath].filter(
      (path): path is string => Boolean(path) && path !== target.file.path
    );
    this.open(level, target.anchor, target.file, {
      heading: target.heading,
      linkTargets,
    });
  }

  private open(
    level: number,
    anchor: HTMLElement,
    file: TFile,
    focus: PreviewFocus
  ): void {
    this.closeFrom(level);
    this.cancelChildClose();
    const doc = anchor.ownerDocument;
    this.listen(doc);
    const el = doc.createElement("div");
    el.className = "twohop-popover";
    const cardsEl = doc.createElement("div");
    cardsEl.className = "twohop-popover-cards";
    const previewEl = doc.createElement("div");
    previewEl.className = "twohop-popover-preview markdown-rendered";
    el.append(cardsEl, previewEl);
    const preview = new NotePreview(
      this.plugin.app,
      previewEl,
      (linkText, sourcePath, event) => {
        this.close();
        void this.plugin.app.workspace.openLinkText(
          linkText,
          sourcePath,
          Keymap.isModEvent(event)
        );
      }
    );
    const entry: PopoverEntry = { el, cardsEl, preview, file, anchor };

    el.addEventListener("mouseenter", () => this.cancelClose());
    el.addEventListener("mouseleave", () => this.scheduleClose());
    // Links in the preview open the next popup here; stop Obsidian's own page
    // preview (Hover Editor) from opening on Cmd as well.
    previewEl.addEventListener(
      "mouseover",
      (event) => {
        const link = (event.target as HTMLElement | null)?.closest?.(
          "a.internal-link"
        ) as HTMLAnchorElement | null;
        if (!link) return;
        event.stopPropagation();
        const target = this.linkTarget(link, file);
        if (target) {
          const href = link.dataset.href || link.getAttribute("href") || "";
          // The innermost heading of "Note#A#B"; block links ("#^id") have none.
          const heading =
            href
              .split("|")[0]
              .split("#")
              .slice(1)
              .pop()
              ?.replace(/^\^.*/, "") ?? "";
          this.enter(link, target, event, { heading: heading || undefined });
        }
      },
      true
    );
    previewEl.addEventListener("mouseout", (event) => {
      const link = (event.target as HTMLElement | null)?.closest?.(
        "a.internal-link"
      );
      if (link instanceof HTMLElement) this.leave(link);
    });
    previewEl.addEventListener("click", (event) => {
      if (event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("a")) return;
      if (doc.defaultView?.getSelection()?.toString()) return;
      this.edit(entry);
    });

    if (!this.isScoped) {
      this.plugin.app.keymap.pushScope(this.scope);
      this.isScoped = true;
    }
    this.stack.push(entry);
    doc.body.append(el);
    const win = doc.defaultView;
    const placement = placePopover(
      anchor.getBoundingClientRect(),
      { width: win?.innerWidth ?? 1024, height: win?.innerHeight ?? 768 },
      anchor.classList.contains("twohop-links-card")
    );
    // The cards sit on the side of the preview nearest the anchor.
    el.classList.toggle(
      "is-cards-below",
      cardsBelowPreview(
        this.plugin.settings.popupCardsPosition ?? "above",
        placement.isAbove
      )
    );
    Object.assign(el.style, {
      left: `${placement.left}px`,
      top: `${placement.top}px`,
      width: `${placement.width}px`,
      height: `${placement.height}px`,
    });
    this.renderCards(entry);
    void preview.show(file, focus);
  }

  private renderCards(entry: PopoverEntry): void {
    const activePath = this.plugin.app.workspace.getActiveFile()?.path ?? "";
    const entities = this.plugin.links.getHoverLinks(entry.file, activePath);
    if (entities.length === 0) {
      entry.cardsEl.hidden = true;
      return;
    }
    ReactDOM.render(
      <>
        {entities.map((entity: FileEntity) => (
          <LinkView
            key={entity.key()}
            fileEntity={entity}
            onClick={async (fileEntity, newLeaf) => {
              this.close();
              await this.plugin.openFileEntity(fileEntity, newLeaf);
            }}
            getPreview={this.plugin.getCardPreview}
            getTitle={this.plugin.getCardTitle}
            app={this.plugin.app}
          />
        ))}
      </>,
      entry.cardsEl
    );
  }

  private linkTarget(link: HTMLAnchorElement, from: TFile): TFile | null {
    const href = link.dataset.href || link.getAttribute("href") || "";
    const path = href.split("#")[0].split("|")[0];
    const file = path
      ? this.plugin.app.metadataCache.getFirstLinkpathDest(path, from.path)
      : null;
    return file instanceof TFile && file.extension === "md" ? file : null;
  }

  /**
   * Hands the note to the page preview (Hover Editor) at the popup's place.
   * The anchor is the first popup's card, which stays in the document after
   * the popups close. The event carries Cmd so the hand-over also works when
   * the page preview setting requires Cmd for this source, and its position
   * is 20 px above the popup because Hover Editor opens 20 px below it.
   */
  private edit(entry: PopoverEntry): void {
    const rect = entry.el.getBoundingClientRect();
    const root = this.stack[0];
    const doc = root?.anchor.ownerDocument;
    this.close();
    if (!root || !doc) return;
    // An editor link may have been redrawn meanwhile; the page then anchors it.
    const targetEl = root.anchor.isConnected ? root.anchor : doc.body;
    const win = doc.defaultView ?? window;
    const event = new win.MouseEvent("mouseover", {
      clientX: rect.left,
      clientY: rect.top - 20,
      metaKey: true,
      ctrlKey: true,
      bubbles: true,
    });
    this.plugin.app.workspace.trigger("hover-link", {
      event,
      source: HOVER_EDIT_SOURCE,
      hoverParent: { hoverPopover: null },
      targetEl,
      linktext: entry.file.path,
      sourcePath: "",
    });
  }

  private listen(doc: Document): void {
    if (this.keyDoc === doc) return;
    this.keyDoc?.removeEventListener("keydown", this.onKey, true);
    this.keyDoc = doc;
    doc.addEventListener("keydown", this.onKey, true);
  }

  private schedule(fn: () => void, delay: number): void {
    this.cancelOpen();
    this.openTimer = setTimeout(() => {
      this.openTimer = null;
      fn();
    }, delay);
  }

  private cancelOpen(): void {
    if (this.openTimer !== null) {
      clearTimeout(this.openTimer);
      this.openTimer = null;
    }
  }

  private scheduleClose(): void {
    this.cancelClose();
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      this.close();
    }, CLOSE_DELAY_MS);
  }

  private cancelClose(): void {
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private closeFrom(level: number): void {
    while (this.stack.length > level) {
      const entry = this.stack.pop() as PopoverEntry;
      ReactDOM.unmountComponentAtNode(entry.cardsEl);
      entry.preview.dispose();
      entry.el.remove();
    }
  }
}
