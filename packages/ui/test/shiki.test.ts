import { createHtmlRenderer } from "@comark/html";
import { createMarkdownParser, defineComarkPlugin } from "comark";
import { describe, expect, it } from "vite-plus/test";
import { createLazyHighlighter, type Loader } from "../src/highlighter.ts";
import html from "../src/html.ts";
import type { AnyPlugin } from "../src/index.ts";
import { plugins } from "../src/renderer-plugins.ts";
import shikiPlugin, { type ShikiHighlighter, type ShikiOptions } from "../src/shiki.ts";

const offline = { chips: { download: false }, icon: { fetch: false as const } };
const fence = (language: string, body: string) => `\`\`\`${language}\n${body}\n\`\`\``;

/** Counts the calls to each loader, so a test sees what loaded and how often. */
function counted<T extends object>(loaders: Record<string, Loader<T>>) {
  const calls: string[] = [];
  const wrapped = Object.fromEntries(
    Object.entries(loaders).map(([name, load]) => [
      name,
      () => {
        calls.push(name);
        return load();
      },
    ]),
  );
  return { calls, loaders: wrapped };
}

const themes = {
  light: () => import("shiki/themes/github-light.mjs"),
  dark: () => import("shiki/themes/github-dark.mjs"),
};

describe("createLazyHighlighter", () => {
  it("colors code in the preset, loading each grammar once, on first use", async () => {
    const grammars = counted({
      typescript: () => import("shiki/langs/typescript.mjs"),
      json: () => import("shiki/langs/json.mjs"),
    });
    const shiki = createLazyHighlighter({
      languages: grammars.loaders,
      aliases: { ts: "typescript", deno: "typescript" },
      themes,
    });
    const render = createHtmlRenderer(html({ ...offline, shiki }));

    const out = await render(
      [
        fence("deno", "const a = 1"),
        fence("ts", "const b = 2"),
        fence("TS", "const c = 3"),
        fence("TypeScript", "const d = 4"),
        fence("cobol", "MOVE A TO B"),
      ].join("\n\n"),
    );
    expect(out.match(/<pre[^>]*class="shiki"/g)).toHaveLength(4);
    expect(out).toMatch(/<span style="color:#[0-9A-F]{6};--shiki-dark:#[0-9A-F]{6}">const<\/span>/);
    expect(out).toContain("MOVE A TO B");
    expect(grammars.calls).toEqual(["typescript"]);

    await Promise.all([render(fence("ts", "let c")), render(fence("ts", "let d"))]);
    expect(grammars.calls).toEqual(["typescript"]);
  });

  it("loads the first grammar alongside the themes and shares it across aliases", async () => {
    const grammars = counted({ json: () => import("shiki/langs/json.mjs") });
    const theme = counted({ light: themes.light });
    const shiki = createLazyHighlighter({
      languages: grammars.loaders,
      aliases: { jsonc: "json" },
      themes: { light: theme.loaders.light! },
    });
    expect(await shiki.highlighter("unknown")).toBeUndefined();
    expect(grammars.calls).toEqual([]);
    expect(theme.calls).toEqual([]);

    const first = shiki.highlighter("json");
    const alias = shiki.highlighter("jsonc");
    expect(grammars.calls).toEqual(["json"]);
    expect(theme.calls).toEqual(["light"]);
    expect(await first).toBe(await alias);
  });

  it("highlights with an explicitly absent optional dark theme", async () => {
    const shiki = createLazyHighlighter({
      languages: { typescript: () => import("shiki/langs/typescript.mjs") },
      themes: { light: themes.light, dark: undefined },
    });
    const render = createHtmlRenderer(html({ ...offline, shiki }));
    expect(shiki.themes).toEqual({ light: "light" });
    expect(await render(fence("typescript", "const a = 1"))).toMatch(
      /<span style="color:#[0-9A-F]{6}">const<\/span>/,
    );
  });

  it("names the grammar a fence's info string or alias stands for", () => {
    const shiki = createLazyHighlighter({
      languages: { typescript: () => import("shiki/langs/typescript.mjs") },
      aliases: { ts: "typescript", py: "python" },
      themes: { light: themes.light },
    });
    expect(shiki.languages).toEqual(["typescript"]);
    expect(shiki.themes).toEqual({ light: "light" });
    expect(shiki.language("TS {2} [app.ts]")).toBe("typescript");
    expect(shiki.language("typescript")).toBe("typescript");
    // An alias to a grammar it doesn't have, and Object's own keys, name nothing.
    expect(shiki.language("py")).toBeUndefined();
    expect(shiki.language("constructor")).toBeUndefined();
    expect(shiki.language("")).toBeUndefined();
    expect(shiki.language(null)).toBeUndefined();
  });

  it("keeps a grammar keyed by a short name after it has loaded, and the host's aliases as passed", async () => {
    // Shiki's TypeScript grammar is named `typescript` and declares `ts` as one of its own aliases.
    const aliases = { mts: "ts" };
    const shiki = createLazyHighlighter({
      languages: { ts: () => import("shiki/langs/typescript.mjs") },
      aliases,
      themes,
    });
    const render = createHtmlRenderer(html({ ...offline, shiki }));

    expect(await render(fence("ts", "const a = 1"))).toContain('class="shiki"');
    expect(shiki.language("ts")).toBe("ts");
    expect(shiki.language("mts")).toBe("ts");
    expect(await render(fence("ts", "const b = 2"))).toContain('class="shiki"');
    expect(aliases).toEqual({ mts: "ts" });
  });

  it("leaves a block plain when its grammar fails to load, and loads it again next time", async () => {
    let fail = true;
    const shiki = createLazyHighlighter({
      languages: {
        json: () =>
          fail ? Promise.reject(new Error("chunk failed")) : import("shiki/langs/json.mjs"),
      },
      themes,
    });
    const render = createHtmlRenderer(html({ ...offline, shiki }));

    const plain = await render(fence("json", '{ "a": 1 }'));
    expect(plain).not.toContain('class="shiki"');
    fail = false;
    expect(await render(fence("json", '{ "a": 1 }'))).toContain('class="shiki"');
  });
});

