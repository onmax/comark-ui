# comark-ui

Comark plugins for review documents: annotated screenshots, before/after comparisons, suggested code changes, charts, and icons. Agents write most of the documents they render, often as PR evidence. Because of that, the issue messages matter as much as the HTML: every one names its block and says how to fix it.

## Shape

A pnpm workspace. Every package in `packages/` is published to npm under its own name, and all of them share one version. Each `tsdown.config.ts` is one call to `definePackage()` or, for a package with a renderer per framework, `defineComponentsPackage()` from the root `tsdown.shared.ts`, so the packages build alike.

How most packages work, so the bullets below don't repeat it:

- A parse plugin turns syntax into explicit nodes with the props a renderer needs, so no renderer splits children or parses URLs. Renderers only draw.
- A package whose blocks a document writes exports `componentInfo` from `src/info.ts`, its `./info` entry: each block's `kind`, `label`, `description`, typed `props`, and named `slots`, keyed by the name as written, for editors. It's plain data on the type in `shared/component-info.ts`, so a server can load it without the plugin. A new block adds its entry; `packages/ui/test/info.test.ts` checks every component the docs' examples write has one.
- A package has no script unless its bullet says so. Its Vue, React, and Svelte components add the styles on mount, and the HTML renderer inlines them once per document.
- Where a bullet says "built like zoom's", the package's browser script is built the way `packages/zoom/src/script.ts` is.

### Packages

- `packages/annotate` is `comark-annotate`.
  - `src/read.ts` reads `::screenshot`, `::compare`, and `::annotation` nodes and reports their issues. `src/index.ts` (the parse plugin, which appends to `meta.issues`) and `src/html.ts` (the renderer) both go through it, so they can't disagree.
  - Only the HTML renderer exists. Notes are Markdown, and Vue, React, and Svelte versions would each copy the whole figure template.
  - The output reads without a script. The zoom and carousel scripts and all styles are inlined once per document.
  - A screenshot zooms with `comark-zoom`, and `::compare` is a two-column `comark-carousel`. Marks are not links, so a click anywhere on a screenshot zooms it.
  - A table cell can't hold a block, so `thumbnails()` in `src/read.ts` moves the `::screenshot` a cell names with `:screenshot{of="id"}` into that cell, marked `data-thumbnail`, and marks a `:screenshot` written in a cell with its own `src` the same way. The renderer draws it as `.ca-thumb`: the image at comark-zoom's thumbnail size with a dot at each mark. Every thumbnail rule is scoped `:not(.cz-dialog *)`, so the zoomed copy is the full figure, laid out at the width in `data-zoom-width`.
  - Each screenshot's `<img>` gets its `viewport` as `width` and `height`, or the size comark-zoom's `measure()` reads from the file while rendering, so the page keeps its room before the image loads.
- `packages/badge` is `comark-badge`.
  - Prose badges normalize to `color` plus inline content. Image badges normalize to `src` and `label`: a local SVG data URI, drawn from the live npm or GitHub Actions data the parse fetched, or a hosted URL when that data is unavailable or `download` is `false`.
  - `src/svg.ts` owns the options and the SVG drawing. `src/live.ts` fetches the data for both the plugin and `src/server.ts`, which exports the bounded, cached public-data handler that `docs/server/routes/badge.svg.ts` serves at `/badge.svg`. On Cloudflare that route gives it the Cache API, so instances share data, and a `GITHUB_TOKEN` secret.
- `packages/cards` is `comark-cards`.
  - Its parse plugin replaces each `::card`'s attributes with the ones it renders from, puts its title (`title` or a `#title` slot) in a `card-title` node, and resolves its `icon` through comark-icon's `Icons`. A card with `to` is covered by one stretched link.
  - `::columns` wraps each child that isn't a `:::column` in one.
- `packages/carousel` is `comark-carousel`. Its parse plugin turns `::carousel` content into explicit `slide` nodes with their position. Its script is built like zoom's, and a carousel is a zoom gallery. A slide that is one picture with a caption zooms the picture, not the slide, so the caption heads the zoomed view instead of growing with the photo.
- `packages/cast` is `comark-cast`.
  - Its parse plugin reads an asciinema v2 or v3 cast from `src` (read like comark-include, under `root` or through `read`) or from a code block inside `::cast`, and replays its output through the small terminal in `src/term.ts`.
  - It replaces the node's children with the final screen, or with `mode="log"` every line printed, as text and `span` nodes with `cca-` color classes or a hex `style`.
  - No player. The HTML renderer writes the spans itself, because the renderer's pretty-printing would break the lines of a `pre`.
- `packages/charts` is `comark-charts`.
  - `src/read.ts` checks a `::chart` and its table, or the `vega-lite` spec that draws any other chart over the table.
  - The parse plugin draws it with Flint and Vega and replaces the node's attributes with `type`, `title`, `label`, `svg`, and `marks`, keeping only the table as content, so no renderer loads Vega.
  - Marks need comark-annotate's figure, so only the HTML renderer draws them.
  - Its script, built like comark-table's, copies a chart as a PNG (with the page's colors set on each element of the SVG) or its data as a table or Markdown. A chart with marks copies its data, since the PNG would leave the marks out.
  - The bar's markup is one string from `bar()` in `src/client.ts`.
- `packages/chat` is `comark-chat`. It renders AI SDK chat messages, not documents, so neither the preset nor the linter loads it.
  - `read()` in `src/index.ts` reads a message's parts into text, file, and trace blocks. A trace holds each run of reasoning, tool, and source steps with their titles, statuses, and tool values as text. Every renderer goes through it.
  - Parts come from the model, so `read()` never throws and links only safe URLs.
  - `src/vue.ts`, `src/react.ts`, and `src/svelte/` render the same markup. Text goes through the framework's Comark `Markdown` with the caller's plugins; React uses `MarkdownClient`, since its `Markdown` is a server component.
  - There is no HTML renderer, because a chat runs in an app.
  - `bench/stream.mjs` streams a long reply into the React `MessageParts` with comark-ui's preset and Shiki in Chromium, built once from `--base` and once from the working tree, and compares commit time, main-thread time, the DOM, and a stateful component's state. Its README has the modes.
- `packages/chips` is `comark-chips`.
  - Its parse plugin turns every web link, `@user`, and `:chip` into a `chip` node with `href`, `kind` (`favicon` or `avatar`), `src`, and `title`. `chipNode()` builds the same node for a host that adds links after parsing.
  - `src/images.ts` downloads each image while parsing and inlines it as a data URI, cached per process. An HTTP error maps to its status; any other failure keeps the URL for the reader's browser.
- `packages/cjk` is `comark-cjk`, markdown-it-cjk-friendly run unchanged, so `**` and `*` close next to Chinese, Japanese, and Korean punctuation. No components and no styles, so it works in any renderer.
- `packages/code` is `comark-code`.
  - Its components replace `pre`. Each wraps the block, rendered as it would be without them, in `.ck` with a bar of buttons, so Shiki's output and code groups work in any plugin order.
  - The bar's markup is one string from `buttons()` in `src/client.ts` that every renderer inlines.
  - Its parse plugin only writes the configured `actions` onto matching `pre` nodes. The script sends a `comark-code-action` event for them and does nothing else.
- `packages/code-notes` is `comark-code-notes`.
  - Its `markdownItPost` strips `<1>` markers in a line-end comment from every fence an ordered list follows, so Shiki highlights clean code in any order.
  - Its `post` draws the markers as `a.cn-marker` nodes into Shiki's line spans (or its own) and turns the list into a `code-notes` node.
  - Drawing needs Shiki's lines, so it goes after `shiki` in `plugins`, and it reports the other order. comark-ui's preset places Shiki before comark-code and it.
  - The number is CSS content, so comark-code's Copy never takes it.
- `packages/colors` is `comark-colors`.
  - Its parse plugin turns inline code that holds a hex, rgb(), hsl(), hwb(), lab(), lch(), oklab(), or oklch() color into a `color` node with `value`, and a `::palette` list of `name: color` lines into `color` nodes with `name` too.
  - The color pattern admits only the characters a color needs, since renderers write it into a style attribute.
