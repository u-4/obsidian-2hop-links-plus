import React from "react";
import { FileEntity } from "../model/FileEntity";
import { removeBlockReference } from "../utils";
import { App, Menu } from "obsidian";
import { getCardHoverHandler } from "../cardHover";
import { GetCardPreview, OpenPaneTarget } from "../types";
import type { CardPreview } from "../cardPreview";
import { getCardThumbnails, ThumbnailLease } from "../cardThumbnail";

interface LinkViewProps {
  fileEntity: FileEntity;
  onClick: (fileEntity: FileEntity, newLeaf?: OpenPaneTarget) => Promise<void>;
  getPreview: GetCardPreview;
  getTitle: (fileEntity: FileEntity, signal: AbortSignal) => Promise<string>;
  app: App;
}

// Start reading a card's excerpt a little before it scrolls into view.
const PREVIEW_ROOT_MARGIN = "200px";

type ViewportCallback = (isIntersecting: boolean) => void;

interface SharedViewportObserver {
  observer: IntersectionObserver;
  callbacks: Map<Element, ViewportCallback>;
}

const sharedViewportObservers = new WeakMap<Window, SharedViewportObserver>();
const coarsePointerByWindow = new WeakMap<Window, boolean>();

function isCoarsePointer(win: Window): boolean {
  const cached = coarsePointerByWindow.get(win);
  if (cached !== undefined) return cached;
  const matches = win.matchMedia?.("(pointer: coarse)").matches ?? false;
  coarsePointerByWindow.set(win, matches);
  return matches;
}

function observeCardViewport(
  ownerWindow: Window & typeof globalThis,
  element: Element,
  callback: ViewportCallback
): () => void {
  let shared = sharedViewportObservers.get(ownerWindow);
  if (!shared) {
    const callbacks = new Map<Element, ViewportCallback>();
    const observer = new ownerWindow.IntersectionObserver(
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) {
          if (entry.target) {
            callbacks.get(entry.target)?.(entry.isIntersecting);
          } else if (callbacks.size === 1) {
            for (const cb of callbacks.values()) cb(entry.isIntersecting);
          }
        }
      },
      { rootMargin: PREVIEW_ROOT_MARGIN }
    );
    shared = { observer, callbacks };
    sharedViewportObservers.set(ownerWindow, shared);
  }
  shared.callbacks.set(element, callback);
  shared.observer.observe(element);
  return () => {
    const current = sharedViewportObservers.get(ownerWindow);
    if (!current || !current.callbacks.delete(element)) return;
    if (typeof current.observer.unobserve === "function") {
      current.observer.unobserve(element);
    }
    if (current.callbacks.size === 0) {
      current.observer.disconnect();
      sharedViewportObservers.delete(ownerWindow);
    }
  };
}

interface LinkViewState {
  preview: CardPreview | null;
  isNearViewport: boolean;
  isImageBroken: boolean;
  /** Small image for a local image, while the card is near the screen. */
  thumbnailUrl: string | null;
  title: string | null;
  mouseDown: boolean;
  dragging: boolean;
  touchStart: number;
}

export default class LinkView extends React.Component<
  LinkViewProps,
  LinkViewState
