// @vitest-environment happy-dom
import { bindEditor } from "../src/editor/binding.ts";
import { defineComarkPlugin, type MarkdownExitPlugin } from "comark";
import { Editor as VueEditor } from "@tiptap/vue-3";
import { TextSelection } from "@tiptap/pm/state";
import { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { createEditorCodec, toMarkdown, type EditorCodecOptions } from "../src/editor.ts";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((editor) => editor.destroy()));

async function open(markdown = "", options: EditorCodecOptions = {}) {
  const codec = createEditorCodec(options);
  const editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: codec.extensions(),
    content: await codec.fromMarkdown(markdown),
  });
  editors.push(editor);
  return editor;
}

function paste(editor: Editor, text: string, others: Record<string, string> = {}) {
  const data: Record<string, string> = { "text/plain": text, ...others };
  const clipboardData = { files: [], getData: (type: string) => data[type] ?? "" };
  const event = new Event("paste", { bubbles: true, cancelable: true });
  editor.view.dom.dispatchEvent(Object.assign(event, { clipboardData }));
}
const saved = (editor: Editor) => toMarkdown(editor.getJSON());

const body = `# Secretary

Start with **today**.

## 1. The plan

- Recent threads
- \`notes/\` for people

| day | place |
| --- | ----- |
| Mon | Lugo  |
`;
const file = `---\nname: secretary\ndescription: Use for day plans.\n---\n\n${body}`;

it("turns pasted Markdown into the blocks it stands for", async () => {
  const editor = await open();
  paste(editor, body);
  await vi.waitFor(async () => expect(await saved(editor)).toBe(body));
});

it("hands the host the frontmatter of a file pasted as the whole document", async () => {
  const onFrontmatter = vi.fn();
  const editor = await open("Old text.\n", { onFrontmatter });
  editor.commands.selectAll();
  paste(editor, file.replaceAll("\n", "\r\n"));
  await vi.waitFor(async () => expect(await saved(editor)).toBe(body));
  expect(onFrontmatter).toHaveBeenCalledExactlyOnceWith(
    "---\nname: secretary\ndescription: Use for day plans.\n---\n",
    { name: "secretary", description: "Use for day plans." },
  );
});

it("replaces the old heading when a pasted file begins with a paragraph", async () => {
  const editor = await open("# Old", { onFrontmatter: vi.fn() });
  editor.commands.setTextSelection({ from: 1, to: 4 });
  paste(editor, "---\nname: new\n---\n\nPlain text.");
  await vi.waitFor(async () => expect(await saved(editor)).toBe("Plain text.\n"));
});

it("keeps a cursor moved to another paragraph during paste", async () => {
  const editor = await open("Start\n\nEnd\n");
  editor.commands.setTextSelection(6);
  paste(editor, "- Item");
  editor.commands.setTextSelection(9);
  await vi.waitFor(() => expect(editor.getText()).toContain("Item"));
  expect(editor.state.selection.$from.parent.textContent).toBe("End");
  expect(editor.state.selection.$from.parentOffset).toBe(1);
});

it("keeps frontmatter pasted beside other text as a YAML block", async () => {
  const onFrontmatter = vi.fn();
  const editor = await open("Before.\n", { onFrontmatter });
  editor.commands.setTextSelection(8);
  paste(editor, "---\nname: secretary\n---\n\nText.\n");
  await vi.waitFor(async () =>
    expect(await saved(editor)).toBe("Before.\n\n```yaml\nname: secretary\n```\n\nText.\n"),
  );
  expect(onFrontmatter).not.toHaveBeenCalled();
});

it.each([
  "Hello",
  "Example:\n\n```yaml\ntitle: Plan\n```",
  "# Plan",
  "```yaml\ntitle: Plan\n```",
  "# Plan\n\nTime: noon",
  "# Plan\n\n- Time: noon\n- Place: Lugo",
  "1. Time: noon\n2. Place",
  "1. Time: noon\n2. Place: Lugo",
])("reads %s between rules as Markdown", async (line) => {
  const source = `---\n\n${line}\n\n---\n`;
  const editor = await open("", { onFrontmatter: () => expect.unreachable() });
  paste(editor, source);
  const written = source.replace("---", "***");
  await vi.waitFor(async () => expect(await saved(editor)).toBe(written));
  expect((await open(written)).getJSON()).toEqual(editor.getJSON());
});

