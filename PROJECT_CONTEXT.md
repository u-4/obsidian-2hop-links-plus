# Project context

## Current state

- This is a public community fork based on `2hop-links-plus` 0.37.0.
- The Git history is rooted in the upstream `0.37.0` tag; local improvements are
  maintained on `main`.
- Version `0.51.0` adds the optional Ranked (PageRank) sort. Related remains the default.
  See [the release notes](docs/releases/0.51.0.md) for ranking and settings.
- Version `0.49.4` rechecks popups after opening a note and hides the title row when the pointer leaves or the note scrolls. The title-bar button
  (`scrollNavigation.ts`) switches icon by destination, has an elevator-style
  look (`--twohop-elevator-*`), and in side-pane mode reveals the 2-hop pane or
  restores the previous tab/collapsed sidebar (`togglePane` in `main.tsx`,
  icon kept current by a ResizeObserver on the pane). 0.48.x added hover-only
  popups, the sticky title and card row position.
- 0.45.x made cards lazy and PalmWiki-shaped. Cards load excerpts and images only
  near the viewport through a shared preview store (two reads at a time,
  remembered per note version), and use PalmWiki Home's card shape. The
  excerpt, first-image rule and preview store are copied from
  `palmwiki-home/main.js`; keep them in step. Theme CSS may set the
  `--cosense-card-*` variables.
- 0.44.0 replaced the guessed related score and PageRank-style ranking with
  Cosense's related-page order and one vault link index.
- A three-step plan (0.43.0 stability, 0.44.0 Cosense-style Related order,
  0.45.0 lazy cards aligned with PalmWiki Home) was agreed on 2026-10-04.
- The repository is intended for source development, review, and reproducible releases.

## 0.41.1 Markdown host readiness fix

- Inline rendering now waits for the active Markdown view's real injection host
  when Obsidian is still replacing a custom `ItemView` with `MarkdownView`.
- The wait is bounded, uses the target element's `ownerDocument.defaultView`,
  and is cancelled when the active leaf or file changes, inline display is
  disabled, separate-pane mode is selected, or the plugin unloads.
- Readiness follows only the currently selected Markdown mode, while injection
  and cleanup still cover both source and preview hosts. This prevents an old
  hidden host from completing the wait and prevents hidden stale content from
  reappearing after a mode switch.
- The plugin does not emit duplicate `file-open` or `active-leaf-change` events.
  This keeps the fix independent of PalmWiki Home and applicable to any custom
  view that opens a Markdown note through Obsidian's public APIs.
- Assisted checks in Obsidian 1.12.7 covered Live Preview, Reading view, Source
  mode, switching to a different note without hidden stale cards, all-mode
  cleanup while separate-pane display was enabled, a five-second mode switch
  after plugin disable, and clean restoration after re-enabling the plugin.
  Split and pop-out checks remain for a later compatibility pass.

## 0.41.1 scroll-to-top reliability fix

- The upper-right scroll action keeps its smooth initial return, then performs a
  bounded position check so a CodeMirror reflow or interrupted native smooth
  scroll cannot leave the note at an intermediate position.
- Follow-up corrections are limited to the same file and Markdown mode and are
  cancelled as soon as wheel, touch, pointer, or keyboard input shows that the
  user has taken over scrolling.
- Deterministic tests simulate an interrupted smooth return and verify both the
  final top alignment and cancellation after manual scroll intent.

## 0.42.0 responsive toolbar and related-region integration

- Search, settings, and temporary sorting remain on one row. The search surface
  expands in place, while narrow panes use 44 px controls and two readable card
  columns.
- The temporary sort control opens an Obsidian menu, marks the current value,
  and shows an accent dot only when it differs from the configured default.
- Light and dark menu surfaces use explicit readable foreground and background
  colors. Search captures the pre-filter result height once so the toolbar does
  not jump when the visible card count changes.
