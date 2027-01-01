// @vitest-environment happy-dom
import { Editor, EditorContent } from "@tiptap/vue-3";
import type { LanguageRegistration } from "shiki";
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import dark from "shiki/themes/github-dark.mjs";
import light from "shiki/themes/github-light.mjs";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createApp, defineComponent, h, nextTick, ref, type VNode } from "vue";
import { CodeHighlight, codeHighlightKey, ComarkKit, toMarkdown } from "../src/editor.ts";
import { CodeLanguageSelect, type CodeLanguageSlot, useComarkEditor } from "../src/editor-vue.ts";

const source = "```ts\nconst a = 1\n```\n\n```cobol\nMOVE A TO B\n```\n";

const shiki = await createHighlighterCore({
  themes: [light, dark],
  langs: [],
  engine: createJavaScriptRegexEngine(),
});
const grammars: Record<string, () => Promise<{ default: LanguageRegistration[] }>> = {
  ts: () => import("shiki/langs/typescript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
};
const themes = { light: "github-light", dark: "github-dark" };

const text = (value: string) => ({ type: "text", text: value });

const unmounts: (() => void)[] = [];
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
});

type SelectProps = {
  languages: Record<string, string>;
  language?: (info: string) => string | undefined;
};

async function mount(select?: SelectProps, slots?: { select: (slot: CodeLanguageSlot) => VNode }) {
  const asked: string[] = [];
  const loads: Promise<unknown>[] = [];
  const loadLanguage = async (language: string) => {
    asked.push(language);
    const grammar = grammars[language];
    if (!grammar) return undefined;
    await shiki.loadLanguage(...(await grammar()).default);
    return shiki;
  };
  const highlighter = (language: string) => {
    const load = loadLanguage(language);
    loads.push(load);
    return load;
  };
  const markdown = ref(source);
  let binding!: ReturnType<typeof useComarkEditor>;
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(
    defineComponent(() => {
      binding = useComarkEditor(markdown, {
        extensions: [CodeHighlight.configure({ highlighter, themes })],
      });
      return () => {
        const editor = binding.editor.value;
        if (!editor) return null;
        return h("div", { style: "position:relative" }, [
          h(EditorContent, { editor }),
          select ? h(CodeLanguageSelect, { editor, ...select }, slots) : null,
        ]);
      };
    }),
  );
  app.mount(host);
  unmounts.push(() => {
    app.unmount();
    host.remove();
  });
  await vi.waitFor(() => expect(host.querySelector("pre")).not.toBeNull());
  await nextTick();
  return { markdown, editor: binding.editor.value!, host, asked, loads };
}