it("joins a link pasted inside a line, and a list pasted after one", async () => {
  const editor = await open("See  now.\n");
  editor.commands.setTextSelection(5);
  paste(editor, "[the plan](https://example.com)");
  await vi.waitFor(async () =>
    expect(await saved(editor)).toBe("See [the plan](https://example.com) now.\n"),
  );
  editor.commands.focus("end");
  paste(editor, "- One\n- Two");
  await vi.waitFor(async () =>
    expect(await saved(editor)).toBe("See [the plan](https://example.com) now.\n\n- One\n- Two\n"),
  );
});

it("adds a list pasted into an empty list item to that list", async () => {
  const editor = await open("- One\n");
  editor.commands.focus("end");
  editor.commands.splitListItem("listItem");
  paste(editor, "- Two\n- Three");
  await vi.waitFor(async () => expect(await saved(editor)).toBe("- One\n- Two\n- Three\n"));
});

it("puts the paste where it was made when text is typed before it is read", async () => {
  const editor = await open("Start\n\nEnd\n");
  editor.commands.setTextSelection(6);
  paste(editor, "- Item");
  editor.view.dispatch(editor.state.tr.insertText("Very ", 1));
  await vi.waitFor(async () => expect(await saved(editor)).toBe("Very Start\n\n- Item\n\nEnd\n"));
});

it("reads the Markdown a code editor copies with its colors, and leaves other code and formatted HTML alone", async () => {
  const colors = (text: string) => `<div style="font-family: monospace"><span>${text}</span></div>`;
  const vscode = (mode: string) => JSON.stringify({ version: 1, mode });
  const source = await open();
  paste(source, "## Plan", {
    "text/html": colors("## Plan"),
    "vscode-editor-data": vscode("markdown"),
  });
  await vi.waitFor(async () => expect(await saved(source)).toBe("## Plan\n"));
  const notes = await open();
  paste(notes, "- One\n- Two", { "text/html": '<p class="p1">- One</p><p class="p1">- Two</p>' });
  await vi.waitFor(async () => expect(await saved(notes)).toBe("- One\n- Two\n"));
  const python = await open();
  paste(python, "# Setup", {
    "text/html": colors("# Setup"),
    "vscode-editor-data": vscode("python"),
  });
  expect(await saved(python)).toContain("```python\n# Setup\n```\n");
  const page = await open();
  paste(page, "- not this", { "text/html": "<p>A <b>page</b></p>" });
  expect(await saved(page)).toBe("A **page**\n");
});

it("keeps the source in a code block and when pasted without formatting", async () => {
  const code = await open("```\nx\n```\n");
  code.commands.setTextSelection(2);
  paste(code, "## Plan");
  expect(code.getText()).toBe("x## Plan");
  const plain = await open();
  plain.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key: "V", shiftKey: true, bubbles: true }),
  );
  paste(plain, "## Plan", { "vscode-editor-data": '{"mode":"markdown"}' });
  expect(plain.state.doc.firstChild?.type.name).toBe("paragraph");
  plain.commands.selectAll();
  paste(plain, "**bold**");
  expect(plain.getText()).toBe("**bold**");
  plain.view.dom.dispatchEvent(new Event("blur"));
  plain.commands.selectAll();
  paste(plain, "## Plan");
  await vi.waitFor(() => expect(plain.state.doc.firstChild?.type.name).toBe("heading"));
});

it("keeps the original source when conversion would lose a comment", async () => {
  const editor = await open();
  paste(editor, "# Plan\n\nText <!-- hidden --> **more**");
  await vi.waitFor(() => expect(editor.getText()).toContain("Text <!-- hidden --> **more**"));
});

it("preserves line breaks in literal source after saving and reopening", async () => {
  const editor = await open();
  const source = "# Plan\nText <!-- hidden -->\n\n\nNext";
  paste(editor, source);
  await vi.waitFor(() => expect(editor.getText()).toContain("Next"));
  const reopened = await open(await saved(editor));
  expect(reopened.getText()).toBe(source);
});