> {
  private abortController: AbortController | null = null;
  private readonly cardRef = React.createRef<HTMLDivElement>();
  private unobserveViewport: (() => void) | null = null;
  private isNearViewport = false;
  private imageLease: { path: string; lease: ThumbnailLease } | null = null;
  isMobile: boolean;

  constructor(props: LinkViewProps) {
    super(props);
    this.state = {
      preview: null,
      isNearViewport: false,
      isImageBroken: false,
      thumbnailUrl: null,
      title: null,
      mouseDown: false,
      dragging: false,
      touchStart: 0,
    };
    this.isMobile = isCoarsePointer(window);
  }

  componentDidMount(): void {
    this.observeViewport();
    void this.loadCard();
  }

  componentDidUpdate(
    prevProps: LinkViewProps,
    prevState: Readonly<LinkViewState>
  ): void {
    if (this.fileEntityKey(prevProps.fileEntity) !== this.fileEntityKey()) {
      this.setState({ preview: null, isImageBroken: false, title: null });
      void this.loadCard();
    }
    if (
      prevState.preview !== this.state.preview ||
      prevState.isNearViewport !== this.state.isNearViewport ||
      prevState.isImageBroken !== this.state.isImageBroken
    ) {
      this.syncImageLease();
    }
  }

  componentWillUnmount(): void {
    this.abortController?.abort();
    this.unobserveViewport?.();
    this.unobserveViewport = null;
    this.releaseImage(false);
  }

  /**
   * Holds a thumbnail of the card's local image while the image is mounted,
   * and lets it go when the card leaves the screen or changes.
   */
  private syncImageLease(): void {
    const thumbnails = getCardThumbnails();
    const { preview, isNearViewport, isImageBroken } = this.state;
    const wanted = preview?.imagePath ?? null;
    const imageUrl = preview?.imageUrl ?? null;
    if (
      !thumbnails ||
      !wanted ||
      !imageUrl ||
      !isNearViewport ||
      isImageBroken
    ) {
      this.releaseImage();
      return;
    }
    if (this.imageLease?.path === wanted) return;
    this.releaseImage();
    const lease = thumbnails.acquire(wanted, imageUrl);
    this.imageLease = { path: wanted, lease };
    const show = (url: string | null) => {
      if (this.imageLease?.lease !== lease) return;
      if (url === null) {
        this.setState({ isImageBroken: true, thumbnailUrl: null });
      } else {
        this.setState({ thumbnailUrl: url });
      }
    };
    if (lease.url !== undefined) {
      show(lease.url);
    } else {
      void lease.ready.then(show);
    }
  }

  private releaseImage(updateState = true): void {
    if (!this.imageLease) return;
    this.imageLease.lease.release();
    this.imageLease = null;
    if (updateState && this.state.thumbnailUrl !== null) {
      this.setState({ thumbnailUrl: null });
    }
  }

  /** The URL the card's <img> shows now, if any. */
  private imageSource(): string | null {
    const preview = this.state.preview;
    if (!preview?.imageUrl) return null;
    return preview.imagePath && getCardThumbnails()
      ? this.state.thumbnailUrl
      : preview.imageUrl;
  }

  private observeViewport(): void {
    const element = this.cardRef.current;
    const ownerWindow = element?.ownerDocument.defaultView;
    if (!element || !ownerWindow || !("IntersectionObserver" in ownerWindow)) {
      this.isNearViewport = true;
      this.setState({ isNearViewport: true });
      return;
    }
    this.unobserveViewport = observeCardViewport(
      ownerWindow,
      element,
      (isNear) => {
        if (isNear === this.isNearViewport) return;
        this.isNearViewport = isNear;
        this.setState({ isNearViewport: isNear });
        if (isNear && this.state.preview === null) {
          void this.loadPreview();
        }
      }
    );
  }

  private fileEntityKey(fileEntity = this.props.fileEntity): string {
    return `${fileEntity.targetPath ?? ""}\n${fileEntity.linkText}\n${
      fileEntity.sourcePath
    }`;
  }

  private async loadCard(): Promise<void> {
    this.abortController?.abort();
    const abortController = new AbortController();
    this.abortController = abortController;
    const fileEntityKey = this.fileEntityKey();
    const title = await this.props.getTitle(
      this.props.fileEntity,
      abortController.signal
    );
    if (
      !abortController.signal.aborted &&
      fileEntityKey === this.fileEntityKey()
    ) {
      this.setState({ title });
    }
    if (this.isNearViewport) {
      await this.loadPreview();
    }
  }

  private async loadPreview(): Promise<void> {
    const abortController = this.abortController;
    if (!abortController || abortController.signal.aborted) return;
    const fileEntityKey = this.fileEntityKey();
    const preview = await this.props.getPreview(
      this.props.fileEntity,
      () => !abortController.signal.aborted && this.isNearViewport
    );
    if (
      preview &&
      !abortController.signal.aborted &&
      fileEntityKey === this.fileEntityKey()
    ) {
      this.setState({ preview, isImageBroken: false });
    }
  }

  async openFileWithOptions(options?: OpenPaneTarget): Promise<void> {
    await this.props.onClick(this.props.fileEntity, options);
  }

  private hoverLinkText(): string {
    return removeBlockReference(
      this.props.fileEntity.targetPath ?? this.props.fileEntity.linkText
    );
  }

  private draggedWikiLinkText(): string {
    return this.hoverLinkText().replace(/\.md$/i, "");
  }

  handleContextMenu = (event: React.MouseEvent | React.TouchEvent): void => {
    if ("button" in event && event.button !== 2) return;
    event.preventDefault();

    const clientX =
      "changedTouches" in event
        ? event.changedTouches[0].clientX
        : event.clientX;
    const clientY =
      "changedTouches" in event
        ? event.changedTouches[0].clientY
        : event.clientY;

    const menu = new Menu();

    menu.addItem((item) =>
      item.setTitle("Open link").onClick(async () => {
        await this.openFileWithOptions();
      })
    );

    menu.addItem((item) =>
      item.setTitle("Open in new tab").onClick(async () => {
        await this.openFileWithOptions("tab");
      })
    );

    menu.addItem((item) =>
      item.setTitle("Open to the right").onClick(async () => {
        await this.openFileWithOptions("split");
      })
    );

    menu.addItem((item) =>
      item.setTitle("Open in new window").onClick(async () => {
        await this.openFileWithOptions("window");
      })
    );

    menu.showAtPosition({ x: clientX, y: clientY });
  };

  // Cmd+hover opens the related-cards popup instead of Obsidian's page preview.
  onMouseEnter = (e: React.MouseEvent): void => {
    getCardHoverHandler()?.enter(
      e.currentTarget as HTMLElement,
      this.props.fileEntity,
      e.nativeEvent
    );
  };

  onMouseLeave = (e: React.MouseEvent): void => {
    getCardHoverHandler()?.leave(e.currentTarget as HTMLElement);
  };

  onMouseUpOrTouchEnd = async (
    event: React.MouseEvent | React.TouchEvent
  ): Promise<void> => {
    const longPress = Date.now() - this.state.touchStart >= 500;
    if (longPress && !this.state.dragging) {
      this.handleContextMenu(event);
    } else if (!this.state.dragging) {
      await this.props.onClick(this.props.fileEntity);
    }
    this.setState({ touchStart: 0, dragging: false });
  };

  render(): JSX.Element {
    return (
      <div
        ref={this.cardRef}
        className="twohop-links-box twohop-links-card"
        onTouchStart={() => {
          this.setState({ touchStart: Date.now() });
        }}
        onTouchMove={() => {
          if (Date.now() - this.state.touchStart < 200) {
            this.setState({ dragging: true });
          }
        }}
        onTouchEnd={this.onMouseUpOrTouchEnd}
        onTouchCancel={() => {
          this.setState({ touchStart: 0, dragging: false });
        }}
        onMouseDown={(event) => {
          if (this.isMobile) return;
          if (event.button === 0) {
            this.setState({ mouseDown: true });
          }
        }}
        onMouseUp={(event) => {
          if (this.isMobile) return;
          if (event.button === 1) {
            this.openFileWithOptions("tab");
          } else if (event.button === 0 && !this.state.dragging) {
            this.props.onClick(this.props.fileEntity);
          }
          this.setState({ mouseDown: false, dragging: false });
        }}
        onContextMenu={this.handleContextMenu}
        onMouseEnter={this.onMouseEnter}
        onMouseLeave={this.onMouseLeave}
        draggable="true"
        onDragStart={(event) => {
          event.dataTransfer.setData(
            "text/plain",
            `[[${this.draggedWikiLinkText()}]]`
          );
        }}
      >
        <div className="twohop-links-box-title">{this.state.title}</div>
        {this.state.preview?.imageUrl && !this.state.isImageBroken && (
          <div className="twohop-links-box-media">
            {/* Keep the frame and cached preview; only mount the image nearby. */}
            {this.state.isNearViewport && this.imageSource() && (
              <img
                src={this.imageSource() ?? undefined}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => this.setState({ isImageBroken: true })}
              />
            )}
          </div>
        )}
        <div className="twohop-links-box-preview">
          {this.state.preview?.text}
        </div>
      </div>
    );
  }
}