- `packages/comments` is `comark-comments`: `:suggestion` (a suggested edit) and `:comment` (a comment on a span). They share one card style, one numbering, and one id space.
  - `src/read.ts` is the parse plugin's work and its issues. It moves each `:comment{reply="id"}` into its thread, writes each thread's `mark`, `uid`, `label`, and card entries as `thread`, and marks a thread it can't draw `plain`. `mark` is `pen` only for a change of 24 graphemes or fewer on each side, on one line, in plain text.
  - It wraps the document's blocks in one `comments` root when any card goes in the margin.
  - Only the HTML renderer exists, with no script. Each card is a `float:right` span after its anchor, a hidden checkbox, and a `<label>` bubble, so it opens in the margin on wide pages and under the line on a phone.
  - The bubble is a plain inline box with its icon as a background, since Chrome may break a line before any atomic inline, even after a word joiner.
  - It bundles `comark-zoom/theme` and `comark-annotate/font`, and writes the Caveat font only into a document with a pen mark.
- `packages/critic` is `comark-critic`.
  - An inline rule placed before Comark's attribute rule, which would otherwise drop `{++add++}`, reads CriticMarkup inside one paragraph into native `ins`, `del`, and `mark` spans with `ccm-` classes (so its styles never reach a `~~strikethrough~~`'s `del`) and a `.ccm-comment` span. `mode` accepts or rejects the changes while tokenizing.
  - A mark left open goes to `meta.issues` through a token that `markdownItPost` collects.
  - Comark sets the class from a `{.class}` after a mark in place of the mark's own, so `markdownItPost` writes both into those props.
  - No renderer: `css` holds the marks' styles, and the docs site appends it to its own.
- `packages/deflist` is `comark-deflist`, markdown-it-deflist ported to push block tokens Comark builds with any tag, so `Term` then `: Definition` renders as native `dl`, `dt`, and `dd` with no classes and no renderer.
- `packages/details` is `comark-details`.
  - Its parse plugin turns `::details`, each `:::accordion-item`, and `::collapsible` into a `disclosure` node, drawn as `<details>`. Its first child is a `disclosure-summary` holding the label, so a `#summary` slot renders as a real `<summary>`.
  - A `type="single"` accordion gives its items one `name` from a hash of the source, and Nuxt UI's `defaultValue` becomes `open`.
- `packages/diagrams` is `comark-diagrams`.
  - Its parse plugin sends each plantuml, graphviz/dot, d2, dbml, goat, or svgbob fence to a Kroki server (`server`, default kroki.io), caches the drawing per process like comark-chips, and sanitizes it with `src/sanitize.ts`.
  - It replaces the fence with a `diagram` node holding `type`, `svg`, and `label`. A fence it can't draw stays code.
- `packages/diff` is `comark-diff`.
  - `src/read.ts` reads a `::diff` node, two fenced blocks before and after, into rows with a small LCS over lines and then over the words of each changed pair, and reports its issues. The plugin and the renderer both go through it.
  - The HTML renderer draws `::diff` as a table with no script. It doesn't zoom: its code scrolls in place. It bundles only `comark-zoom/theme`, like comark-github.
  - `::pull` holds pasted `git diff` output. `src/unified.ts` reads it, and `splitFences` in `src/pull.ts`, run from `markdownItPost`, replaces the fence with one fence per file in that file's language, its hunks encoded in a `cd-pull` word of the fence's meta, so Shiki highlights each file whatever the plugin order. A file that both adds and removes lines gets a second fence after it, marked `cd-pull-old`, with the code before the change, so Shiki reads each side on its own. `readPull` puts the lines back into hunks at render time. The block and each file are native `<details>`; the block starts closed. Each scope's body is the shell of `shared/browser.ts`, its tree the `nav` and each file a panel, and the renderer inlines `browse()` once, exported as `scripts`. Drop pins comments with selectors that end at a file's id (`cd-{n}xfile{m}`), so `test/pins.test.ts` checks every file's element and its whole DOM against `test/fixtures/pull-files.json`, main's output before the browser; the element may gain only `data-panel` and `data-inactive`.
- `packages/embed` is `comark-embed`.
  - Its parse plugin reads the player's `src` from the `::embed` link alone, with no fetch, and replaces the node's attributes with `provider`, `src`, `label`, `size`, `href`, `title`, and `host`.
  - `src/providers.ts` holds one entry per provider. A link with no player becomes a card, and one that isn't https renders nothing.
  - Its one script, `start()` in `src/client.ts`, is built like carousel's. It sets each X post's iframe to the height X's player posts to the page. The HTML renderer inlines it once per document with an X post, and the components start it on mount.
- `packages/fields` is `comark-fields`. Its parse plugin replaces each `::field`'s attributes with `name`, `type`, `required`, and `default` as strings (`:required="true"` and a JSON `:default` included). Nested `:::field` blocks render inside their parent's body.
- `packages/figure` is `comark-figure`. Its parse plugin turns an image alone in its paragraph, with a title, into a native `figure` with a `figcaption`. Its `unwrap` option lifts every lone image out of the `<p>`, captioned or not. No renderer.
- `packages/file-tree` is `comark-file-tree`.
  - Its parse plugin reads the fenced block inside `::file-tree`, indented by two spaces or pasted from `tree`, into nested `file-tree-item` nodes with `type`, `name`, `state`, `note`, and, when it's given comark-icon's `Icons`, `icon`.
  - A Markdown list inside gets an issue, because Comark turns names in it into markup.
  - Folders are `<details open>`.
