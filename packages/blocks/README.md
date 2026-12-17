# comark-blocks

Define the Markdown a component accepts once. Give the same definition to an agent, an editor and the page that renders the result. The host chooses how to store, review and publish documents.

```sh
pnpm add comark comark-blocks
```

```ts
import { parseMarkdown } from "comark";
import { defineBlocks } from "comark-blocks";

const notes = defineBlocks({
  "field-note": {
    label: "Field note",
    description: "Start with a heading and list the routes.",
    props: { tone: { type: "string", default: "quiet", options: ["quiet", "bright"] } },
    template: "## **New** routes\n\n- [Walk](/walk)\n- [Ride](/ride)",
    content: { headline: { from: "heading", required: true } },
  },
});

const markdown = await notes.create("field-note");
const page = await parseMarkdown(markdown, { plugins: [notes.plugin] });
```

Send `notes.componentInfo` as JSON to an agent or pass it to the editor as `components`. Keep the original Markdown for edits. Render the `headline` slot and the default slot on the page. Check `page.meta.issues` for missing or duplicate content.

The same API ships in `comark-ui/blocks`. See [the guide](https://comark-ui.onmax.me/blocks) for images, repeated components and custom rules.
