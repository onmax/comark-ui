import { type Editor, type EditorOptions, getSchema } from "@tiptap/core";
import { Fragment, type Node as DocumentNode } from "@tiptap/pm/model";
import { parseMarkdown } from "comark";
import { describe, expect, it, vi } from "vite-plus/test";
import { bindEditor } from "../src/editor/binding.ts";
import {
  checkMarkdown,
  fromMarkdown,
  readFrontmatter,
  toMarkdown,
  writeDocument,
} from "../src/editor/markdown.ts";
import { ComarkKit } from "../src/editor.ts";

const schema = getSchema([ComarkKit]);
const read = async (markdown: string) => schema.nodeFromJSON((await fromMarkdown(markdown)).doc);
const text = (value: string) => schema.nodes.paragraph!.create(null, schema.text(value));

describe("bindEditor saves", () => {
  async function bind(markdown: string) {
    const writes: string[] = [];
    let update = () => {};
    const editor = {
      state: { doc: await read(markdown), config: { pluginsByKey: {} } },
      commands: { setMeta() {} },
      chain: () => ({ setContent: () => ({ command: () => ({ run() {} }) }) }),
      setEditable() {},
      destroy() {},
    };
    const change = vi.fn();
    const binding = bindEditor({
      components: false,
      view: () => () => ({ dom: document.createElement("div") }),
      create: (options: Partial<EditorOptions>) => {
        update = () => options.onUpdate?.({} as never);
        return editor as unknown as Editor;
      },
      write: (saved) => writes.push(saved),
      change,
    });
    binding.sync(markdown);
    await vi.waitFor(() => expect(change).toHaveBeenCalledOnce());
    const edit = (doc: DocumentNode) => {
      const reads = vi.spyOn(doc, "children", "get");
      editor.state = { ...editor.state, doc };
      update();
      return reads;
    };
    return { binding, change, edit, writes };
  }
  const versions = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      schema.nodes.doc!.create(null, [text(`Version ${index}`)]),
    );

  it("writes the last edit of a burst, and serializes none between the first and the last", async () => {
    const { edit, writes } = await bind("Start\n");
    const reads = versions(20).map(edit);
    await vi.waitFor(() => expect(writes).toEqual(["Version 19\n"]));
    expect(reads.filter((children) => children.mock.calls.length)).toHaveLength(2);
    edit(versions(1)[0]!);
    await vi.waitFor(() => expect(writes).toEqual(["Version 19\n", "Version 0\n"]));
  });

  it("drops the edits before an external load, queued ones too", async () => {
    const { binding, change, edit, writes } = await bind("Start\n");
    versions(3).forEach(edit);
    binding.sync("From outside\n");
    await vi.waitFor(() => expect(change).toHaveBeenCalledTimes(2));
    expect(writes).toEqual([]);
  });

  it("writes nothing after it is destroyed", async () => {
    const { binding, edit, writes } = await bind("Start\n");
    versions(3).forEach(edit);
    binding.destroy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writes).toEqual([]);
  });
});

describe("writeDocument", () => {
  // Comark writes every second list of a run with another marker, so a list depends on its neighbors.
  it("writes what toMarkdown writes when neighbors of a written block change", async () => {
    const [bullets, more, ordered, tasks] = await Promise.all(
      ["- a\n- b\n", "- c\n\n  d\n", "1. x\n2. y\n", "- [x] done\n"].map(async (markdown) =>
        (await read(markdown)).child(0),
      ),
    );
    const comment = (await read("<!-- note -->\n")).child(0);
    const empty = schema.nodes.paragraph!.create();
    const orders = [
      [bullets],
      [bullets, more],
      [bullets, more, tasks],
      [more, tasks],
      [bullets, empty, more],
      [bullets, text("Between"), more],
      [comment, bullets, comment],
      [ordered, ordered, bullets],
      [text(" leading"), bullets, text("trailing ")],
      [empty],
      [],
      [bullets],
    ];
    for (const blocks of orders) {
      const doc = schema.nodes.doc!.create(null, Fragment.from(blocks as DocumentNode[]));
      const saved = await toMarkdown(doc.toJSON(), { frontmatter: { title: "T" } });
      expect(await writeDocument(doc, { title: "T" })).toBe(saved);
      expect(await writeDocument(doc, { title: "T" })).toBe(saved);
    }
  });
});

describe("reading lists", () => {
  it.each([
    ["- a\n- b\n", [undefined]],
    ["- a\n\n- b\n", [undefined]],
    ["- a\n\n  > b\n- c\n", [true]],
    ["- a\n  - b\n\n    c\n", [undefined, true]],
    ["- a\n\n  - b\n  - c\n", [true, undefined]],
    ["1. a\n\n   ```\n   b\n   ```\n", [true]],
    ["> - a\n>\n>   b\n\n- c\n", [true, undefined]],
  ])("tells which lists are loose: %j", async (markdown, loose) => {
    const found: unknown[] = [];
    (await read(markdown)).descendants((node) => {
      if (node.type.name.endsWith("List")) found.push(node.attrs.loose || undefined);
    });
    expect(found).toEqual(loose);
    expect(JSON.stringify(await fromMarkdown(markdown))).not.toContain("data-comark-editor");
    const saved = await toMarkdown((await fromMarkdown(markdown)).doc);
    expect((await parseMarkdown(saved)).nodes).toEqual((await parseMarkdown(markdown)).nodes);
  });
});

describe("frontmatter", () => {
  it.each([
    "a: \"x # y\"\nb: '# z'",
    "a: |\n  one # two\n  # three",
    'a: ["# b", "c # d"]\n"k # l": 1',
    "a: x#y",
  ])("keeps a # inside a value: %j", (yaml) => {
    expect(readFrontmatter(`---\n${yaml}\n---\n\nBody\n`).kind).toBe("kept");
  });

  it.each(["# only\na: 1", 'a: "x # y" # note', "a: 1\n  # indented\nb: 2", "a: 1\t# tab"])(
    "finds a comment: %j",
    (yaml) => {
      expect(readFrontmatter(`---\n${yaml}\n---\n\nBody\n`)).toMatchObject({
        kind: "lost",
        problem: expect.stringContaining("YAML comments"),
      });
    },
  );

  it("protects a YAML comment when a decoded value contains its marker", async () => {
    const markdown = '---\na: "\\uE0000\\uE000" # note\n---\n\nBody\n';
    expect(await checkMarkdown(markdown)).toMatchObject({
      editable: false,
      reason: expect.stringContaining("YAML comments"),
    });
  });

  it("compares nested lists and mappings when a save rewrites them", async () => {
    const markdown = "---\na: [1, {b: [2, null]}]\nc: {}\n---\n\nBody\n";
    expect(await checkMarkdown(markdown)).toMatchObject({ editable: true });
  });
});