- Inline results expose stable document-footer classes and data attributes for
  optional theme CSS. Injection and cleanup continue to cover all Markdown mode
  hosts without making the plugin depend on the external CSS.
- Closing an active separate 2-hop pane restores a suitable Markdown leaf only
  when it belongs to the same workspace container and Obsidian has not already
  selected another leaf.

## Confirmed behavior

The maintainer has confirmed that switching ordinary or pinned note tabs updates
the 2-hop view and that Hover Preview / Hover Editor popups do not change its
active-note target.

## Version 0.39.1 acceptance record

- On 2026-07-11, the maintainer reported no problems in the test-Vault manual
  checks and approved proceeding with the release.
- The maintainer specifically confirmed that the settings default sort and the
  temporary per-view sort remain independent.
- Assisted UI checks covered body search, frontmatter links, valid and invalid
  Canvas data, Canvas backlinks, and the toolbar controls.
- Local build, lint, dependency audit, and pull-request Validate/CodeQL checks
  completed successfully. See `docs/reviews/04_MANUAL_TEST_NOTES.md` for the
  detailed record and residual platform-specific risks.

## Version 0.40.0 acceptance record

- On 2026-07-12, the maintainer reported no problems in the dedicated test-Vault
  manual checks and approved proceeding with the release.
- The performance release keeps ranking behavior while reducing repeated work
  during startup and rapid tab switching.
- Automated checks cover startup-delay gating, event coalescing, A → B → A
  result reuse, graph reuse and invalidation, Canvas scan avoidance when hidden,
  and cancellation of a superseded gather.

## Version 0.41.0 acceptance record

- On 2026-07-12, the maintainer requested publication after reporting no
  problems in the dedicated test-Vault checks for this interface update.
- Assisted UI checks in Obsidian 1.12.7 confirmed the upper-right control's
  round trip in both Live Preview and Reading view, cleanup in non-Markdown
  views, and correct behavior across split leaves.
- Settings no longer contain the removed left-side Home control; this plugin
  now owns only the upper-right inline scroll control.
- The behavior candidate was installed from only `main.js`, `manifest.json`,
  and `styles.css`, with matching checksums at deployment; release version
  metadata was finalized afterward.
- A clean lockfile install, production build, eight automated tests, ESLint,
  whitespace validation, dependency audit, and the synthetic benchmark all
  completed successfully before publication.

## Version 0.41.1 acceptance record

- On 2026-07-13, the maintainer approved release after the custom-view
  first-open compatibility fix and the scroll-to-top reliability fix were
  deployed to the dedicated test Vault.
- Assisted UI checks in Obsidian 1.12.7 covered first-open navigation from
  PalmWiki Home and Obsidian views, Live Preview, Reading view, Source mode,
  repeated long-note round trips, stale-content cleanup, plugin disable and
  re-enable, and manual scroll takeover during a pending top correction.
- The release keeps the public Obsidian navigation APIs and has no PalmWiki
  imports, settings, DOM selectors, or runtime dependency.

## Version 0.42.0 acceptance record

- On 2026-07-15, the maintainer reviewed the responsive interface work, reported
  no apparent problems with the completed feature set, and requested publication.
- The candidate was exercised in the dedicated test Vault and the maintainer's
  PalmWiki environment during the mobile and tablet layout iterations. Optional
  Cosense-style page-card CSS remains maintained outside this repository.
- Automated release checks cover compact-search clearing, the complete checked
  sort menu, temporary-sort indication, search-height reservation, stale-menu
  protection, and safe inline restoration after closing a separate pane.

## Deployment and rollback

- Do not store personal Vault content or paths in this repository.
- Back up the installed plugin directory before replacing release files.
- Deploy only `main.js`, `manifest.json`, and `styles.css` unless a release says otherwise.
- Restore the backed-up three files and reload Obsidian to roll back.

See `AGENTS.md` for operating rules, `docs/MAINTENANCE.md` for build and deploy
steps, and `docs/IMPLEMENTATION_HISTORY.md` for the feature history.
