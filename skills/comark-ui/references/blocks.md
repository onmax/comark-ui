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

Import `defineBlocks` from `comark-ui/blocks` or `comark-blocks`. For example, `const notes = defineBlocks({ "field-note": { label: "Field note", description: "Start with a heading.", content: { headline: { from: "heading", required: true } }, template: "## New routes" } })`. Pass `notes.componentInfo` to an editor as `components` and to agents as JSON. Use `await notes.create("field-note")` for a new block. Parse the page with `{ plugins: [notes.plugin] }` and register the site's renderer for the tag.