describe("CodeHighlight", () => {
  it("colors code blocks with the page's Shiki and leaves the document plain", async () => {
    const { editor, host, asked, loads } = await mount();
    // Cold grammar imports can outlast the DOM polling timeout on busy workers.
    await vi.waitFor(() => expect(asked).toContain("ts"));
    await Promise.all(loads);
    await vi.waitFor(() => expect(host.querySelector("pre.shiki")).not.toBeNull());
    const [ts, cobol] = host.querySelectorAll("pre");
    expect(ts!.textContent).toBe("const a = 1");
    expect(ts!.querySelector("span[style]")?.getAttribute("style")).toMatch(
      /^color: ?#[0-9A-F]{6}; ?--shiki-dark: ?#[0-9A-F]{6};?$/,
    );
    expect(cobol!.classList.contains("shiki")).toBe(false);
    expect(cobol!.querySelector("span[style]")).toBeNull();
    expect(document.querySelector("style[data-comark-editor-highlight]")?.textContent).toContain(
      "--shiki-dark",
    );
    expect(await toMarkdown(editor.getJSON())).toBe(source);

    // Typing recolors the block, and asks for no language twice, even one it doesn't have.
    editor.commands.insertContentAt(1, "let b = 2\n");
    await nextTick();
    expect(host.querySelector("pre.shiki")?.textContent).toBe("let b = 2\nconst a = 1");
    expect(host.querySelectorAll("pre.shiki span[style]").length).toBeGreaterThan(4);
    expect(asked).toEqual(["ts", "cobol"]);
  });

  it("highlights only the code blocks an edit changes", async () => {
    const { editor, host, markdown, loads } = await mount();
    await Promise.all(loads);
    markdown.value = "Intro\n\n```ts\nconst a = 1\n```\n\n```ts\nlet b = 2\n```\n\n- item\n";
    await vi.waitFor(() => expect(host.querySelectorAll("pre.shiki")).toHaveLength(2));
    const highlight = vi.spyOn(shiki, "codeToTokens");
    const highlighted = () => highlight.mock.calls.splice(0).map(([code]) => code);
    const styles = () =>
      [...host.querySelectorAll("pre")].map((pre) =>
        [...pre.querySelectorAll("span[style]")].map((span) => [
          span.textContent,
          span.getAttribute("style"),
        ]),
      );
    const [first, second] = styles();
    try {
      editor.commands.insertContentAt(1, "An ");
      editor.commands.insertContentAt(editor.state.doc.content.size - 3, "last ");
      expect(highlighted()).toEqual([]);
      expect(styles()).toEqual([first, second]);

      const pos = editor.state.doc.firstChild!.nodeSize;
      editor.commands.insertContentAt(pos + 1, "// note\n");
      expect(highlighted()).toEqual(["// note\nconst a = 1"]);
      expect(styles()[0]!.slice(1)).toEqual(first);
      expect(styles()[1]).toEqual(second);

      // The second block touches the first, and keeps its colors when the first goes.
      editor.commands.deleteRange({ from: pos, to: pos + editor.state.doc.child(1).nodeSize });
      expect(highlighted()).toEqual([]);
      expect(styles()).toEqual([second]);

      editor.chain().selectAll().wrapIn("blockquote").run();
      expect(host.querySelectorAll("blockquote pre.shiki")).toHaveLength(1);
      expect(styles()).toEqual([second]);
    } finally {
      highlight.mockRestore();
    }
  });

  it("highlights a loaded grammar's blocks, and those that embed it", async () => {
    const own = await createHighlighterCore({
      themes: [light, dark],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
    const highlight = vi.spyOn(own, "codeToTokens");
    const highlighted = () => highlight.mock.calls.splice(0).map(([, { lang }]) => lang);
    // Import before DOM polling starts, but register each grammar only when requested.
    const langs: Record<string, LanguageRegistration[]> = {
      json: (await grammars.json!()).default,
      md: (await import("shiki/langs/markdown.mjs")).default,
      python: (await import("shiki/langs/python.mjs")).default,
    };
    const editor = new Editor({
      extensions: [
        ComarkKit,
        CodeHighlight.configure({
          themes,
          highlighter: async (language) => {
            await own.loadLanguage(...langs[language]!);
            return own;
          },
        }),
      ],
      content: {
        type: "doc",
        content: [
          { type: "codeBlock", attrs: { language: "json" }, content: [text('{ "a": 1 }')] },
          {
            type: "codeBlock",
            attrs: { language: "md" },
            content: [text("~~~python\nx = 1\n~~~")],
          },
          { type: "paragraph" },
        ],
      },
    });
    unmounts.push(() => editor.destroy());
    const colored = (index: number) =>
      editor.view.dom.querySelectorAll("pre")[index]!.querySelectorAll("span[style]").length;
    await vi.waitFor(() => expect(Math.min(colored(0), colored(1))).toBeGreaterThan(0));
    expect(new Set(highlighted())).toEqual(new Set(["json", "md"]));
    const before = colored(1);

    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: "codeBlock",
      attrs: { language: "python" },
      content: [text("y = 2")],
    });
    await vi.waitFor(() => expect(colored(2)).toBeGreaterThan(1));
    expect(highlighted()).toEqual(["md", "python"]);
    expect(colored(1)).toBeGreaterThan(before);
  });

  it("colors the whole document again when a transaction asks with `true`", async () => {
    const { editor, host } = await mount();
    await vi.waitFor(() => expect(host.querySelector("pre.shiki")).not.toBeNull());
    const before = codeHighlightKey.getState(editor.state)!;
    editor.view.dispatch(editor.state.tr.setMeta(codeHighlightKey, true));
    const after = codeHighlightKey.getState(editor.state)!;
    expect(after).not.toBe(before);
    expect(after.find()).toEqual(before.find());
  });

  it("keeps the colors a full highlight would give through edits", async () => {
    const { editor, host, loads, markdown } = await mount();
    await Promise.all(loads);
    const code = (name: string) => `\`\`\`ts\nconst ${name} = 1\n\`\`\``;
    markdown.value = `Intro\n\n${code("a")}\n\n${code("b")}\n\nMiddle\n\n${code("c")}\n\nEnd\n`;
    const drawn = () =>
      codeHighlightKey
        .getState(editor.state)!
        .find()
        .map(({ from, to }) => `${from}-${to}`)
        .toSorted();
    // Loading a grammar again colors every block of its language, so it gives the whole answer.
    const whole = () => {
      const kept = drawn();
      editor.view.dispatch(editor.state.tr.setMeta(codeHighlightKey, new Set(["ts"])));
      return [kept, drawn()] as const;
    };
    const at = (index: number) => {
      let pos = 0;
      for (let child = 0; child < index; child++) pos += editor.state.doc.child(child).nodeSize;
      return pos;
    };
    const check = () => {
      const [kept, full] = whole();
      expect(full.length).toBeGreaterThan(3);
      expect(kept).toEqual(full);
    };
    await vi.waitFor(() => expect(host.querySelectorAll("pre.shiki")).toHaveLength(3));

    editor.chain().setNodeSelection(at(1)).wrapIn("blockquote").run();
    expect(editor.state.doc.child(1).type.name).toBe("blockquote");
    check();
    editor
      .chain()
      .setNodeSelection(at(1) + 1)
      .lift("blockquote")
      .run();
    expect(editor.state.doc.child(1).type.name).toBe("codeBlock");
    check();
    // Two edits far apart, with whole blocks between them.
    editor.view.dispatch(editor.state.tr.insertText("x", at(4) + 1).insertText("y", 1));
    check();
    editor.view.dispatch(editor.state.tr.setNodeAttribute(at(2), "language", null));
    check();
    editor.view.dispatch(editor.state.tr.setNodeAttribute(at(2), "language", "ts"));
    check();
    editor.view.dispatch(editor.state.tr.delete(at(1) + 3, at(2) + 3));
    check();
    editor.commands.undo();
    check();
  });
});