it("keeps literal source when rewriting changes how the page reads it", async () => {
  const rule: MarkdownExitPlugin = (md) =>
    md.core.ruler.before("inline", "subscript", (state) => {
      for (const token of state.tokens)
        if (token.type === "inline") token.content = token.content.replace(/~(\w+)~/g, "$1");
    });
  const subscript = defineComarkPlugin(() => ({ name: "subscript", markdownItPlugins: [rule] }));
  const editor = await open("", { plugins: [subscript()] });
  paste(editor, "# Plan\n\nH~2~O");
  await vi.waitFor(() => expect(editor.getText()).toContain("# Plan"));
});

it("recognizes YAML keys accepted by the document parser", async () => {
  const onFrontmatter = vi.fn();
  const editor = await open("", { onFrontmatter });
  const head = '---\n"display name": Plan\nsección.id: 4\n---\n';
  paste(editor, head + "\nBody");
  await vi.waitFor(() =>
    expect(onFrontmatter).toHaveBeenCalledWith(head, {
      "display name": "Plan",
      "sección.id": 4,
    }),
  );
});

it("drops a pending paste when the binding reloads the document", async () => {
  const editor = await open();
  paste(editor, "# Plan");
  editor.chain().setContent("<p>Replacement</p>").setMeta("comarkReload", true).run();
  paste(editor, "# New");
  await vi.waitFor(() => expect(editor.getText()).toContain("New"));
  expect(editor.getText()).not.toContain("Plan");
});

it.each([
  "Name | Place\n----- | -----\nAda | Lugo",
  "| Name | Place |\n| ----- | ----- |\n| Ada | Lugo |",
])("recognizes a standalone table: %s", async (source) => {
  const editor = await open();
  paste(editor, source);
  await vi.waitFor(() => expect(editor.state.doc.firstChild?.type.name).toBe("table"));
});

function delayedParser() {
  const gate = Promise.withResolvers<void>();
  const delay = defineComarkPlugin(() => ({
    name: "delay",
    async post({ tree }) {
      if (JSON.stringify(tree.nodes).includes("Replacement")) await gate.promise;
    },
  }));
  return { gate, plugins: [delay()] };
}

it("keeps an inline paste inline when the preceding text is deleted", async () => {
  const { gate, plugins } = delayedParser();
  const onFrontmatter = vi.fn();
  const editor = await open("Old", { plugins, onFrontmatter });
  editor.commands.setTextSelection(4);
  paste(editor, "---\ntitle: First\n---\n# Replacement");
  editor.view.dispatch(editor.state.tr.delete(1, 4));
  gate.resolve();
  await vi.waitFor(async () =>
    expect(await saved(editor)).toBe("```yaml\ntitle: First\n```\n\n# Replacement\n"),
  );
  expect(onFrontmatter).not.toHaveBeenCalled();
});

it("cancels a delayed replacement when a newer paste updates the host fields", async () => {
  const { gate, plugins } = delayedParser();
  const onFrontmatter = vi.fn();
  const editor = await open("Old", { plugins, onFrontmatter });
  editor.commands.selectAll();
  paste(editor, "---\ntitle: First\n---\n# Replacement");
  paste(editor, "---\ntitle: Second\n---\nOld");
  await vi.waitFor(() =>
    expect(onFrontmatter).toHaveBeenCalledWith(expect.any(String), { title: "Second" }),
  );
  gate.resolve();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(onFrontmatter).toHaveBeenCalledTimes(1);
  expect(editor.getText()).toBe("Old");
});

it("keeps the newer whole-document paste when the first finishes first", async () => {
  const { gate, plugins } = delayedParser();
  const onFrontmatter = vi.fn();
  const editor = await open("Old", { plugins, onFrontmatter });
  editor.commands.selectAll();
  paste(editor, "---\ntitle: First\n---\n# Earlier");
  paste(editor, "---\ntitle: Second\n---\n# Replacement");
  await new Promise((resolve) => setTimeout(resolve, 50));
  gate.resolve();
  await vi.waitFor(() => expect(editor.getText()).toBe("Replacement"));
  expect(onFrontmatter).toHaveBeenCalledExactlyOnceWith(expect.any(String), { title: "Second" });
});

