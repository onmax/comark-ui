# Site components

Read the site's component catalog before editing. Each key names a fence. Check its description, prop types and options, `template` and `content`. The template is the Markdown *inside* the fence. A site's rules decide which headings, paragraphs, lists and quotes fill slots.

For a field note whose first heading supplies the headline, write the heading once.

```md
::field-note{tone="quiet" :guide="frontmatter.guides.0"}
## **New** routes

- [Walk](/walk)
- [Ride](/ride)
::
```

Keep prose, pictures and links in Markdown. Keep settings on the fence. Preserve bound paths, unknown props and nested blocks when editing. Fix the issues the site's parser reports. Save the original Markdown. The page builds slots again on each render.

## Register

Import `defineBlocks` from `comark-ui/blocks` or `comark-blocks`, and `* as m` from `markshape` for the schema of its props and body. The `content` and `children` options and the types in `props` are gone: see the migration guide at `/blocks/migration`. For example, `const notes = defineBlocks({ "field-note": { label: "Field note", description: "Start with a heading.", schema: m.block("field-note", { props: { tone: m.optional(m.picklist(["quiet", "bright"]), "quiet"), author: m.optional(m.bound()) }, fragments: { headline: m.heading(), body: m.richText() } }), template: "## New routes" } })`. A prop is `m.boolean()`, `m.number()`, `m.picklist([…])`, `m.pipe(m.string(), m.url())` or `m.bound()` for a reference written `:author="frontmatter.author"`. The `props` option only takes a `description` and a `default` per prop. Pass `notes.componentInfo` to an editor as `components` and to agents as JSON. Use `await notes.create("field-note")` for a new block. Parse the page with `{ plugins: [notes.plugin] }` and register the site's renderer for the tag.
