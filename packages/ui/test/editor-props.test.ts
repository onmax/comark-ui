import { expect, it } from "vite-plus/test";
import { createEditorCodec } from "../src/editor.ts";
import { readComponentProp, writeComponentProp } from "../src/editor-props.ts";

it.each(["::note\nHello\n::\n", ":note[Hello]\n"])(
  "writes typed fields and references in %s",
  async (source) => {
    const codec = createEditorCodec();
    const doc = await codec.fromMarkdown(source);
    const first = doc.content![0]!;
    const node = first.type === "paragraph" ? first.content![0]! : first;
    const speaker = writeComponentProp({ speaker: "Ada" }, ":speaker", "authors.0")!;
    const props = writeComponentProp(speaker, "open", false)!;
    node.attrs!.props = writeComponentProp(props, "count", 3);
    const markdown = await codec.toMarkdown(doc);
    expect(markdown).toContain('{:speaker="authors.0" :open="false" :count="3"}');
    expect(await codec.verify(markdown)).toMatchObject({ writable: true });
    expect(readComponentProp(props, "open", "boolean")).toBe(false);
    expect(readComponentProp(props, ":speaker", "string")).toBe("authors.0");
    expect(writeComponentProp(props, "open", undefined)).toEqual(speaker);
    expect(writeComponentProp(speaker, ":speaker", undefined)).toBeUndefined();
  },
);