it.each([true, false])(
  "drops a cursor paste when select-all paste follows (cursor delayed %s)",
  async (delayed) => {
    const { gate, plugins } = delayedParser();
    const editor = await open("Old", { plugins });
    editor.commands.setTextSelection(2);
    paste(editor, delayed ? "# Replacement" : "# Earlier");
    editor.commands.selectAll();
    paste(editor, delayed ? "# New" : "# Replacement");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor.getText()).toBe(delayed ? "New" : "Old");
    gate.resolve();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor.getText()).toBe(delayed ? "New" : "Replacement");
  },
);

it("keeps paste undo and redo within the loaded document", async () => {
  const { binding, editor } = await delayedReplacement(VueEditor);
  editor.commands.selectAll();
  paste(editor, "---\ntitle: First\n---\n# First");
  await vi.waitFor(() => expect(binding.frontmatter.title).toBe("First"));
  expect(editor.commands.undo()).toBe(true);
  expect(binding.frontmatter).toEqual({});
  expect(editor.commands.redo()).toBe(true);
  expect(binding.frontmatter.title).toBe("First");
  binding.sync("---\ntitle: Second\n---\nSecond");
  await vi.waitFor(() => expect(editor.getText()).toBe("Second"));
  expect(editor.commands.undo()).toBe(false);
  expect(binding.frontmatter.title).toBe("Second");
});

it.each([true, false])(
  "drops a pending cursor paste after select-all plain text (Shift %s)",
  async (shift) => {
    const { gate, plugins } = delayedParser();
    const editor = await open("Old", { plugins });
    editor.commands.setTextSelection(2);
    paste(editor, "# Replacement");
    editor.commands.selectAll();
    if (shift)
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "V", shiftKey: true, bubbles: true }),
      );
    paste(editor, "New");
    expect(editor.getText()).toBe("New");
    gate.resolve();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor.getText()).toBe("New");
  },
);

async function delayedReplacement(EditorClass: typeof Editor = Editor) {
  const write = vi.fn();
  const { gate, plugins } = delayedParser();
  const binding = bindEditor({
    plugins,
    components: false,
    view: () => () => ({ dom: document.createElement("div") }),
    create: (options) => new EditorClass(options),
    change: vi.fn(),
    write,
  });
  binding.sync("Old");
  await vi.waitFor(() => expect(binding.editor).toBeDefined());
  const editor = binding.editor!;
  editors.push(editor);
  return { binding, editor, gate, write };
}

it("cancels a paste when a newer paste changes only the frontmatter", async () => {
  const { editor, gate } = await delayedReplacement();
  editor.commands.selectAll();
  paste(editor, "---\ntitle: First\n---\n# Replacement");
  paste(editor, "---\ntitle: Second\n---\nOld");
  await vi.waitFor(() => expect(editor.state.doc.attrs.frontmatter).toEqual({ title: "Second" }));
  gate.resolve();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(editor.state.doc.attrs.frontmatter).toEqual({ title: "Second" });
  expect(editor.getText()).toBe("Old");
});

it("cancels a paste as soon as an external load starts", async () => {
  const { binding, editor, gate, write } = await delayedReplacement();
  paste(editor, "# Plan");
  binding.sync("Replacement");
  paste(editor, "# Late");
  await new Promise((resolve) => setTimeout(resolve, 50));
  gate.resolve();
  await vi.waitFor(() => expect(editor.getText()).toBe("Replacement"));
  expect(write).not.toHaveBeenCalled();
});

it.each([":badge[New]", ':comment{reply="ttl" by="Ana" note="Keeping it."}'])(
  "reads a standalone component %s like a document",
  async (source) => {
    const expected = await open(source);
    const editor = await open();
    paste(editor, source);
    await vi.waitFor(() => expect(editor.getJSON()).toEqual(expected.getJSON()));
  },
);

it("takes the fields even when the pasted body must stay literal", async () => {
  const onFrontmatter = vi.fn();
  const editor = await open("Old", { onFrontmatter });
  editor.commands.selectAll();
  const head = "---\nname: new\n---\n";
  const source = "Text <!-- hidden --> more";
  paste(editor, head + source);
  await vi.waitFor(() => expect(editor.getText()).toBe(source));
  expect(onFrontmatter).toHaveBeenCalledExactlyOnceWith(head, { name: "new" });
});

