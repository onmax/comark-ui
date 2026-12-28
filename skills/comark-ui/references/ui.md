# Every plugin in one install

comark-ui registers every comark-ui package for one renderer, in the order they need, with one icon resolver shared by `:icon`, cards, details, file trees, tabs, and code actions. SKILL.md's Install section shows the basic use. This page covers the options, what the preset turns on, the other renderers, and how the linter uses it.

## Options

`comarkUi(options)` returns `{ plugins, components }`. Each key is a package's name without `comark-`, in camelCase, such as `fileTree`, `codeNotes`, or `readingTime`. The exceptions are `math` for comark-mathml, `outline` for comark-outline, and `mermaid`, `shiki`, and `typeset`, which are not packages. `false` turns a plugin off along with its components, and an object turns it on with those options. `true` turns on `include` and leaves the others as they are:

```ts
comarkUi({
  zoom: false,
  code: { actions: [{ id: "run", label: "Run" }] },
  github: { callouts: false, references: { repo: "owner/name" } },
  table: { root: "data" },
  include: { root: "content", base: "guide" },
});
```

`github` takes its three plugins by name, `callouts`, `references`, and `html`, and `links` takes `external` and `anchors`. Each package's reference lists its own options. The order stays fixed whatever you pass: `include` runs first, so the others read what it pastes, and `code` and `codeNotes` run late, after every plugin that writes code blocks.

## What it turns on

- Every plugin except `include`, which reads files from disk. `include: { root, base }` turns it on, or `{ read }` in a browser or an edge runtime. `include: true` reads under the working directory.
- `cast`, `table`, and `tests` get a reader that finds no file. Inline casts, CSV fences, and pasted JUnit reports render, and a `src` file doesn't load until you pass `{ root }` or `{ read }`. Any other options object replaces that reader too, so the plugin reads under the working directory.
- Two plugins use the network while parsing by default: `chips` downloads favicons and avatars, and `icon` fetches icon sets from the Iconify API. In a browser, pass `chips: { download: false }`, because a browser may not download another site's images. To parse offline, also pass `icon: { fetch: false }` with your icon sets in `collections`. `diagrams` leaves its fences as code unless you pass `diagrams: true`, which sends each diagram's source to `https://kroki.io`, or `diagrams: { server }` with your own Kroki.
- Media sizing reads only data URIs by default. `zoom: { size: true }` and `media: { size: true }` also fetch remote files while parsing, and `annotate: { size: true }` does so at HTML render time. Enable these only for trusted documents, because the requests follow redirects and can reach private networks. `{ size: false }` turns measurement off for that plugin; authored dimensions and screenshot viewports still work.
- `icon`'s options apply to every icon the preset draws, in cards, details, file trees, tabs, and code actions too.
- `mermaid` draws `mermaid` fences with comark-pele, on the server and offline. In the HTML entry the diagram zooms with comark-zoom unless `zoom` is `false`. `mermaid: false` turns it off.
- `shiki` highlights fenced code with your own Shiki, before comark-code: `{ highlighter: (language) => shiki | undefined, themes: { light, dark } }`. It is off until you pass it, so the preset bundles no grammars. `createLazyHighlighter({ languages, aliases, themes })` from `comark-ui/shiki` builds that pair from dynamic imports of Shiki's grammars and themes, loading each grammar the first time a fence uses it, so pass its result as `shiki`. `maxBlocks` and `maxSource` cap how many blocks, and how many characters of code, a document highlights; the blocks past them show plain, each with an issue.
- The HTML preset's `scripts` lists the text of every inline `<script>` the plugins that are on can write, so a host with a strict Content Security Policy can hash them or add its nonce without rendering a document first. Vue, React, and Svelte run theirs from the bundle, so theirs is empty.
- comark-critic has no component to add its styles, so put `criticCss`, which every entry exports, in the page.
- `renderIssues(meta, { title, hint })` from `comark-ui/html`, and `ComarkIssues` from `comark-ui/vue`, draw a document's `meta.issues` as a box to put above it, for a host that shows authors what to fix.
- The preset styles the text around the blocks, scoped to the element the document renders into, on the same `--comark-*` tokens. Pass `typeset: false` when the site already styles Markdown, such as with Tailwind Typography's `prose`.

## Renderers

| Renderer | Entry |
| --- | --- |
| `@comark/html` | `comark-ui/html` |
| `@comark/vue` | `comark-ui/vue` |
| `@comark/react` | `comark-ui/react` |
| `@comark/svelte` | `comark-ui/svelte` |

The Vue, React, and Svelte entries leave out annotate, comments, diff, and quiz, which render only to HTML. Screenshots, compares, diffs, suggestions and comments, and the marks on charts need `comark-ui/html`.

To use another renderer, install it in place of `@comark/html`, such as `pnpm add comark @comark/vue comark-ui`, and pass it `plugins` and `components` as you would one package's. The preset needs Vue 3.5, React 18, or Svelte 5.20 or later. Every entry exports the `PresetOptions` type, and `comark-ui` itself exports `preset(renderer, options)`, which builds the same pair from renderer entries you pass.

## In the linter

comark-linter imports `comark-ui/html/plugins` when the project has it, and lints with all the plugins and component names of `comark-ui/html`, ahead of any comark package installed on its own, so none runs twice. It passes options of its own, so the app's options don't reach it:

- It draws no chart or diagram, and downloads no chip image.
- `::cast`, `::table`, and `::tests` read their `src` files from the working directory.
- `include` stays off until a lint config adds it, as [include](include.md) says.

## Register

- In `comark-ui`: this is the preset itself, registered as Install in SKILL.md shows.
- Alone: each plugin is its own package, registered as its reference says. The preset ships in lockstep with them, so `comark-ui@X` holds every plugin at version `X`.
