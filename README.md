# 2Hop Links Plus — Cosense-style community fork

[日本語](#日本語) | [English](#english)

## 日本語

このリポジトリは、Obsidian プラグイン
[2Hop Links Plus](https://github.com/L7Cy/obsidian-2hop-links-plus) `0.37.0`
を基にした、非公式のコミュニティ fork です。関連ノートをたどる操作を
Cosense / Scrapbox に近づけるため、Cosense と同じ関連ページの並べ方、カード検索、
リンク元行へのジャンプなどを追加しています。

### 主な追加機能

- Cosense と同じ関連ページの並べ方。Links（リンク先とリンク元）、本文のリンク順に並ぶ
  2-hop のまとまり（各ノートは最初のまとまりに1回だけ）、New Links
- 並べ替えはRelated、Ranked (PageRank)、Modified、Created、Most linked、Titleの6種類です。
- 設定画面の既定ソートとは別に、現在の 2-hop 表示だけを一時的に
  並び替えられる、チェック付きのコンパクトなソートメニュー
- タイトル、パス、別名、タグ、リンク、必要に応じて本文を対象にしたカード検索
- iPhone や狭い分割ペインでも、横幅いっぱいのコンパクトな検索面・設定・ソートを
  一行に保ち、カードを読みやすい 2 列へ整えるレスポンシブ表示
- 既定と異なる一時ソートを示すアクセント色のドットと、ライト／ダークで読みやすい
  ソートメニュー
- 2-hop カードとリンク元のカードから、該当リンク行へのジャンプ
- 画面に近づいたカードだけ抜粋と画像を読み込み、読んだ内容を覚えておくカード表示
- Hover Preview や Hover Editor に影響されないアクティブノート追従
- 同名ノート、ピン留めタブ、非同期プレビューの安定性改善
- 長文ノートの上部と 2-hop 表示を往復できる、円形のヘッダーボタン
- カスタム画面から Markdown ノートを開く際の、画面準備待ちと古い描画の中止
- 起動待機、タブ切替の計算待ち時間、リンク表・表示結果の再利用、古い計算の中止による
  大規模 Vault 向けの負荷軽減

詳細は [実装履歴](docs/IMPLEMENTATION_HISTORY.md) と
[既知の制約](docs/reviews/03_KNOWN_LIMITATIONS.md) を参照してください。

### 公開状態と互換性

これは元プロジェクトの公式リリースではありません。プラグイン ID
`2hop-links-plus` を引き継ぐため、元の 2Hop Links Plus と同時にはインストールできず、
置き換えとして動作します。導入前に既存プラグインフォルダをバックアップしてください。

[0.51.0](docs/releases/0.51.0.md)では、関連ノートの順番に`Ranked (PageRank)`を選べます。
直接リンクしたノートを先に表示し、共通するリンクの珍しさや、ほかのノートからリンクをたどってそのノートに到達する確率を考慮します。
日誌や指定したフォルダのノートを下位に表示できます。既定の並びは`Related`のままです。

カードの画像はカードの大きさの縮小画像で表示し、
ノートの作成・削除・名前の変更や同期で届いたノートでは、リンク表と計算結果を作り直さなくなりました。
大きなノートの計算は途中で画面に処理を返し、本文検索の控えは端末内に残ります。タイトルバーのボタンが行き先を矢印で示すエレベーター風の丸いボタンになり、
別パネル表示のときは押すと 2-hop リンクのパネルを出し入れします。

設定の `Tab switch calculation delay (ms)` は通常のタブ切替後の待ち時間です
（既定 `200` ms）。コマンドパレットの `Show performance statistics` と
`Reset performance statistics` で、リンク表の作成回数、キャッシュ利用、処理中止回数を
確認できます。

### インストール

リリース公開後は、リリースに添付された `main.js`、`manifest.json`、`styles.css`
を Vault 内の次のフォルダへ配置します。

```text
.obsidian/plugins/2hop-links-plus/
```

既存版から置き換える場合は、先に同フォルダをバックアップし、3 ファイルを置き換えた後、
Obsidian を再起動するかプラグインを再読み込みしてください。

問題が起きた場合は、バックアップした 3 ファイルを元の場所へ戻し、プラグインを
再読み込みしてください。更新作業自体は Vault のノートや添付ファイルを変更しません。

### 開発と確認

開発には Node.js 20.17 以上と npm 11 以上が必要です。GitHub Actions では
Node.js 24 を使用しています。

```bash
npm ci
npm run build
npm test
npm run eslint
git diff --check
npm run benchmark
```

ビルドすると `main.js` が生成されます。手動確認は
[受入試験](docs/specification/ACCEPTANCE_TESTS.md) と
[テスト Vault の説明](test-vault/README_TEST_VAULT.md) に従ってください。

## English

This repository is an unofficial community fork of the Obsidian plugin
[2Hop Links Plus](https://github.com/L7Cy/obsidian-2hop-links-plus) `0.37.0`.
It adds Cosense/Scrapbox-style related pages, card search, link-line navigation, and several preview and tab-tracking
fixes.

### Highlights

- Cosense's related-page order: Links (linked and linking notes), 2-hop groups in
  the note's link order with each note shown once, and New Links
- Related, Ranked (PageRank), Modified, Created, Most linked, and Title sort orders
- A compact checked sort menu that temporarily reorders the current 2-hop view
  without changing the default sort order in settings
- Card search across titles, paths, aliases, tags, links, and optionally note bodies
- A single-row toolbar with a full-width compact search surface, settings, and
  sorting, plus readable two-column cards on iPhone-sized or narrow split panes
- An accent dot for temporary sort overrides and a legible light/dark sort menu
- Jump from 2-hop cards and cards for linking notes to the relevant link line
- Cards read excerpts and images only near the screen and remember them
- Active-note tracking that ignores Hover Preview and Hover Editor popups
- Stability fixes for duplicate basenames, pinned tabs, and asynchronous previews
- A circular header control for moving between a long note's top and its 2-hop results
- Markdown-host readiness and stale-render cancellation after leaving a custom view
- Lower large-vault startup and tab-switch load through a startup grace period,
  configurable debounce, link-index/result reuse, and cancellation of superseded work

See the [implementation history](docs/IMPLEMENTATION_HISTORY.md) and
[known limitations](docs/reviews/03_KNOWN_LIMITATIONS.md) for details.

### Status and compatibility

This is not an official release of the upstream project. It intentionally keeps
the `2hop-links-plus` plugin ID, so it replaces the upstream plugin rather than
installing alongside it. Back up your existing plugin directory before trying it.

[0.51.0](docs/releases/0.51.0.md) adds the optional `Ranked (PageRank)` sort order.
It prioritizes direct links, considers rare shared links and PageRank, and can
lower the position of daily notes and notes in selected folders. The default
remains `Related`.

Card images are shown as card-sized
thumbnails; creating, deleting or renaming notes, and notes arriving by sync,
no longer rebuild the link index or empty the result cache; big gathers give
the main thread back; and the body-search cache stays on the device between
sessions. The title-bar button is a round,
elevator-style button whose arrow shows where it goes, and in side-pane mode it
brings the 2-hop pane forward or puts the previous tab back.

`Tab switch calculation delay (ms)` controls the normal post-switch delay and
defaults to `200` ms. The command palette actions `Show performance statistics`
and `Reset performance statistics` report link-index builds, cache reuse, and
cancelled superseded work.

### Installation

After a release is published, copy its `main.js`, `manifest.json`, and
`styles.css` assets into:

```text
.obsidian/plugins/2hop-links-plus/
```

When replacing an existing installation, back up that directory first, replace
the three files, and then reload the plugin or restart Obsidian.

If problems occur, restore the three backed-up files and reload the plugin. The
update procedure itself does not modify Vault notes or attachments.

### Development and validation

Development requires Node.js 20.17 or newer and npm 11 or newer. GitHub
Actions uses Node.js 24.

```bash
npm ci
npm run build
npm test
npm run eslint
git diff --check
npm run benchmark
```

The build generates `main.js`. Follow the
[acceptance tests](docs/specification/ACCEPTANCE_TESTS.md) and the
[test-vault guide](test-vault/README_TEST_VAULT.md) for manual validation.

## Attribution and license

This project is derived from
[L7Cy/obsidian-2hop-links-plus](https://github.com/L7Cy/obsidian-2hop-links-plus),
which is itself a fork of
[tokuhirom/obsidian-2hop-links-plugin](https://github.com/tokuhirom/obsidian-2hop-links-plugin).
It is distributed under the [MIT License](LICENSE.md), with the original
copyright notices preserved.