- `packages/files` is `comark-files`.
  - Its parse plugin turns the fenced code blocks inside `::files`, each titled `[path]` with an optional `# note`, into a `files` node: a `header`, and a `div.cfs-body` with a `nav` tree built by `shared/path-tree.ts` (which comark-diff's `::pull` tree shares) and one `section.cfs-panel` per file. The body, rows, and panels carry the attributes of the shell in `shared/browser.ts`. Its attributes are `uid` and `count`.
  - A Markdown file is parsed a second time with the page's plugins minus the document-level ones, so its prose renders inside the panel. `plain()` escapes `{` and `:word` first, so `{name}` and `:ref` in a skill file stay text. The source `pre` stays beside it for the Source view.
  - Icons are `files-icon` nodes, not `icon`, so comark-icon's plugin doesn't try to resolve them. The shell's CSS and script lay out the tree beside the file from 42rem, show one panel, and set `aria-current`; the package's own script only sets `data-view`.
- `packages/footnotes` is `comark-footnotes`, named `footnotes` so it replaces `comark/plugins/footnotes`.
  - markdown-it-footnote's block and inline rules mark definitions, references, and inline notes with `cfn-` tags. `post` numbers them and writes core's nodes and unprefixed classes (`footnote-ref`, `footnotes`), so styles made for core keep working. It's the one package whose classes don't carry its prefix.
  - A streaming parse reuses numbered references, so a WeakMap keeps what each stood for.
- `packages/git-graph` is `comark-git-graph`.
  - A ```` ```git-graph ```` fence, or a `::git-graph` around a fence, holds what the git CLI printed, pasted as is. The fence's `[label]` is its title, and its only prop, since Comark keeps no other attribute on a code block; `reverse`, `max-count`, and the slots need `::git-graph`. A fence with no commits stays code. `src/read.ts` reads `git log --parents` (oneline or long, with or without `--graph`) into commits and lanes from the parent hashes, never from git's ASCII drawing. It reads no other command: a `#commit-<sha>` slot puts Markdown under a commit, such as whether a backport applies, and `src/index.ts` matches it by hash prefix. Lanes come from the branch tips, trunk first, then each branch back along its first parents until it meets a lane, shortest walk first, so a stack splits into one lane per branch; a merged and deleted branch takes its name from the merge message.
  - `src/draw.ts` lays out the graph while parsing: a column per lane (reused once a lane ends, kept for a branch stacked on another's tip), the lines and dots as one escaped SVG string in a `git-graph-lines` node, and each row as plain elements. Rows are a fixed 34px, or 52px with a note, since the SVG is drawn to meet them.
  - Props follow `git log`'s flags: `reverse` and `max-count`. `scripts/fixtures.sh` records the test fixtures from scratch repositories with fixed dates.
- `packages/bundle` is `comark-bundle`.
  - Its block reads the builds it compares from its props, never from pasted text: `before` and `after`, or `src` for one build. `src/read.ts` reads a build folder (each chunk's gzip -9 and brotli 11 size through Node's zlib, its `import` and `import()` of other chunks, and packages from its sourcemap's VLQ mappings) into chunks with an import graph. The entry comes from Vite's manifest or `index.html`, else from the graph: a chunk loaded by `import()`, or reached only from one, is lazy. Reading goes through `read` and `list`, under `root`, as comark-table's does.
  - `src/model.ts` splits each build into every page (the entries, their static imports, and Nuxt's default layout, found by its module or by the layouts map in the entry's code) and lazy, and diffs the packages. `src/draw.ts` lays out the card while parsing: the number, a bar per build with what changed marked in neutrals, a sentence for screen readers, and a squarified treemap behind a `<details>`, all plain elements.
  - `scripts/fixtures.mjs` writes the test fixtures, which the docs page's examples measure too, and the doctor pages' builds.
- `packages/github` is `comark-github`: the parts of GitHub's Markdown that Comark doesn't render like GitHub, as three named plugins and no default export.
  - `callouts()` in `src/callouts.ts` is named `alert`, so Comark's dedupe swaps it in for the built-in alert plugin and it always sees the raw `[!TYPE]` marker. It turns those blockquotes into `github-callout` nodes with `type` and `title`, and, unless `blocks` is `false`, the `::note` to `::caution` and `::callout{type}` blocks too, so every renderer draws them with the one component.
  - `references()` in `src/references.ts` turns `@user`, `#123`, and `owner/name#123` in text into plain `a` nodes, so no renderer needs a component.
  - `html()` in `src/raw-html.ts` is named `html`, so it replaces Comark's built-in html plugin, reuses its tokenizer, and prunes the nodes marked `$.html` to GitHub's allowlist.
- `packages/icon` is `comark-icon`.
  - `src/resolve.ts` is the resolver. `createIcons()` resolves `set:name` (or Nuxt UI's `i-set-name`) from `collections`, else the Iconify API, into a data URI with its ratio and whether it paints in `currentColor`. Downloads are cached per process across instances; a failed one isn't kept. `describeIconProblem()` words each problem, so every plugin that draws icons reports them alike.
  - `src/index.ts` is the parse plugin. It resolves every `:icon` in one call, writes `src`, `ratio`, `mask`, and `label` on the node, and drops one it can't draw. `name` stays, so a renderer that maps `icon` to Nuxt UI's component still works.
  - An icon is a `.ci` span with its image in `--ci`: a mask over `currentColor` when the SVG uses it, a background image otherwise. The renderers set the style as an object, because `@comark/react` splits a style string at every colon and would cut the data URI.
  - A plugin that draws icons (tabs) takes an `Icons` and draws with `iconHtml()`/`iconStyles()` from `/html` and the `Icon` component from `/vue`, `/react`, and `/svelte`.
- `packages/include` is `comark-include`. Its parse plugin pastes a Markdown partial or real source lines (`lines`, `region`) into the page from `:include{src}`. It reads under `root` (default the working directory, and a symlink that leaves `root` is refused) or through `read`, and nests up to `depth` levels (8). No renderer.
- `packages/keys` is `comark-keys`.
  - Its inline rule reads `++ctrl+shift+k++` into a `.ckb` span of `kbd` keys joined by `+`, with pymdownx.keys' names and aliases in `src/keys.ts`.
  - One unknown name leaves the shortcut as text. `++` after a letter, `+`, or `{` (comark-critic's insertion) never opens one.
  - No styles.
- `packages/lint` is `comark-linter`, a library, CLI, and Vite Doctor extension that lints Comark documents. Its command and config file are `comark-lint` (`lint-comark` still works for both).
  - `src/index.ts` is `lint()`. Comark gives nodes no positions, so block components take their line from markdown-exit tokens (plus the stripped frontmatter's lines), and everything else is found by searching the source with fenced code blanked out.
  - `src/links.ts` checks every `href` and `src`: files and their anchors through the `read`/`exists`/`list` options (Doctor passes `ctx.fs`), then the block lists. `src/urls.ts` requests external URLs for `comark/dead-url`. `lintFiles()` parses each file once so links between files share one heading index. Tests stub `fetch` and never hit the network.
  - `src/config.ts` loads the other packages in this repo through optional dynamic imports; they are optional peer dependencies. Add a new package there.
  - `src/rules/` is the catalog of every rule's code and title: the core ones in `core.ts` and one file per package. Each package's codes take their own hundred (annotate `COMARK01xx`, cards `02xx`, …). A new package takes the next one and adds its file to `src/rules/index.ts`.
  - `src/doctor.ts` is `comark-linter/doctor`. Vite Doctor has no Markdown visitor, so its Rules are manifest Rules that glob the Markdown in `onProjectEnd`. The root `doctor.config.ts` lints `docs/pages` and every package's `docs/` with it as part of `pnpm run doctor`.
- `packages/links` is `comark-links`: two named plugins and no default export.
  - `external()` in `src/external.ts` writes `target` and `rel` on external `a` nodes and appends the new-tab warning's spans while parsing, keeping an author's own `{target}` and `{rel}`. It adds one `links-styles` node for the styles.
  - `anchors()` in `src/anchors.ts` only writes an `anchor` attribute on headings with an id. The components replace `h1` to `h6` and draw the link after the heading in a `.cl-heading` wrapper, so the tree keeps its headings for the docs site's outline and search.
  - The HTML renderer also replaces `span` for the warning's `.cl-icon`, because Comark writes `aria-hidden="true"` as a bare `aria-hidden`, which screen readers ignore.
- `packages/magic-move` is `comark-magic-move`.
  - Its parse plugin turns the code blocks in `::magic-move` into `magic-move-step` nodes with their `index` and the fence's `[label]`, and gives the block every label and a `uid` from a hash of its text. The steps are tabs over one code block, like a code group.
  - The script in `src/client.ts` animates the steps with FLIP, doing what Shiki Magic Move does without importing its code, since an inlined script can't import. It reads the DOM, so it works whatever highlighted the code and in any plugin order. Without the script the steps read in turn.
  - The mover, `shared/code-motion.ts`, is the one own-motion figure of `test/motion.test.ts`: the moving code is a picture, and it sets `data-motion="none"` on it. Its tabs get the layer's select and press.
- `packages/mark` is `comark-mark`, markdown-it-mark and markdown-it-sup ported to TypeScript.
  - Marks are renamed to `mdc_inline_span`, since Comark drops `mark_open`. A `^` right after `[` never opens a superscript, so `[^1]` stays a footnote reference.
  - The AST stays plain `mark` and `sup`. Each renderer's components add the `cmk-` classes and styles, so the plugin still works without them.
- `packages/math` is `comark-mathml`. Its plugin is named `math` so it replaces `@comark/plugin-katex`.
  - Its inline and block rules read `$…$`, `\(…\)`, `$$…$$`, and `\[…\]` (a `$` before a digit stays text, and so do `\[…\]` brackets an editor escaped: citations like `\[1\]`, `\[!NOTE\]`, `\[^1\]`, words, and a leading `\[x\] ` task box). `markdownItPost` turns `math` fences into the same token, so Comark builds its own `math` nodes.
  - `post` typesets every one with Temml into MathML, or with KaTeX's HTML when `output` asks and `katex` is installed, cached per process in `src/typeset.ts`. It replaces each node with a `formula` holding `tex`, `display`, and `html`, so no renderer loads a typesetter.
  - A formula that fails keeps no `html` and renders its escaped TeX. A `$$` that Comark closed at the end of a stream fails without an issue.
- `packages/media` is `comark-media`.
  - Its `markdownItPost` turns an image whose `src` ends in a video, audio, or `.pdf` extension, and a bare GitHub `user-attachments` link alone in a paragraph, into a `media` token before any plugin's `post`, so comark-zoom and comark-chips never see them whatever the order.
  - Its `post` replaces the node's attributes with `kind`, `src`, `label`, `poster`, `autoplay`, `loop`, `muted`, and `native` (when the `controls: "native"` option is set). A `pdf` keeps only `src` and `label`, and every renderer draws it as a plain `<a class="cm-pdf">`, with no styles or script, so a host like Drop can pass its own `media` component for it.
  - A video's `width` and `height` are as written, both or neither, or read with comark-zoom's `measure()` unless the `size` option is `false`. Every renderer writes them on the `<video>`, and the 16:9 box its styles reserve applies only without them.
  - The renderers wrap the `<video controls>` or `<audio controls>` in `.cm-video` or `.cm-audio` with a bar of controls, one string from `controls()` in `src/client.ts` that every renderer inlines.
  - The script in `start()` marks each player `data-media-ready` to show the bar and drops a video's own controls. Without the script, and when the file can't play, the browser's controls show. The script is built like carousel's.
  - The settings panel's Copy link takes the file's address from the fallback `<a>` inside the media element, so a host that plays it from a `blob:` URL still copies the real one. Copy link and Copy frame first send a cancelable `comark-media-copy` event, so a host can copy another way.
- `packages/metrics` is `comark-metrics`.
  - Its parse plugin works out each `:delta`'s arrow, percent, and verdict, and renames `:progress` to `progress-bar` with its percent, so a raw `<progress>` never reaches a component.
  - It replaces `::stats` with its table plus a Change column of `delta` cells, or with `tiles` with a `stat-tiles` node of `div` tiles holding a `dt` name, a `dd` value, and a `delta`.
- `packages/motion` is `comark-motion`: ViteHub UI's motion layer (`@vite-hub/ui/motion/core`, rules in ViteHub's `docs/design/motion.md`) in every document. comark-ui turns it on in every entry.
  - Its parse plugin adds one `motion-runtime` node to a document. The HTML renderer writes it as one inline script, `motionScript`, which the build bundles from `src/inline.ts` with the layer, so no app installs `@vite-hub/ui`. The Vue, React, and Svelte `MotionRuntime` components call `start()` from `/client` on mount.
  - `start()` installs the effects in `effects` (press, select, disclosure, tooltip, appear, label, button icon, slider, divider) on the document and puts the helpers on `window.__comarkMotion`: `travel`, `ring`, `swapIcon`, `rollNumber`, `morphText`, and `setMotionSlowFactor` and `forceReducedMotion` for tests and recordings. A block's inlined script reads them at the time of a change, and without them the change happens at once.
  - A page whose app also runs ViteHub UI's layer shares it: the copy that installs first moves each element once.
  - `@vite-hub/ui` comes from pkg.pr.new at the commit of the workspace's catalog until the motion stack is on npm.
- `packages/outline` is `comark-outline`. Its block is still `::toc`.
  - Its parse plugin reads every heading with an id itself, rather than relying on running after Comark's toc plugin, and replaces each `::toc` with a `toc` node holding a nested `ul` of links to the h2 headings down to `depth`. `[[toc]]` isn't read: Comark parses `[[...]]` as a span.
  - With the `rail` option it also appends a `toc-rail` node, the side outline, to a document with two headings or more to list.
  - `src/script.ts` is the rail's browser script, built like zoom's. `start()` places the rail, fixed, beside its parent (the element the document renders into) and reads the page's `--comark-inset-end`; its CSS reads `--comark-rail-top`. It marks the heading being read with `aria-current` and scrolls the list to keep that link in view, fades the list's bottom with `data-more` while more links sit below, and makes way for `data-wide` blocks by setting `data-comark-rail` on `<html>` for the page to move its text. Where no column fits beside them, it stays beside the text and sets `data-covered` while one overlaps it, so one wide block never takes it away from the whole document. Its title is a button that folds the list with `data-folded`; the choice is one `localStorage` key, `comark-outline:folded`, shared by every page of the site.
  - The HTML renderer inlines the script once per document as `railScript`, exported so a strict CSP can hash it. The Vue, React, and Svelte `TocRail` components start it on mount and stop it on unmount. `::toc` itself has no script.
- `packages/properties` is `comark-properties`. Its parse plugin reads the frontmatter keys in its `keys` option and writes them as a `properties` node of plain `div`/`dt`/`dd` rows, where `::properties` sits or, with `top`, first in the document. Each row's `data-kind` picks its label's Lucide icon, a CSS mask. Pull request and issue links shorten to `owner/repo#123`, a date or ISO instant becomes a `time` in comark-time's markup (`describeTime()`), whose server text is the date with its year in UTC, and the script after the box (`relativize()`, with `describeTime`'s source) or the component, once mounted, rewrites it as relative words against the reader's clock, in English unless the `locale` option set its `lang`; comark-time is a dependency for that, status a `.cfm-status` pill, and a list's plain items `.cfm-tag` badges. Links stay `a` nodes, and comark-ui registers properties before chips so they become chips. `rowsOf()` builds the rows, so `ComarkEditor` shows the same rows above the text.
- `packages/qr` is `comark-qr`. Its parse plugin encodes each `:qr{value}` with uqr, a zero-dependency ES module and the package's one dependency. It writes `value`, `size` (modules, quiet zone included), and `path`, the dark modules as one SVG path of row runs, so no renderer sets inner HTML.
- `packages/quiz` is `comark-quiz`: `::question`, `::poll`, and `::recall` for lessons, read by one parser and drawn by one renderer.
  - `src/read.ts` turns each block into a prompt, its task-list options with their `>` rationales, and its slots, and reports its issues. Questions and recall cards share one number. A block inside another renders as plain content.
  - Each option's `key` is a hash of its text. A question's options are shuffled with a seed from its id and keys. An id an author leaves out is a hash of the prompt and options. So none of them depends on where the block sits.
  - `src/html.ts` is the only renderer, since the blocks need its script. Without the script, a question's answer key, rationales, and explanation sit in a `<details>`, and the script moves them where the interactive form reveals them.
  - The root carries `data-quiz-id` and `data-quiz-kind`, and each option `data-key`, plus `data-correct` on right ones, which hosts read from the server's HTML.
  - `src/script.ts` is the inlined browser script: one instance in `window.__comarkQuiz`, a MutationObserver for later blocks, `comark-quiz:answer` events, `comark-quiz:ready`, and `comark-quiz:state` from a host (or `window.__comarkQuizState`, left before the script starts), with answers in localStorage until a host sends state. `data-quiz-relay` on the root relays the events to a parent frame over postMessage. Its host contract is a public API that Drop codes against, so change its events and fields only on purpose.
- `packages/reading-time` is `comark-reading-time`. Its parse plugin writes `meta.readingTime = { words, minutes }` from the text outside code blocks, counting each CJK character as a word. It draws nothing, so it has no renderers and no classes.
- `packages/social` is `comark-social`.
  - Its parse plugin reads each `::post` (`src/post.ts`) and its one `:::post`, the quoted post, into the card's parts, and draws them as plain elements inside a `post` node with `platform`, `label`, and `quote`: the header, the text, the media grid, the quote, and the counts. Renderers only write the `<article>` around them.
  - `src/platforms.ts` holds one entry per platform: its name, the order and words of its counts, and where its `@handles` and `#tags` link. `src/text.ts` links them in the written text and in fetched text.
  - With `fetch`, `src/complete.ts` fills a post on X (through api.fxtwitter.com), Bluesky, or Mastodon from `fetchPost()` in `src/fetch.ts`, where written props win, and inlines its avatar and pictures as data URIs through `src/images.ts`, cached per process. Threads, LinkedIn, Discord, Slack, and Teams have no public API, so they're never fetched.
  - The date is comark-time's `describeTime()` with the full date in `title`. Logos and icons are CSS masks keyed on data attributes, so there is no script.
  - Every link it draws gets `chip="false"` when comark-chips is registered, and comark-ui registers social before chips.
- `packages/sources` is `comark-sources`.
  - Its parse plugin reads the one `::sources` list, turns each `:cite[n]` (or `:cite[1,3]`) into a plain `sup` of links to `#cso-n` with the source's title, and gives each source `li` a back-link to every citation of it.
  - The `sources` component draws the list and carries the styles for the markers too.
  - Its script, `start()` in `src/client.ts`, is built like carousel's. It shows a popover card for the citation under the pointer or the keyboard's focus, filled from the list item the citation points at, so the card's icon is whatever the list shows, such as a comark-chips favicon. CSS anchor positioning places the card, under `@supports`, with the citation that has `data-cso-open` as its anchor; `place()` measures only where the browser lacks it, and sets the transform origin.
- `packages/steps` is `comark-steps`. Its parse plugin groups each heading at `level` in `::steps`, and what follows it, into a `step` with its `index`, or each item of the one numbered list inside. The numbers are a CSS counter.
- `packages/table` is `comark-table`.
  - Its parse plugin reads `::table{src}` (from disk under `root`, like comark-include, or through `read`), a csv, tsv, or json fence inside `::table`, and bare csv and tsv fences, into a plain `table` inside a `data-table` node, since `::table` shares its name with Markdown tables. With `sort`, it makes the headers `.ctb-sort` buttons.
  - Its script, built like carousel's, sorts and copies. Copy writes the table as HTML with tab-separated text, so spreadsheets paste cells, and its menu copies Markdown or CSV.
  - The bar's markup is one string from `bar()` in `src/client.ts` that every renderer inlines.
- `packages/migrate-to-comark` is `migrate-to-comark`, the wizard that moves a project to Comark with one migrator per library.
  - `src/detect.ts` finds remark, markdown-it, and marked (and frameworks built on them) in every package.json.
  - `src/migrate.ts` runs each migrator's `check()` and applies the `edit` its findings carry, the same edits its `rewrite --write` and `content --write` make. A file two migrators want goes to the library its nearest declaring package.json uses; one that doesn't settle it, or a file that changed since the check read it, is left alone. Every migrator exports `check`, `catalog`, and `toDiagnostic` with remark-to-comark's shapes; a new migrator goes in `LIBRARIES` in `src/detect.ts`.
- `packages/remark-to-comark` is `remark-to-comark`, a CLI, library, and Vite Doctor extension that moves a project from remark to Comark.
  - `src/check.ts` is `check()`: it scans code for remark setups (`src/scan.ts`, unified chains, framework configs, react-markdown props, component scripts through `src/sfc.ts`), runs the rewrite and the content codemod as dry runs, and returns findings. `src/diagnostics.ts` is their nostics catalog, `RTC0101` to `RTC0303`, and `src/report.ts` prints them.
  - `src/rewrite.ts` replaces a unified chain with `renderHtml(md, comarkOptions(…))` only when an AST pass proves the result is used as a string and every plugin and option carries over; otherwise it gives the reason. `src/map.ts` says what each remark plugin becomes, including the comark-ui package that does its job.
  - `src/content.ts` escapes text remark read as text; remark must render the result byte for byte as before. A block it can't edit that way is reported (`RTC0303`), never guessed.
  - `src/setup.ts` is `remark-to-comark/setup`, the Comark setup rewritten code imports; `src/plugins/` holds its workarounds for Comark bugs and the ports of remark and rehype plugins. Tests compare against remark through `test/support/`.
- `packages/markdown-it-to-comark` is `markdown-it-to-comark`, a CLI, library, and Vite Doctor extension that moves a project from markdown-it to Comark. Its CLI, `check --json` shape, and root exports match remark-to-comark's, since migrate-to-comark drives both.
  - `src/scan.ts` finds markdown-it instances (`new MarkdownIt()`, `markdownit()`, `require("markdown-it")()`) with their preset, options, plugins, rules, hand-made changes, and render calls, plus framework hooks (VitePress, VuePress, Vite `markdownItSetup`, Eleventy, VS Code). `src/check.ts` turns them into findings, `MIC0101` to `MIC0303` in `src/diagnostics.ts`.
  - `src/plugins/bridge.ts` is `markdownItPlugin()`: it runs a markdown-it plugin on Comark's markdown-exit and draws the tokens Comark's tree builder doesn't know, or whose renderer rule the plugin changed, with that rule.
  - `src/content.ts` traces markdown-it's inline rules to learn what it read as text, since its tokens have no positions, escapes `{`, `[`, and `:name` there, and keeps only edits after which markdown-it renders the file byte for byte as before.
  - `src/rewrite.ts` replaces an instance with `comarkOptions()` and `await renderHtml()` only when it stays in the file, every `render` call is in an async function, and every plugin is one the lab compared.
  - `src/setup.ts` is `markdown-it-to-comark/setup`. Tests compare against markdown-it through `test/support/`.
- `packages/marked-to-comark` is `marked-to-comark`, the same for marked: a CLI, library, and Vite Doctor extension that moves a project from marked to Comark. It mirrors remark-to-comark, which it copies modules from rather than importing.
  - `src/scan.ts` finds marked setups: the shared `marked` (its `use` and `setOptions` reach every call in the project), `new Marked()` instances, and the calls that render with them, with each option, extension, and override; `src/map.ts` says what each becomes. Diagnostics are `MKC0101` to `MKC0304`.
  - `src/rewrite.ts` replaces a call with `await renderHtml(md, comarkOptions(…))` only inside an async function (or where marked was already async), when no other file touches the shared `marked`, and when every option and extension carries over.
  - `src/content.ts` finds text in marked's tokens by their `raw` source and escapes what Comark reads as syntax; an edit is kept only if the project's own marked renders the file byte for byte as before.
  - `src/setup.ts` is `marked-to-comark/setup`: Comark reading Markdown like marked, at the version the project declares (`headerIds` and `langPrefix` before v8). `src/plugins/marked.ts` holds the marked quirks it copies and its Comark workarounds; `src/plugins/gfm.ts` is remark-to-comark's, copied.
- `packages/tabs` is `comark-tabs`. Its parse plugin turns `::code-group` into `::tabs`, gives each `tabs-item` its label and position, and gives the `tabs` node every label and a `uid` from a hash of the source, so the HTML renderer's ids differ between documents on one page. Its script is built like carousel's.
- `packages/tests` is `comark-tests`. Its parse plugin reads a JUnit report from `::tests{src}` (from disk under `root`, like comark-include, or through `read`) or an xml fence inside the block, with the small XML parser in `src/xml.ts`. It replaces the block with a `tests` node holding `passed`, `failed`, `skipped`, `duration`, and `title`, whose children are one `details` per failure.
- `packages/time` is `comark-time`.
  - Its parse plugin turns each `:time[2026-11-02]` into a `relative-time` node with `datetime`, `label`, `tip`, `mode`, and an `id` from a hash of the source, so no renderer reads dates. Every date in a document is measured from one `now` (the option, else the moment of parsing), so rendering twice gives the same words.
  - `describeTime()` in `src/describe.ts` works out each date's `datetime`, `mode`, `label`, and `tip`; the plugin only reads the nodes and reports issues. A date alone counts whole calendar days in `timeZone`, and a time with no offset is read in that zone. `Intl.RelativeTimeFormat` writes the words, in English unless `locale` says otherwise, and a date at or past `threshold` (`3w` by default, a number and `s m h d w mo y`, or `none`) becomes a short date instead, with the relative text in its tooltip. An unreadable date stays as written and is reported.
  - `describeTime()` and `relativize()` in `src/client.ts` are self-contained, because comark-properties inlines both as one script: `relativize(root)` rewrites every `time[datetime]` under `root` from its `datetime` against the reader's clock, at once, on `visibilitychange`, and each minute while the tab is visible.
  - The tooltip is a fixed pill placed with anchor positioning, that flips below when there is no room; without anchor positioning it opens above the text. With no script, or no comark-motion, CSS opens it on `:hover` after 300ms or on `:focus`, and a small script only lets Escape close it. When `window.__comarkMotion` is there, the script marks the time `data-ctm-motion`, which turns the CSS path off, and adds an `aria-hidden` copy of the pill marked `data-motion-appear` on hover or focus, then removes it, so the layer's appear effect rises it from behind the time and plays its exit. The pill in the markup stays for `aria-describedby`.
  - Rendered HTML keeps its words until it is parsed again, so a host that caches pages passes `now` or runs `relativize()`.
- `packages/xref` is `comark-xref`.
  - Its parse plugin numbers, in document order, images alone in their paragraph, elements with a `fig-` id, and `::table`s with a `tbl-` id. It wraps such an image in a `figure` with a numbered `figcaption`, gives a table a numbered `caption`, and replaces each `:ref{#id}` with a link that reads "Figure 1".
  - Its output is plain elements, so it has no renderers and ships no styles.
  - Pandoc's `@fig-x` isn't read, since `@name` is a mention in comark-chips and comark-github.
- `packages/zoom` is `comark-zoom`.
  - `src/index.ts` is the parse plugin. It marks content images and adds one `zoom-runtime` node to a document with anything to zoom. It leaves the images inside `::zoom` alone, and inside carousel's and annotate's blocks when `state.options.plugins` registers that plugin, so an app's own `::carousel` still zooms its images. An image in a table cell is a thumbnail unless `thumbnails` is `false`, whatever `images` says: it gets `data-zoom-thumb`, `loading="lazy"`, and its ratio as `--cz-ratio`, which the styles fit into `--comark-thumb-height` by `--comark-thumb-width`. An image's `link` becomes `data-zoom-href`, which the zoomed view shows as a link in its header. Unless `size` is `false`, it gives every image without both sides its `width` and `height` from `measure()`, so the page keeps the image's room before it loads.
  - `src/size.ts` is `comark-zoom/size`. `measure()` reads a picture's or a video's size from the first 64 KB of a URL (a range request) or from a data URI, cached per URL. `sizeOf()` reads it from bytes (PNG, JPEG, GIF, WebP, SVG, AVIF, MP4, MOV, WebM), turned by EXIF orientation or the track's matrix. A relative path, a format it doesn't know, or a file that doesn't answer within 5 seconds gets nothing.
  - An item with `data-zoom-width` opens with its copy laid out at that width in pixels, not the item's width on the page, and the travel scales the copy down to meet the item. comark-annotate's table thumbnails use it.
  - comark-media and comark-annotate bundle `size` the way they bundle the theme, so every block that loads a picture or a video keeps its room.
  - `src/script.ts` is the browser script. `script()` is self-contained because the HTML renderer inlines its source. `src/client.ts` exports `start()`, which runs it with the bundled styles. The Vue, React, and Svelte components call it on mount and stop it on unmount.
  - `src/theme.ts` resolves the shared `--comark-*` tokens from Nuxt UI's `--ui-*` variables, then shadcn/ui's. `comark-zoom/theme` exports it alone. `comark-github`, `comark-embed`, and `comark-tabs` have it as a dev dependency and bundle only this entry, so they don't install zoom or carry its styles.
  - `src/html.ts`, `src/vue.ts`, `src/react.ts`, and `src/svelte/` are the renderers. They all output the same markup.
- `packages/ui` is `comark-ui`: every other package in one install, and the one the docs recommend. It has no docs page of its own: `docs/pages/getting-started.md` is its page, and its homepage is the site. Add a new package here too.
  - `preset()` in `src/index.ts` takes one renderer's entries of the packages with components, adds the parse-only ones itself, and returns `{ plugins, components }` in the order the docs render with, plus `scripts`: every inline script the HTML components of the plugins that are on can write. Each package with a script exports its own list as `scripts` from `/html`, its dependencies' included, so a host can nonce or hash them. One `createIcons()` is shared by icon, cards, details, file-tree, files, tabs, and code. Each renderer entry only passes its imports. The Vue, React, and Svelte entries leave out annotate, comments, diff, and quiz.
  - `src/info.ts` is `comark-ui/info`. `componentInfo(options)` collects the packages' `componentInfo` for the plugins those options turn on, and each preset returns it as `componentInfo`, without the blocks its renderer leaves out. Add a new package's map there.
  - It re-exports comark-critic's `css` as `criticCss`, since a project can't import a dependency of a dependency.
  - Its build writes `comark-ui/style.css`: every dependency's `style.css` and the Mermaid wrapper's styles, all in the `comark` layer, for a server-rendered page to link. `test/style.test.ts` checks it through the package's exports.
  - Typeset: `src/typeset-css.ts` is the text around the blocks, shadcn/typeset on the `--comark-*` tokens, with no imports but the theme, so `comark-ui/client` exports it to browsers too. `src/typeset.ts` is its plugin, on by default, which puts one `typeset-styles` node first in the document, so a streaming renderer that matches blocks by index never replaces the `<style>`.
    - Every renderer, Vue, React, and Svelte included, writes that node as a `<style>` in the document rather than on mount, because its `@scope` with no selector scopes to the style's parent. A server render therefore arrives styled.
    - It paints T3 Code's grain as the root's `background-image` through `--comark-grain` (`none` turns it off).
    - It sits in `@layer comark { @layer typeset }`, below every block's rules in `comark` itself, whatever order the styles load in.
  - `src/table-layout.ts` is the `tableLayout` plugin, on by default and separate from typeset, since a host that styles the text itself (Drop) still wants it. It reads each top-level Markdown table's cells while parsing and writes only data attributes the typeset styles: `data-short` on a short column's cells (`"chips"` where two chips may break apart). A table wider than a readable column goes in a `div` with `data-wide` and `data-width`, its estimated width in the em steps `TABLE_WIDTHS` in `typeset-css.ts` lists, which Drop reads to make way for it; a narrower one with a prose column goes in a `div` with `data-fit`, for its phone layout. With two or more long columns the table is a grid (`data-cols`): short columns take `min-content`, and long ones share the rest by `data-w<n>` weights that `shares()` picks to make the table as short as it can. One that can stack also gets `data-stack`, `data-fold` (the width in em where its narrowest prose column falls under 9.5em), `data-col`, and `data-row`. Every table that can become a grid states its ARIA roles. Container queries stack it below `data-fold` and turn each row into one column below 32em. `e2e/table-layout.ts` checks the layouts in Chromium, Firefox, and WebKit.
  - Mermaid: it registers comark-pele, a third-party plugin, under `mermaid`.
    - `src/client.ts` maps Pele's `--pele-*` variables to the `--comark-*` tokens on its `.pele-diagram` card, and each entry adds those styles the way a package's components do.
    - Every entry wraps Pele's card in a `.cmm` div with the source in `data-source` and a bar of Copy image and Copy source, one string from `mermaidBar()` in `src/client.ts`.
    - `src/script.ts` is the bar's script. The HTML entry inlines it once per document and exports it as `mermaidScript` for hosts that allow scripts by hash.
    - In HTML the card zooms with comark-zoom unless the preset's `zoom` is `false`, and the wrapper is the wide block. In Vue, React, and Svelte, Pele's `mount()` zooms it in place.
    - The Vue entry imports only the parse plugin from `comark-pele` and loads `comark-pele/vue` with `defineAsyncComponent`, so Pele is a separate chunk that a document without a diagram never loads. Vue's server renderer waits for it. React's `renderToString` and Svelte's server render can't wait for a lazy component, so those entries import it statically.
  - `src/issues.ts` draws `meta.issues` as a box for the document's author: `renderIssues()` in `comark-ui/html` and `ComarkIssues` in `comark-ui/vue` share its markup, and `comark-ui/style.css` carries its styles.
  - `src/html-vue.ts` is `comark-ui/html/vue`, an entry of its own so an app that renders on the server bundles none of the Vue components; `comark-ui/vue` re-exports it. Its `ComarkHtml` shows HTML that `comark-ui/html` rendered and runs its inline scripts, which `v-html` leaves inert. It reruns them on mount and on each change, since every package's script starts once per page. The docs site shows the HTML-only blocks with it.
  - `src/highlighter.ts` is `comark-ui/shiki`. `createLazyHighlighter()` returns the preset's `shiki` option: one Shiki on the JavaScript regex engine, with the host's grammars and themes as dynamic imports, each grammar loaded on first use. `shiki` is an optional peer dependency, so the preset itself bundles no grammars.
  - `src/nuxt-ui.ts` is `comark-ui/nuxt-ui`. `nuxtUiTheme()` rebuilds a Nuxt UI app's `--ui-*` variables from its `ui.colors` and main CSS, for pages that render Comark outside the app. It mirrors Nuxt UI 4.12's `runtime/index.css` and colors plugin, so recheck it when Nuxt UI changes them.
  - Its build copies every agent skill in the root `skills/` into `dist/skills/<name>/`, so apps can bundle the skills that match the plugins they installed. It also inlines their files as text in `comark-ui/skills` (`src/skills.ts`, filled by `tsdown.config.ts`) for a host that can't read `node_modules`, such as a Worker. `test/skills.test.ts` checks both through the package's exports.
  - `docs/plugins.ts` renders the site through the preset, and comark-linter loads it before the separate packages.

### Shared code and skills

- `shared/` holds the helpers more than one package needs. tsdown bundles each into the packages that import it by relative path, so nothing in it is published on its own. Svelte components ship as source and can't import from it. Add a helper here when a third package needs it, rather than copying it.
  - The plugin kit (see Writing a plugin): `nodes.ts` (`isElement`, `childrenOf`, `isContent`, `walk`), `issues.ts` (`Issue`, `report`), `props.ts` (`Data`, `dataOf`, `propsOf`), and `once` in `html.ts`.
  - `text.ts`: reads a prop as text (`scalar`, `text`, `rawText`), and has `clip` for quoting an author in an issue, `errorText`, and the FNV-1a `hash` that ids derive from.
  - `html.ts`: `attr`, `inlineScript`, and `once`. `url.ts`: `isWebUrl`.
  - `picture.ts`: an image alone in its block, or a link around one, and its caption, for carousel, figure, and xref.
  - `scripted.ts`: the rules a block's layout takes once its script runs, for carousel, magic-move, table, and tabs.
  - `shiki.ts`: `shikiDark`, the styles that turn Shiki's tokens with the page's dark mode, for code, diff, and ui.
  - `browser.ts`: the tree-and-pane shell of comark-files, a DOM contract rather than markup. A block marks its grid `data-browser`, with a `nav` tree whose file rows are `a[data-file]` and one `[data-panel]` with its `data-path` per file, the hidden ones `data-inactive`. `browserCss(root, tree)` lays it out, and `browse()`, which the HTML renderers of comark-files and comark-diff's `::pull` inline, shows one panel at a time on every block that uses it. A host opens the panel holding an element by dispatching a bubbling `comark:reveal` from it, and hears each change of the panel shown as a bubbling `comark:select` on the `[data-browser]`, with `detail: { path, id }`.
  - `code-motion.ts`: the code mover of magic-move and tabs. `file-icons.ts`: the VS Code icon per file name, for file-tree and tabs. `annotation-info.ts`: the `componentInfo` of `::annotation`, which annotate and charts share.
  - `styles.ts`: the `addStyles(name, css)` every `client.ts` wraps.
  - `disk.ts`: the root-guarded reader behind `include`, `table`, `tests`, and `cast`.
  - `component-info.ts`: the `ComponentInfo` type every package's `/info` entry uses.
  - `markdown-it.ts`: bundled by each package that adds Markdown syntax. Comark builds nodes from a closed table of token types, so these plugins emit `blockquote` or `mdc_inline_span` tokens with their own tag, never `mdc_block_slot`, which a `::component` reads as a named slot. It also places rules next to anchors that may be missing, as Comark's are under `registerDefaultPlugins: false`, and keeps one markdown-it function per set of options, since Comark caches parsers by their identity.
- `skills/comark-ui` is the agent skill for the blocks.
  - `vp dlx skills add onmax/comark-ui` installs it from GitHub, the docs serve it under `/.well-known/skills/` through nuxt-agent-discovery, and comark-ui ships it.
  - `SKILL.md` installs the plugins, routes each block to its package's reference in `references/`, and holds what several packages share, such as the marks.
  - `test/workspace.test.ts` checks that every package has a reference linked from `SKILL.md` that ends with its Register section. A new package adds one, and a change to a package's syntax updates it.
- `skills/before-after-evidence`, `review-document`, `report`, `visual-explanation`, and `teach-lesson` are the skills for a whole document: what goes in it and in what order.
  - `vp dlx skills add onmax/comark-ui` lists them beside comark-ui and installs the ones picked.
  - Each installs alone, so it carries the syntax of the blocks it uses in `references/blocks.md` and links nothing outside its folder. Its `references/example.md` is a finished document.
  - Each has a page in `docs/pages/skills/` that leads with that example rendered.
- Before you fix a bug that a library onmax, vite-hub or words-with-agents owns from inside a consumer, read [Library ownership](skills/library-ownership/SKILL.md). Install it with `npx skills add onmax/comark-ui --skill library-ownership`.
  - Keep the rule in this skill, since AGENTS.md in each repository links to its `main`. Its [docs page](docs/pages/skills/library-ownership.md) uses a review example in place of a finished document.

### Docs site

- `docs/` is the docs site: a Nuxt app on `@vite-hub/docs`, which draws the shell (rail, sidebar, search, page actions, `llms.txt`, raw Markdown, MCP) and prerenders every page.
  - `docs/content.ts` writes `docs/content/`, the folder the module reads: `docs/pages` as it is, and each package's `docs/` as a section under its name. The module's frontmatter schema is strict, so the copy keeps only the fields it knows. Edit the sources, never `docs/content/`.
  - `docs/sections.ts` orders the packages in the rail (`packageOrder`), lists the rail's categories, and names the site's own sections. A package's `group` frontmatter picks its category.
  - `docs/markdown.ts` is the parser the module runs on the server, with the plugins in `docs/plugins.ts`, and the playground link of each `::example`. The module draws comark-ui's blocks, the blocks that have only an HTML renderer (annotate, diff, quiz, comments), `::examples`, `::example`, `::correct`, and `::incorrect`, and links `comark-ui/style.css`. `docs/app/components/content/` holds only the site's own blocks.
  - The landing is `docs/pages/index.md`, in `@vite-hub/docs`'s `home` layout, with its styles in `docs/app/assets/landing.css`. Its blocks are content components too: `::landing-hero`, `::packages` (the canvas of cards), `::hero` (the studio), and `::drop`, then `::landing-footer`. `docs/studio.ts` turns `::hero` into the `studio` node while the page parses, and `docs/landing.ts`, run before Nuxt, writes the package list and stars to `docs/.generated/landing.json` and renders a card for each example its `onCanvas` list picks into `docs/public/canvas-cards.json`.
  - Pages have no trailing slash: link `/zoom`, not `/zoom/`. Cloudflare redirects the slash form (`html_handling` in `wrangler.jsonc`), and nothing else redirects: an old host or a moved page is gone.
  - Every `@vite-hub/*` package comes from pkg.pr.new at one vite-hub/vitehub commit, in the catalog. When the module lacks something, fix it in vitehub and pin the PR's or `main`'s pkg.pr.new build, not a patch.
  - Tests that import Nuxt app code from `docs/` need its generated types: run `pnpm --dir docs run prepare` first when `docs/.nuxt/tsconfig.app.json` is missing. It skips `nuxi prepare` until `pnpm build` has built comark-ui, since `@vite-hub/docs` loads comark-ui's build when Nuxt loads the module, and `pnpm install` runs it first.
  - Its Nitro output in `docs/dist` is a Cloudflare Worker (`wrangler.jsonc` at the root) that runs before the static assets, so an agent that asks a page for Markdown gets its copy (`docs/server/middleware/assets.ts`).
  - `docs/links.ts` (run at the end of `pnpm docs:generate`, and with the playground links by `pnpm docs:links`) checks internal links and fragments in `docs/dist/public`, so a link with a trailing slash, a missing page, or a missing heading fails.
  - `docs/server/routes/badge.svg.ts` is the badge.
  - ViteHub adds the team's tools, all limited to the people in `docs/server/utils/team.ts`: GitHub sign-in at `/sign-in` (`docs/server/auth.ts`) and comments (`docs/server/comments.ts`) on the site, and the Markdown editor (`docs/server/content.ts`) in the ViteHub Console, which edits the sources in the repository. The site serves the Console only `POST /_vitehub/rpc`, for calls the Console signs (`docs/server/console-authorize.ts`). `docs/CMS.md` has the setup.
- Pages:
  - Each package has one page, `packages/<name>/docs/index.md`, which `files` keeps out of npm. It is written for comark-ui users in the shape `docs/WRITING.md` gives; read that before you write or restructure any page.
  - A page's API section ends with `### Package`, which installs and registers the package alone. A block's page has no installer, because Getting started installs comark-ui.
  - A package with several rich components gets a page each in its `docs/components/` (annotate), or beside its page in its `docs/` (comark-charts' `notes.md`). Every chart type, gantt and Vega-Lite included, is on the Charts page, since they're one block. comark-linter keeps several pages.
  - `docs/pages/` holds the rest of the site: the landing page, guides, recipes, and comparisons.
  - `docs/pages/doctor/` is the linter's rules: an overview and one page per rule, at `doctor/<rule without comark/>.md`, with no frontmatter, since `docs/content.ts` takes the title from the catalog. Each page has an `::incorrect` and a `::correct` block around one fenced example. `test/doctor.test.ts` checks that every rule has a page, that the incorrect example reports its rule alone, and that the correct one reports nothing. Vite Doctor links each code to its page.
  - Search reads every page's title, headings, and text.
- A reference table, `| Prop | Default | Description |` (or Option or Attribute), is drawn with comark-fields, while the Markdown copy keeps the table.

## Writing a plugin

Start from the kit in `shared/`, not from a sibling package. A sibling brings its private helpers with it, which is how most of the copies the kit replaced began. `test/kit.test.ts` fails on a new copy of `isElement`, `childrenOf`, `clip`, or `Data`, on a direct write to `meta.issues`, and on a hand-written once-per-render guard, and the casts of element children it counts may only fall.

- Walk the tree with `walk()`: return a node to put in the element's place, or `false` to skip its children. Only a walker that writes to its parent by index, or awaits each node, keeps its own loop.
- Read props with `propsOf(node, dataOf(tree))`, so `:bound` props resolve as Comark resolves them.
- Collect `Issue`s and add them with `report(tree.meta, issues)`, which appends. Quote what an author wrote with `clip()`.
- Wrap an HTML renderer's styles and script in `once()`, so a document gets them once.
- Once the parse plugin and its first renderer work, read the diff before you write the others. A mistake in the first copy reaches the Vue, React, and Svelte ones too.

## Rules

- Follow the 90/10 rule. If a feature would take most of the code for a small share of users, leave it out.
- Test through the public interface: parse plus render. Don't test internals.
  - The Playwright tests in `e2e/` (`pnpm test:e2e`, after `pnpm build`) test the components, not the docs site: each renders its Markdown into a page with `setContent` or `fixture()` from `e2e/helpers.ts`, and the server only answers with the images in `docs/public`.
- Rendering never throws. Problems go in `meta.issues`, one sentence each that names the block and the fix. Every plugin appends to the list and never replaces it, since several run on one document.
- Each issue also names its rule, `comark/<package>/<kind>`, in `meta.issueRules`, keyed by the sentence. Plugins merge into it the same way. A new kind of issue needs its rule in `packages/lint/src/rules/<package>.ts` and a page in `docs/pages/doctor/<package>/`.
- Comments are rare and explain why, never what.
- Use the platform before JavaScript. See Browser support below.
- A block gets its motion from comark-motion, by the role of its elements (a `button`, a `role="tab"` with `aria-selected`, a `<summary>` and a chevron marked `data-motion-chevron`, a `data-motion-appear` hint), or from a helper on `window.__comarkMotion`, never by hand. The layer can't move a pseudo-element, so a chevron or a tab's surface is a real element. `test/motion.test.ts` fails on a hand-written transition, animation, `@keyframes`, WAAPI call, or frame loop that moves something; color and opacity fades are fine. A part that draws its own picture goes on its own-motion figures list, with the reason.
- Each package's classes start with its own prefix, since every package's styles share the `comark` layer. Pick an unused prefix for a new package. Taken: `ca` annotate, `cc` carousel, `cch` charts, `cp` chips, `ck` code, `cd` diff, `ce` embed, `cgc` github, `ci` icon, `ckb` keys, `cs` steps, `csl` social, `ccr` cards, `cb` badge, `ct` tabs, `cz` zoom, `cca` cast, `cm` media, `cqr` qr, `cfl` fields, `cft` file-tree, `cfs` files, `cdt` details, `cco` colors, `ccm` critic, `cl` links, `cfm` properties, `cso` sources, `cdg` diagrams, `cmt` metrics, `cfn` footnotes, `cxr` xref, `cn` code-notes, `ctr` tests, `cqz` quiz, `cmk` mark, `cmh` math, `cht` chat, `cmv` magic-move, `cr` comments, `ctm` time, `cgg` git-graph, `cbr` bundle, and `cmm` comark-ui's Mermaid wrapper, `cis` comark-ui's issues box, and comark-ui's editor `cue` (uploads), `cev` (the component view), and `cel` (the code language select).
- A block whose outer element draws its own frame (a border, a card, or a surface) carries `data-comark-frame` there, in every renderer, so a host can leave it out of a frame of its own. A new framed block adds it, and the docs' example frames select it rather than listing classes.
- Style another package's blocks only through the roots its `theme()` call names and the attributes and variables it documents, unless you list it in `dependencies` because you render its markup. When a container needs more, add it to the other package's contract, as comark-code's `data-code-header` does for code groups. `doctor/parts.ts` enforces this in `pnpm run doctor`.
- A package comark-ui installs depends only on workspace packages, since comark-ui installs each dependency whole for every user. Put third-party code in `devDependencies`: tsdown bundles the part you import, and `tsdown.shared.ts` writes its licence to `dist/THIRD-PARTY-LICENSES.md`. `test/workspace.test.ts` lists the exceptions.
- Every build runs publint, so a package whose `exports`, `files`, or types don't resolve fails to build. Svelte entries ship as source with a hand-written `index.d.ts`; keep it in step with the components' props.
- `pnpm ready` formats, lints, typechecks, builds, tests, and runs Vite Doctor with the strict TypeScript preset (each package's `doctor.config.json`). Run it before opening a PR; CI runs the same steps.
- Use conventional commit titles. uppt builds the release from them (see Releasing below).
- A pull request that changes how a block looks shows the change, before and after.
  - After `pnpm docs:build`, screenshot each touched package's page from `pnpm --filter comark-ui-docs preview`, in light and in dark, and the same page on https://comark-ui.onmax.me, which is `main`.
  - Publish a Comark document with one `::compare` per package, before then after, to Drop. Link it from the PR description and give the maintainer the link.
  - A new block has no before, so show its after alone.
- Never comment on issues or pull requests without explicit consent.

## Review guidelines

Automated reviewers read this section.

- Report a library ownership finding only when the diff fixes a reproducible problem of a library that onmax, vite-hub or words-with-agents owns inside a consumer, or leaves that library's change undone. Quote the diff, name the owning library, a failure you can reproduce without the app, and the missing owner PR. Never link a private repository or customer from a public PR. Leave app-specific code, Comark (`comarkdown/*`), Nuxt, Nitro and H3 alone, and suggest nothing for repositories others own. Guide: [library-ownership](https://github.com/onmax/comark-ui/blob/main/skills/library-ownership/SKILL.md).

## Browser support

**The support floor** is the latest two Chrome and Firefox releases plus the current and previous Safari major (27.2 and 27.1 as of November 2026). Every block works there, in the HTML renderer's inline scripts as much as in the components.

- **Use a feature directly** when [webstatus.dev](https://webstatus.dev) shows it in every browser of the floor. Write the native element or property; don't add a feature check or a fallback for it.
- **When a browser of the floor lacks a feature** and the block still works without it, use it under `@supports`, with no fallback. comark-tabs is the reference: the open tab's surface lightens with relative `oklch(from …)` colors where they exist, and elsewhere keeps the page's background.
- **When a block breaks without the feature**, keep the JavaScript, or load a polyfill behind a feature check from bundled code only, never from a CDN.
- **Inline client scripts never carry polyfills.** The HTML renderers inline a function's source with `toString()`, so nothing it imports reaches the page. `test/inline-scripts.test.ts` fails when a module whose function is inlined imports one.
- **Dates** need no library. Format with `Intl` (`DateTimeFormat`, `RelativeTimeFormat`, `DurationFormat`). Temporal waits until stable Safari ships it; then load `temporal-polyfill/global` through a dynamic import, in bundled code only, until it's in the whole floor.
- **Prefer native elements:** `popover` and `popovertarget` for cards and menus, `<dialog>` with `showModal()` for anything modal, and `<details>` for disclosures. They bring Escape, light dismiss, focus return, and the top layer, so don't write those by hand.
- **Positioning** uses CSS anchor positioning (`anchor-name`, `position-area`, `position-try-fallbacks`) under `@supports`, with the JavaScript placement kept as the fallback where it's missing. comark-sources' citation card and comark-ui's component view panel do this.
- **Known exceptions**, each until the browsers catch up:
  - The side outline follows the scroll in JavaScript (`scroll.scrollTo` in `packages/outline/src/script.ts`), because `scrollIntoView({ container })`, which would scroll only the rail, is Chrome-only.
  - comark-sources opens its card on hover in JavaScript, because `interestfor` is Chrome-only.
  - Dialogs don't use `closedby` until Safari 27.3 is stable. Until then a click outside closes them in JavaScript.

## Releasing

uppt opens a draft `release/vX.Y.Z` PR from conventional commits on `main`, in lockstep for every package matched by `packages/*`. Merging it tags the version, and the publish job waits for a maintainer to approve the `npm` environment in GitHub Actions. Then it publishes each package to npm through OIDC trusted publishing.

- A new package needs a trusted publisher on npmjs.com before its first release, with workflow `release.yaml`, environment `npm`, and `npm publish` allowed.
- Publishing goes in waves of dependency order, so comark-ui follows its plugins and comark-linter follows comark-ui. A package that fails stops every later wave, so `latest` never names a sibling version npm lacks.
- pnpm ranks a staged publish above a direct one, and its `trustPolicy: no-downgrade` refuses any version with weaker evidence than an earlier one. Packages with a staged version (comark-annotate, comark-carousel, and comark-zoom from 0.1.0 to 0.2.0, and the 0.14.2 packages approved on npmjs.com) need exact-version exceptions under that policy. The docs' pnpm trust errors section lists them.
- If publishing fails after the tag exists, run `gh workflow run release.yaml --repo onmax/comark-ui --ref vX.Y.Z` and approve it again. It skips versions already on npm.
- The docs deploy through Cloudflare Workers Builds on every push to `main`.