describe("highlighting a fence that grows", () => {
  const grammars = {
    typescript: () => import("shiki/langs/typescript.mjs"),
    python: () => import("shiki/langs/python.mjs"),
    html: () => import("shiki/langs/html.mjs"),
    markdown: () => import("shiki/langs/markdown.mjs"),
    vue: () => import("shiki/langs/vue.mjs"),
    svelte: () => import("shiki/langs/svelte.mjs"),
    json: () => import("shiki/langs/json.mjs"),
  };
  const sources: Record<string, string> = {
    typescript: [
      "/* a block comment",
      "   over lines */",
      "const name = `template ${1 + 2}",
      "  over ${`nested ${name}`} lines`;",
      "export function f<T>(x: T): T {",
      "  // done",
      "  return x;",
      "}",
    ].join("\n"),
    python: [
      "def f(x):",
      '    """Docstring',
      "    over lines.",
      '    """',
      '    s = f"a{x}b"',
      "    return s",
    ].join("\n"),
    html: [
      "<!doctype html>",
      "<style>",
      "  p { color: red; }",
      "</style>",
      '<p class="a">Hi</p>',
      "<script>",
      "  const a = `x`;",
      "  /* c */",
      "</script>",
    ].join("\n"),
    markdown: [
      "# Title",
      "",
      "```ts",
      "const a = 1;",
      "```",
      "",
      "- item **bold**",
      "> quote",
    ].join("\n"),
    vue: [
      '<script setup lang="ts">',
      "const count = ref(0);",
      "</script>",
      "",
      "<template>",
      '  <button @click="count++">{{ count }}</button>',
      "</template>",
      "<style scoped>",
      "button { color: red; }",
      "</style>",
    ].join("\n"),
    svelte: [
      "<script>",
      "  let count = 0;",
      "</script>",
      "",
      "<button on:click={() => count++}>{count}</button>",
      "<style>",
      "  button { color: red; }",
      "</style>",
    ].join("\n"),
    json: `[${Array.from({ length: 100 }, (_, i) => `"v${i}"`).join(", ")}]\n{ "a": 1 }`,
  };
  // Markdown's parser turns these line endings into `\n` first, so only a tree from elsewhere has them.
  const crlf = "const a = 1;\r\n/* c\r\n d */\r\nconst b = `t\r\n${a}`;\r\n\r\nlet c;\rlet d;\r\n";

  const lazy = (dark: boolean) =>
    createLazyHighlighter({ languages: grammars, themes: dark ? themes : { light: themes.light } });
  /** Highlights every call from the start: it has no grammar state, and each call gets a new object to remember. */
  const whole = (shiki: ReturnType<typeof lazy>): ShikiOptions => ({
    themes: shiki.themes,
    highlighter: async (language) => {
      const core = await shiki.highlighter(language);
      return (
        core && {
          codeToTokens: (code, options) => ({ tokens: core.codeToTokens(code, options).tokens }),
        }
      );
    },
  });
  const counting = (shiki: ReturnType<typeof lazy>) => {
    const calls = { count: 0, characters: 0 };
    const wrapped = new WeakMap<object, ShikiHighlighter>();
    const options: ShikiOptions = {
      themes: shiki.themes,
      highlighter: async (language) => {
        const core = await shiki.highlighter(language);
        if (core && !wrapped.has(core)) {
          wrapped.set(core, {
            ...core,
            codeToTokens(code, options) {
              calls.count++;
              calls.characters += code.length;
              return core.codeToTokens(code, options);
            },
          });
        }
        return core && wrapped.get(core);
      },
    };
    return { calls, options };
  };

  for (const dark of [false, true]) {
    it(`gives each step of a streamed fence the tokens of a whole highlight, ${dark ? "dark and light" : "light"}`, async () => {
      const streamed = lazy(dark);
      const render = createHtmlRenderer(html({ ...offline, shiki: streamed }));
      const reference = createHtmlRenderer(html({ ...offline, shiki: whole(lazy(dark)) }));
      for (const [language, source] of Object.entries(sources)) {
        for (let end = 0; end <= source.length + 13; end += 13) {
          const markdown = fence(language, source.slice(0, end));
          expect(await render(markdown), `${language} ${end}`).toBe(await reference(markdown));
        }
      }
    }, 120_000);

    it(`keeps every line ending of a tree it is given, ${dark ? "dark and light" : "light"}`, async () => {
      const shiki = lazy(dark);
      const incremental = shikiPlugin(shiki);
      const reference = shikiPlugin(whole(lazy(dark)));
      const draw = async (plugin: typeof incremental, code: string) => {
        const tree = { nodes: [["pre", { language: "typescript" }, ["code", {}, code]]], meta: {} };
        // SAFETY: the plugin reads only the tree.
        await plugin.post!({ tree } as never);
        return JSON.stringify(tree.nodes);
      };
      for (let end = 0; end <= crlf.length; end++) {
        const code = crlf.slice(0, end);
        expect(await draw(incremental, code), JSON.stringify(code)).toBe(
          await draw(reference, code),
        );
      }
    }, 120_000);
  }

  it("tokenizes a streamed fence's new lines, not the whole fence again", async () => {
    const shiki = lazy(true);
    const { calls, options } = counting(shiki);
    const render = createHtmlRenderer(html({ ...offline, shiki: options }));
    const lines = Array.from(
      { length: 60 },
      (_, i) => `  const value${i} = compute(${i}, "text");`,
    );
    for (let n = 1; n <= lines.length; n++)
      await render(fence("typescript", lines.slice(0, n).join("\n")));
    const size = lines.join("\n").length;
    expect(calls.characters).toBeLessThan(size * 3);

    const before = calls.count;
    await render(fence("typescript", lines.join("\n")));
    expect(calls.count).toBe(before);
  }, 60_000);
});