it("keeps the surrounding card when replacing all its text", async () => {
  const editor = await open('::card{title="Keep"}\nBody\n::');
  editor.commands.setTextSelection({ from: 2, to: 6 });
  expect(editor.state.doc.textBetween(2, 6)).toBe("Body");
  paste(editor, "[New](https://example.com)");
  await vi.waitFor(() => expect(editor.getText()).toContain("New"));
  expect(await saved(editor)).toContain('::card{title="Keep"}');
});

it.each(["**today**", "Plain text"])(
  "reads VS Code Markdown without block markers: %s",
  async (text) => {
    const editor = await open();
    paste(editor, text, { "vscode-editor-data": JSON.stringify({ mode: "markdown" }) });
    await vi.waitFor(async () => expect(await saved(editor)).toBe(text + "\n"));
  },
);

it.each(["all", "text", "interior"])("cancels a delayed paste after an edit (%s)", async (kind) => {
  const gate = Promise.withResolvers<void>();
  const delay = defineComarkPlugin(() => ({
    name: "delay",
    async post({ tree }) {
      if (JSON.stringify(tree.nodes).includes("Plan")) await gate.promise;
    },
  }));
  const editor = await open("Old", { plugins: [delay()] });
  if (kind === "all") editor.commands.selectAll();
  else editor.commands.setTextSelection({ from: 1, to: 4 });
  paste(editor, "# Plan");
  editor.view.dispatch(editor.state.tr.insertText("New", kind === "interior" ? 2 : undefined));
  gate.resolve();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(editor.getText()).toBe(kind === "interior" ? "ONewld" : "New");
});

it.each([1, 2, 4])("drops a delayed paste at %i when typing replaces all text", async (pos) => {
  const { gate, plugins } = delayedParser();
  const editor = await open("Old", { plugins });
  editor.commands.setTextSelection(pos);
  paste(editor, "# Replacement");
  editor.commands.setTextSelection({ from: 1, to: 4 });
  editor.view.dispatch(editor.state.tr.insertText("New"));
  gate.resolve();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(editor.getText()).toBe("New");
});

it("keeps literal Markdown when headings and code blocks are disabled", async () => {
  const editor = await open("", { kit: { starterKit: { heading: false, codeBlock: false } } });
  paste(editor, "---\ntitle: Plan\n---\n# Title\nNext");
  await vi.waitFor(() => expect(editor.getText()).toBe("---\ntitle: Plan\n---\n\n# Title\nNext"));
});

it.each([false, true])(
  "keeps the newer paste over the same word (backwards %s)",
  async (backwards) => {
    const { gate, plugins } = delayedParser();
    const editor = await open("See Old now", { plugins });
    editor.commands.setTextSelection({ from: 5, to: 8 });
    paste(editor, "[Earlier](https://example.com)");
    if (backwards)
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 8, 5)),
      );
    paste(editor, "[Replacement](https://example.com)");
    await new Promise((resolve) => setTimeout(resolve, 50));
    gate.resolve();
    await vi.waitFor(() => expect(editor.getText()).toBe("See Replacement now"));
  },
);

it("replaces selected text with a literal URL on Shift-paste", async () => {
  const editor = await open("Old");
  editor.commands.selectAll();
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key: "V", shiftKey: true, bubbles: true }),
  );
  paste(editor, "https://example.com");
  expect(editor.getText()).toBe("https://example.com");
  expect(editor.state.doc.firstChild?.firstChild?.marks).toEqual([]);
  expect(await saved(editor)).toBe("https://example.com\n");
});

it("leaves ordinary URL pastes literal when the page disables linkification", async () => {
  const editor = await open("", { registerDefaultPlugins: false });
  paste(editor, "See https://example.com");
  expect(await saved(editor)).toBe("See https://example.com\n");
});

it("preserves bare URLs through redo when the page disables linkification", async () => {
  const editor = await open("", {
    registerDefaultPlugins: false,
    kit: { starterKit: { undoRedo: {} } },
  });
  const source = "See https://example.com\n\n## Plan\n";
  paste(editor, source);
  await vi.waitFor(() => expect(editor.getText()).toContain("Plan"));
  expect(await saved(editor)).toBe(source);
  editor.commands.undo();
  expect(editor.getText()).toBe("");
  editor.commands.redo();
  expect(await saved(editor)).toBe(source);
});