describe("CodeLanguageSelect", () => {
  const languages = { typescript: "TypeScript", json: "JSON" };
  const language = (info: string) =>
    ({ ts: "typescript", typescript: "typescript", json: "json" })[info.split(" ")[0]!];

  it("shows each block's language and writes the one picked", async () => {
    const { host, markdown } = await mount({ languages, language });
    const selects = [...host.querySelectorAll<HTMLSelectElement>(".cel-select")];
    expect(selects).toHaveLength(2);
    expect(selects.map((select) => select.getAttribute("aria-label"))).toEqual([
      "Code language",
      "Code language",
    ]);
    expect([...selects[0]!.options].map((option) => option.textContent)).toEqual([
      "Plain text",
      "JSON",
      "TypeScript",
    ]);
    expect(selects[0]!.value).toBe("typescript");
    // A language it doesn't offer shows as written.
    expect(selects[1]!.value).toBe("cobol");

    selects[1]!.value = "json";
    selects[1]!.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(markdown.value).toContain("```json\nMOVE A TO B\n```"));
    selects[0]!.value = "";
    selects[0]!.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(markdown.value).toContain("```\nconst a = 1\n```"));
  });

  it("refreshes silent loads and rejects choices in read-only mode", async () => {
    const { host, markdown, editor } = await mount({ languages, language });
    markdown.value = source.replace("```ts", "```json");
    await vi.waitFor(() => expect(editor.state.doc.firstChild?.attrs.language).toBe("json"));
    await nextTick();
    const select = host.querySelector<HTMLSelectElement>(".cel-select")!;
    expect(select.value).toBe("json");
    select.value = "typescript";
    select.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(markdown.value).toContain("```typescript"));
    const protectedSource = "---\n# Preserve this comment\ntitle: Example\n---\n\n" + source;
    markdown.value = protectedSource;
    await vi.waitFor(() => expect(editor.isEditable).toBe(false));
    await nextTick();
    const disabled = host.querySelector<HTMLSelectElement>(".cel-select")!;
    expect(disabled.disabled).toBe(true);
    disabled.value = "json";
    disabled.dispatchEvent(new Event("change"));
    await nextTick();
    expect(markdown.value).toBe(protectedSource);
  });

  it("maps retained choices through edits and invalidates deleted targets", async () => {
    const choices: CodeLanguageSlot[] = [];
    const { editor } = await mount(
      { languages },
      {
        select: (slot) => {
          choices.push(slot);
          return h("span", String(slot.editable));
        },
      },
    );
    const chooseFirst = choices[0]!.choose;
    editor.setEditable(false, false);
    await nextTick();
    expect(choices.at(-1)!.editable).toBe(false);
    chooseFirst("json");
    expect(editor.state.doc.firstChild?.attrs.language).toBe("ts");
    editor.setEditable(true, false);
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "paragraph" });
    const paragraphPos = editor.state.doc.content.size - 2;
    const inserted = editor.schema.nodes.codeBlock!.create(
      { language: "ts" },
      editor.schema.text("new"),
    );
    editor.view.dispatch(
      editor.state.tr.delete(paragraphPos, paragraphPos + 2).insert(0, inserted),
    );
    await nextTick();
    chooseFirst("json");
    expect(editor.state.doc.child(0).attrs.language).toBe("ts");
    expect(editor.state.doc.child(1).attrs.language).toBe("json");
    const pos = inserted.nodeSize;
    editor.view.dispatch(editor.state.tr.delete(pos, pos + editor.state.doc.child(1).nodeSize));
    await nextTick();
    const before = editor.getJSON();
    expect(() => chooseFirst("typescript")).not.toThrow();
    expect(editor.getJSON()).toEqual(before);
  });

  it("draws the `#select` slot in place of the native select", async () => {
    const { host, markdown } = await mount(
      { languages },
      {
        select: ({ language, written, choose }: CodeLanguageSlot) =>
          h("button", { class: "pick", onClick: () => choose("json") }, language ?? written),
      },
    );
    const buttons = [...host.querySelectorAll<HTMLButtonElement>(".cel-block > .pick")];
    expect(host.querySelector(".cel-select")).toBeNull();
    // With no `language`, a block's first word names it only when it's a key of `languages`.
    expect(buttons.map((button) => button.textContent)).toEqual(["ts", "cobol"]);
    buttons[0]!.click();
    await vi.waitFor(() => expect(markdown.value).toContain("```json\nconst a = 1\n```"));
  });

  it("measures and sorts nothing when only the cursor moves", async () => {
    const { editor, host } = await mount({ languages, language });
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    const compare = vi.spyOn(String.prototype, "localeCompare");
    try {
      editor.commands.setTextSelection(3);
      editor.commands.setTextSelection(5);
      await nextTick();
      expect(measure).not.toHaveBeenCalled();

      editor.commands.insertContentAt(0, { type: "codeBlock", attrs: { language: "json" } });
      await nextTick();
      expect(measure).toHaveBeenCalled();
      expect(compare).not.toHaveBeenCalled();
      const selects = [...host.querySelectorAll<HTMLSelectElement>(".cel-select")];
      expect(selects.map(({ value }) => value)).toEqual(["json", "typescript", "cobol"]);

      // An upload's placeholder moves blocks without an edit or a cursor move.
      measure.mockClear();
      editor.view.dispatch(editor.state.tr.setMeta("placeholder", true));
      expect(measure).toHaveBeenCalled();
    } finally {
      measure.mockRestore();
      compare.mockRestore();
    }
  });

  it("follows languages that change after it mounts", async () => {
    const offered = ref<Record<string, string>>({ json: "JSON" });
    const { host } = await mount({
      get languages() {
        return offered.value;
      },
    });
    const first = () => host.querySelector<HTMLSelectElement>(".cel-select")!;
    expect([...first().options].map(({ text: label }) => label)).toEqual([
      "Plain text",
      "ts",
      "JSON",
    ]);
    offered.value = { ts: "TypeScript", json: "JSON", c: "C" };
    await nextTick();
    expect([...first().options].map(({ text: label }) => label)).toEqual([
      "Plain text",
      "C",
      "JSON",
      "TypeScript",
    ]);
    expect(first().value).toBe("ts");
  });
});