describe("remembering highlighted fences", () => {
  const themes = { light: "light", dark: "dark" };
  /** A highlighter that colors nothing and counts, with no grammar state. */
  const stub = (loaded?: string[]) => {
    const calls: string[] = [];
    const shiki: ShikiHighlighter = {
      codeToTokens(code, options) {
        calls.push(code);
        // A frozen token fails the test if a plugin writes to what the highlighter returned.
        return {
          tokens: code
            .split("\n")
            .map((line) => [Object.freeze({ content: `${options.lang}:${line}` })]),
        };
      },
      ...(loaded && { getLoadedLanguages: () => loaded }),
    };
    return { calls, shiki, options: { themes, highlighter: () => shiki } satisfies ShikiOptions };
  };
  const parse = (options: ShikiOptions, ...later: AnyPlugin[]) =>
    createMarkdownParser({ plugins: [...plugins({ ...offline, shiki: options }), ...later] });

  it("highlights an unchanged fence once, however many times the document is parsed", async () => {
    const { calls, options } = stub();
    const run = parse(options);
    const markdown = [
      fence("ts", "const a = 1"),
      fence("ts", "const b = 2"),
      fence("python", "a = 1"),
    ].join("\n\n");
    const first = JSON.stringify((await run(markdown)).nodes);
    expect(calls).toHaveLength(3);
    expect(JSON.stringify((await run(markdown)).nodes)).toBe(first);
    expect(calls).toHaveLength(3);
    // The same text in another language or in other themes is another highlight.
    await parse({ ...options, themes: { light: "light" } })(markdown);
    expect(calls).toHaveLength(6);
  });

  it("keeps at most 256 fences and 500,000 characters", async () => {
    const { calls, options } = stub();
    const run = parse(options);
    const many = Array.from({ length: 300 }, (_, i) => fence("ts", `const a = ${i}`));
    for (const markdown of many) await run(markdown);
    expect(calls).toHaveLength(300);
    await run(many[299]!);
    expect(calls).toHaveLength(300);
    await run(many[0]!);
    expect(calls).toHaveLength(301);

    const big = fence(
      "ts",
      Array.from({ length: 5000 }, (_, i) => `const value${i} = ${i};`).join("\n"),
    );
    expect(big.length).toBeGreaterThan(100_000);
    await run(big);
    await run(big);
    expect(calls).toHaveLength(302);
    const huge = fence("ts", Array.from({ length: 60000 }, (_, i) => `let v${i};`).join("\n"));
    expect(huge.length).toBeGreaterThan(500_000);
    await run(huge);
    await run(huge);
    expect(calls).toHaveLength(304);
  }, 60_000);

  it("never lets a later plugin change what it remembers", async () => {
    const { options } = stub();
    let armed = true;
    const spoil = defineComarkPlugin(() => ({
      name: "spoil",
      post({ tree }) {
        if (!armed) return;
        const walk = (nodes: unknown[]) => {
          for (const node of nodes) {
            if (!Array.isArray(node)) continue;
            if (node[0] === "span") node[2] = "spoiled";
            if (typeof node[1] === "object") Object.assign(node[1], { style: "color:red" });
            walk(node.slice(2));
          }
        };
        walk(tree.nodes);
      },
    }));
    const run = parse(options, spoil(undefined));
    const markdown = fence("ts", "const a = 1\nconst b = 2");
    expect(JSON.stringify((await run(markdown)).nodes)).toContain("spoiled");
    armed = false;
    const again = JSON.stringify((await run(markdown)).nodes);
    expect(again).toContain("ts:const b = 2");
    expect(again).not.toContain("spoiled");
  });

  it("highlights again once a grammar has loaded, since a block can embed another language", async () => {
    const loaded = ["markdown"];
    const { calls, options } = stub(loaded);
    const run = parse(options);
    const markdown = fence("markdown", "# Title");
    await run(markdown);
    await run(markdown);
    expect(calls).toHaveLength(1);
    loaded.push("typescript");
    await run(markdown);
    expect(calls).toHaveLength(2);
  });

  /** A highlighter whose grammars load as they are asked for, as `createLazyHighlighter`'s do. */
  const loading = (fails: string[] = []) => {
    const loaded: string[] = [];
    const { calls, shiki } = stub(loaded);
    const asked: string[] = [];
    let waiting = 0;
    let most = 0;
    const options: ShikiOptions = {
      themes,
      async highlighter(language) {
        asked.push(language);
        most = Math.max(most, ++waiting);
        await new Promise((resolve) => setTimeout(resolve));
        waiting--;
        if (fails.includes(language)) throw new Error("no grammar");
        if (!loaded.includes(language)) loaded.push(language);
        return shiki;
      },
    };
    return { calls, asked, options, most: () => most };
  };

  it("loads a document's grammars together before it highlights, so the next parse finds every block", async () => {
    const { calls, asked, options, most } = loading();
    const run = parse(options);
    const languages = ["ts", "python", "rust", "go", "ts", "css"];
    const markdown = languages.map((name, i) => fence(name, `line ${i}`)).join("\n\n");
    const first = JSON.stringify((await run(markdown)).nodes);
    expect(asked).toEqual(["ts", "python", "rust", "go", "css"]);
    expect(most()).toBe(5);
    expect(calls).toHaveLength(6);
    expect(JSON.stringify((await run(markdown)).nodes)).toBe(first);
    expect(calls).toHaveLength(6);
  });

  it("colors the other blocks when one grammar fails, and never loads one past the limits", async () => {
    const failing = loading(["python"]);
    const mixed = [fence("python", "a"), fence("ts", "b")].join("\n\n");
    const out = JSON.stringify((await parse(failing.options)(mixed)).nodes);
    expect(out.match(/"shiki"/g)).toHaveLength(1);

    const limited = loading(["python"]);
    // The failed block uses no budget, so `ts` still fits and `go` doesn't.
    const run = parse({ ...limited.options, maxBlocks: 1 });
    await run([mixed, fence("go", "c")].join("\n\n"));
    expect(limited.asked).toEqual(["python", "ts"]);
    expect(limited.calls).toEqual(["b"]);
  });
});
