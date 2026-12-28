import { resolve } from "node:path";
import type { ComarkPlugin, ElementNode, HeadingIdsOption, MarkdownDocument, Node } from "comark";
import { createMarkdownParser } from "comark";
import { parseFrontmatter } from "comark/plugins/frontmatter";
import { isHtmlVoidElement } from "comark/utils";
import { htmlTags } from "../../../shared/html-tags.ts";
import {
  checkLinks,
  checkPending,
  type Context,
  type Files,
  type Finding,
  type Link,
  type LinkOptions,
  type Pending,
} from "./links.ts";
import { catalog, type RuleInfo } from "./rules/index.ts";
import { find, findAll, linesAfter, read, type Source } from "./source.ts";
import { closest, decode, listIds } from "./words.ts";
import { errorText, rawText } from "../../../shared/text.ts";
import { isElement } from "../../../shared/nodes.ts";

export { defineConfig, resolveConfig, type Config } from "./config.ts";
export type { LinkOptions, Pattern, Routes } from "./links.ts";
export type { UrlOptions } from "./urls.ts";

/** Every rule: the core ones, then one per kind of issue each comark-ui package reports. */
export type Rule = keyof typeof catalog;

/** Every rule, with what it checks. */
// SAFETY: built from every entry of the catalog, whose keys are exactly the rules.
export const rules = Object.fromEntries(
  Object.entries(catalog).map(([rule, { title }]) => [rule, title]),
) as Record<Rule, string>;

export type Diagnostic = {
  rule: Rule;
  /** The rule's severity, as its Doctor page gives it: `error` when the document doesn't render as written. */
  severity: "error" | "warn";
  /** 1-based, counting the frontmatter. */
  line: number;
  /** 1-based, when the spot is known. Components inside a paragraph are found by searching its lines. */
  column?: number;
  /** What is wrong, naming the block. */
  message: string;
  /** How to fix it. */
  fix: string;
  /** The original exception when parsing or a rule failed. */
  cause?: unknown;
};

export type LintOptions = {
  /**
   * The parse plugins the document is rendered with. Each of their `meta.issues` is reported under the rule the plugin
   * names for it in `meta.issueRules`, or as `comark/plugin-issue` when it names none.
   */
  // oxlint-disable-next-line no-explicit-any -- each plugin types its own meta, as in Comark's ParserOptions.
  plugins?: readonly ComarkPlugin<any, any>[];
  /**
   * The components map you pass to the renderer, or a list of component names. HTML elements are
   * always known. Without it, `comark/unknown-component` is off, since any name could be valid.
   */
  components?: Record<string, unknown> | readonly string[];
  /**
   * The document's path, absolute or from `root`. Relative links resolve from it; without it, links to files
   * aren't checked.
   */
  file?: string;
  /** Where root-relative links and the URL cache resolve from. Default the working directory. */
  root?: string;
  /** Reads a file by absolute path, or returns undefined when it can't. Default node:fs. */
  read?(path: string): string | undefined | Promise<string | undefined>;
  /** Whether a file or folder exists, by absolute path. Default node:fs. */
  exists?(path: string): boolean | Promise<boolean>;
  /** The names in a folder, for "did you mean" on a missing file. Default node:fs. */
  list?(path: string): readonly string[] | undefined | Promise<readonly string[] | undefined>;
  /** The `headingIds` you render with, so anchors are checked against the ids readers get. Default Comark's. */
  headingIds?: HeadingIdsOption;
  /** How links to files and other sites are checked. */
  links?: LinkOptions;
};

/** One file's result from `lintFiles()`. */
export type LintedFile = {
  /** The path as given. */
  file: string;
  /** Its text, or undefined when it couldn't be read. */
  text?: string;
  diagnostics: Diagnostic[];
};

type Token = {
  type: string;
  tag: string;
  map: [number, number] | null;
  content: string;
  children: Token[] | null;
  attrs: [string, string][] | null;
};

type Block = { name: string; line: number; column: number };

/** Checks a Comark document and returns every problem, sorted by position. It never throws. */
export async function lint(markdown: string, options: LintOptions = {}): Promise<Diagnostic[]> {
  const [result] = await lintAll([{ path: options.file, text: markdown }], options);
  return result!.diagnostics;
}

/**
 * Checks many documents in one run: each is read and parsed once, links between them share one heading index, and
 * each external URL is requested once. A file that can't be read comes back with no `text`. It never throws.
 */
export async function lintFiles(
  paths: readonly string[],
  options: Omit<LintOptions, "file"> = {},
): Promise<LintedFile[]> {
  const results = await lintAll(
    paths.map((path) => ({ path })),
    options,
  );
  return results.map(({ path, text, diagnostics }) => ({ file: path!, text, diagnostics }));
}

type Parsed = {
  document: MarkdownDocument;
  tokens: Token[];
  offset: number;
  elements?: ElementNode[];
};

type LintParser = (markdown: string) => Promise<{ document: MarkdownDocument; tokens: Token[] }>;

function createLintParser({ plugins = [], headingIds }: LintOptions): LintParser {
  const tokensByDoc = new WeakMap<MarkdownDocument, Token[]>();
  const probe: ComarkPlugin = {
    name: "lint-comark",
    post(state) {
      if (!state.tree) return;
      // SAFETY: Comark parses with markdown-exit, whose tokens have this shape; it types them as unknown.
      tokensByDoc.set(state.tree, state.tokens as Token[]);
    },
  };
  const parser = createMarkdownParser({
    plugins: [{ name: "security" }, ...plugins, probe],
    headingIds,
  });
  return async (markdown) => {
    const document = await parser(markdown);
    return { document, tokens: tokensByDoc.get(document) ?? [] };
  };
}

type Document = { file?: string; source: Source; found: Finding[]; parsed?: Parsed };

const finished = (found: Finding[]): Diagnostic[] =>
  found
    .sort((a, b) => a.line - b.line || (a.column ?? 0) - (b.column ?? 0))
    .map((finding) => ({ ...finding, severity: severityOf(finding.rule) }));

const info: Record<Rule, RuleInfo> = catalog;
const severityOf = (rule: Rule) => info[rule].severity ?? "warn";

async function lintAll(
  inputs: readonly { path?: string; text?: string }[],
  options: LintOptions,
): Promise<{ path?: string; text?: string; diagnostics: Diagnostic[] }[]> {
  const parseDoc = createLintParser(options);
  const context = createContext(options, parseDoc);
  // Every document is parsed before any link is checked, so a link to another one finds its ids in the index.
  const documents = await Promise.all(
    inputs.map(async ({ path, text }) => {
      const file = path === undefined ? undefined : resolve(context.root, path);
      const markdown = text ?? (file === undefined ? undefined : await context.files.read(file));
      if (markdown === undefined) return undefined;
      const document = await prepare(markdown, parseDoc);
      if (file !== undefined && document.parsed)
        context.index.set(file, Promise.resolve(idsOf(document.parsed)));
      return { ...document, file, markdown };
    }),
  );
  const pending: Pending[] = [];
  for (const document of documents) {
    if (!document) continue;
    checkDocument(document, options);
    if (!document.parsed) continue;
    try {
      await checkLinks(
        linksOf(
          document.parsed.elements ?? collectElements(document.parsed.document.nodes),
          document.source,
        ),
        document.file,
        context,
        document.found,
        pending,
      );
    } catch (error) {
      document.found.push(crashed("comark/broken-link", error));
    }
  }
  const { urls } = context.links;
  if (urls)
    try {
      await checkPending(pending, urls, context.root);
    } catch (error) {
      documents.find(Boolean)?.found.push(crashed("comark/dead-url", error));
    }
  return inputs.map(({ path }, index) => {
    const document = documents[index];
    return {
      path,
      text: document?.markdown,
      diagnostics: document ? finished(document.found) : [],
    };
  });
}

type KeptIds = { markdown: string; headingIds: HeadingIdsOption | undefined; ids: Set<string> };

// An editor lints one file per call, and each call would parse every file it links to for its headings again. The
// ids of a linked file are kept across calls, by plugins, for as long as its text is the same, and the oldest of
// KEPT go first.
const KEPT = 500;
type Plugins = NonNullable<LintOptions["plugins"]>;
const keptByPlugins = new WeakMap<Plugins, Map<string, KeptIds>>();
const keptFor = (plugins: Plugins) => {
  let kept = keptByPlugins.get(plugins);
  if (!kept) keptByPlugins.set(plugins, (kept = new Map()));
  return kept;
};

function createContext(
  options: LintOptions,
  parseDoc: LintParser,
): Context & {
  index: Map<string, Promise<Set<string> | undefined>>;
} {
  const root = resolve(options.root ?? process.cwd());
  const disk = import("node:fs/promises");
  const remember = <T>(get: (path: string) => Promise<T>) => {
    const seen = new Map<string, Promise<T>>();
    return (path: string) => {
      let value = seen.get(path);
      if (!value) seen.set(path, (value = get(path)));
      return value;
    };
  };
  const files: Files = {
    read: remember(async (path) =>
      options.read
        ? await options.read(path)
        : (await disk).readFile(path, "utf8").catch(() => undefined),
    ),
    exists: remember(async (path) =>
      options.exists
        ? await options.exists(path)
        : (await disk).access(path).then(
            () => true,
            () => false,
          ),
    ),
    list: remember(async (path) =>
      options.list ? await options.list(path) : (await disk).readdir(path).catch(() => undefined),
    ),
  };
  const index = new Map<string, Promise<Set<string> | undefined>>();
  return {
    root,
    files,
    links: options.links ?? {},
    index,
    ids(path) {
      let ids = index.get(path);
      if (!ids) {
        ids = files.read(path).then(async (markdown) => {
          if (markdown === undefined) return undefined;
          const kept = options.plugins && keptFor(options.plugins);
          const { headingIds } = options;
          const hit = kept?.get(path);
          if (hit?.markdown === markdown && hit.headingIds === headingIds) return hit.ids;
          const { parsed } = await prepare(markdown, parseDoc);
          const found = parsed && idsOf(parsed);
          // An `:include` pastes other files, whose changes this text doesn't show.
          const { includes } = parsed?.document.meta ?? {};
          if (kept && found && !(Array.isArray(includes) && includes.length)) {
            kept.set(path, { markdown, headingIds, ids: found });
            if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
          }
          return found;
        });
        index.set(path, ids);
      }
      return ids;
    },
  };
}

async function prepare(markdown: string, parseDoc: LintParser): Promise<Document> {
  const source = read(markdown);
  const found: Finding[] = [];
  const parsed = await parse(source, parseDoc, found);
  return { source, found, parsed };
}

function checkDocument({ source, found, parsed }: Document, options: LintOptions): void {
  const check = (rule: Rule, run: () => Finding[]) => {
    try {
      found.push(...run());
    } catch (error) {
      found.push(crashed(rule, error));
    }
  };
  const raw = parsed ? rawLines(parsed.tokens, parsed.offset) : new Set<number>();
  check("comark/unclosed-block", () => unclosedBlocks(source, raw));
  check("comark/malformed-attributes", () => malformedAttributes(source, raw));
  if (parsed) {
    const { document, tokens, offset } = parsed;
    let cachedBlocks: Block[] | undefined;
    const blocks = () => (cachedBlocks ??= blockComponents(tokens, offset, source));
    const list = () => parsed.elements ?? collectElements(document.nodes);
    const { components } = options;
    if (components)
      check("comark/unknown-component", () =>
        unknownComponents(tokens, offset, source, blocks(), components),
      );
    check("comark/unclosed-tag", () => unclosedTags(tokens, offset, source));
    check("comark/broken-anchor", () => brokenAnchors(list(), source));
    check("comark/unsafe-url", () => unsafeUrls(list(), source));
    check("comark/duplicate-id", () => duplicateIds(list(), source, options.headingIds));
    check("comark/missing-alt", () => missingAlts(list(), source, tokens, offset));
    check("comark/empty-link", () => emptyLinks(list(), source));
    check("comark/plugin-issue", () =>
      pluginIssues(
        document.meta,
        source,
        [...blocks(), ...codeBlocks(tokens, offset, source)],
        tokens,
        offset,
      ),
    );
  }
}

async function parse(
  source: Source,
  parseDoc: LintParser,
  found: Finding[],
): Promise<Parsed | undefined> {
  // Comark's frontmatter plugin now drops invalid YAML with a console warning, so the linter parses it first to report
  // it. Its security plugin would strip the unsafe URLs this linter reports, so a plugin of the same name replaces it.
  const run = async (markdown: string, offset: number): Promise<Parsed> => {
    parseFrontmatter(markdown);
    const { document, tokens } = await parseDoc(markdown);
    let elements: ElementNode[] | undefined;
    try {
      elements = collectElements(document.nodes);
    } catch {
      elements = undefined;
    }
    return { document, tokens, offset, elements };
  };
  try {
    // Comark strips the frontmatter up to the closing `---`, so token line 0 is that line.
    // Its own `parsedLines` miscounts when the YAML starts on the first line.
    return await run(source.lines.join("\n"), source.frontmatter?.end ?? 0);
  } catch (error) {
    if (!source.frontmatter || !(error instanceof Error) || error.name !== "YAMLException") {
      found.push(couldNotParse(error));
      return undefined;
    }
    // SAFETY: js-yaml's YAMLException carries the reason and the 0-based position in the frontmatter.
    const { reason, mark } = error as Error & {
      reason?: string;
      mark?: { line: number; column: number };
    };
    found.push({
      rule: "comark/invalid-frontmatter",
      cause: error,
      line: source.frontmatter.start + 1 + (mark?.line ?? 0),
      column: mark ? mark.column + 1 : undefined,
      message: `The frontmatter is not valid YAML: ${reason ?? error.message}.`,
      fix: "Indent nested keys evenly, and quote any value that contains `: ` or starts with `*`, `&`, `!`, `[`, or `{`.",
    });
    try {
      // Blank lines in place of the frontmatter keep every line number, so the rest is still checked.
      return await run(
        source.lines.map((line, index) => (index < source.body ? "" : line)).join("\n"),
        0,
      );
    } catch (again) {
      found.push(couldNotParse(again));
      return undefined;
    }
  }
}

const couldNotParse = (error: unknown): Finding => ({
  rule: "comark/plugin-issue",
  cause: error,
  line: 1,
  message: `Comark could not parse this document: ${errorText(error)}`,
  fix: "Fix what the error names; a plugin that throws stops the whole document from rendering.",
});

const crashed = (rule: Rule, error: unknown): Finding => ({
  rule,
  cause: error,
  line: 1,
  message: `lint-comark crashed while checking \`${rule}\`: ${errorText(error)}.`,
  fix: "The other rules still ran. Report this with the document at https://github.com/onmax/comark-ui/issues.",
});

// Comark reads code, comments, and `<pre>`, `<script>`, `<style>`, and `<textarea>` blocks as text, so a `::` or `{`
// there opens nothing. Every other HTML block holds Markdown. A raw block reaches the tokens as a paragraph that starts
// with its tag.
const RAW_HTML = /^\s*(?:<!--|<(?:pre|script|style|textarea)(?:[\s/>]|$))/i;

function rawLines(tokens: Token[], offset: number): Set<number> {
  const lines = new Set<number>();
  for (const { type, map, content } of tokens) {
    const raw =
      type === "code_block" || type === "fence" || (type === "inline" && RAW_HTML.test(content));
    if (!map || !raw) continue;
    for (let line = map[0]; line < map[1]; line++) lines.add(line + offset);
  }
  return lines;
}

function unclosedBlocks(source: Source, raw: Set<number>): Finding[] {
  const open: (Block & { colons: string })[] = [];
  const unclosed: typeof open = [];
  for (const [index, line] of source.prose.entries()) {
    if (raw.has(index)) continue;
    const opener = /^ {0,3}(:{2,})([A-Za-z][\w-]*)/.exec(line);
    if (opener) {
      open.push({
        colons: opener[1]!,
        name: opener[2]!,
        line: index + 1,
        column: line.indexOf(":") + 1,
      });
      continue;
    }
    const colons = /^ {0,3}(:{2,})\s*$/.exec(line)?.[1];
    if (!colons) continue;
    const match = open.findLastIndex((block) => block.colons === colons);
    // A closer also closes every block opened after its own, which then never got a closer.
    if (match !== -1) unclosed.push(...open.splice(match).slice(1));
  }
  return [...unclosed, ...open].map((block) => ({
    rule: "comark/unclosed-block",
    line: block.line,
    column: block.column,
    message: `\`${block.colons}${block.name}\` opened on line ${block.line} is never closed.`,
    fix: `Add a line with \`${block.colons}\` after its last child.`,
  }));
}

// Match the tree builder's isolated scopes (withHtmlScope) and containers that flush only newly opened tags
// (processChildren with nestHtml=false). Ordinary paragraphs don't flush, so HTML can span blank lines.
const HTML_SCOPES = new Set(
  "blockquote bullet_list ordered_list list_item table thead tbody tr th td mdc_block".split(" "),
);
const HTML_DEPTH_SCOPES = new Set(
  "heading strong link em sub sup s mdc_block_shorthand mdc_inline_span mdc_inline_component".split(
    " ",
  ),
);

function unclosedTags(tokens: Token[], offset: number, source: Source): Finding[] {
  type Tag = { name: string; written: string; line: number; column?: number };
  const scopes: Tag[][] = [[]];
  const depths: number[] = [];
  const unclosed: Tag[] = [];
  let range: [number, number] | null = null;
  const visit = (token: Token, at?: TagPosition) => {
    const open = scopes.at(-1)!;
    const boundary = /^(.*)_(open|close)$/.exec(token.type);
    if (boundary) {
      const [, kind, side] = boundary;
      if (HTML_SCOPES.has(kind!)) {
        if (side === "open") scopes.push([]);
        else unclosed.push(...scopes.pop()!);
      } else if (HTML_DEPTH_SCOPES.has(kind!)) {
        if (side === "open") depths.push(open.length);
        else unclosed.push(...open.splice(depths.pop() ?? 0));
      } else if (token.type === "mdc_block_slot_open") {
        unclosed.push(...open.splice(0));
      }
      return;
    }
    if (token.type !== "html_inline") return;
    const content = token.content.trim();
    const [, closer, name] = /^<(\/?)([A-Za-z][\w:-]*)/.exec(content) ?? [];
    if (!name) return;
    const key = name.toLowerCase();
    if (closer) {
      const match = open.findLastIndex((tag) => tag.name === key);
      if (match !== -1) unclosed.push(...open.splice(match).slice(1));
      return;
    }
    if (isHtmlVoidElement(key) || content.endsWith("/>")) return;
    const written = content.replace(/\s+/g, " ");
    open.push({
      name: key,
      written: written.length > 40 ? `<${name} …>` : written,
      line: at?.line ?? (range?.[0] ?? 0) + offset + 1,
      column: at?.column,
    });
  };
  for (const token of tokens) {
    // Table cells have no map of their own, so they take their row's.
    if (token.map) range = token.map;
    if (token.type === "inline") {
      const positions = inlineTagLocations(token, source, (range?.[0] ?? 0) + offset);
      for (const child of token.children ?? []) visit(child, positions.get(child));
    } else visit(token);
  }
  return [...unclosed, ...scopes.flat()].map((tag) => ({
    rule: "comark/unclosed-tag",
    line: tag.line,
    column: tag.column,
    message: `\`${tag.written}\` on line ${tag.line} is read as an HTML tag and never closed, so Comark moves what follows it inside it.`,
    fix: `To show it as text, write it in backticks or escape its opening \`<\` with a backslash. To use the tag, add \`</${tag.name}>\` after its content.`,
  }));
}

type TagPosition = { line: number; column?: number };

// Align full HTML tokens in both directions. A comment or quoted attribute is consumed with its token;
// if other text leaves more than one possible match, don't guess the column.
function inlineTagLocations(token: Token, source: Source, from: number): Map<Token, TagPosition> {
  const positions = new Map<Token, TagPosition>();
  const tags = token.children?.filter((child) => child.type === "html_inline") ?? [];
  if (!tags.length) return positions;
  const text = token.content;
  const escaped = (at: number) => {
    let start = at;
    while (text[start - 1] === "\\") start--;
    return (at - start) % 2 !== 0;
  };
  const starts: number[] = [];
  let end = 0;
  for (const { content } of tags) {
    let at = text.indexOf(content, end);
    while (at !== -1 && escaped(at)) at = text.indexOf(content, at + 1);
    if (at === -1) return positions;
    starts.push(at);
    end = at + content.length;
  }
  end = text.length;
  const lines = text.split("\n");
  let lineIndex = lines.length - 1;
  let lineStart = text.length - lines[lineIndex]!.length;
  let sourceColumn: number | undefined;
  for (let index = tags.length - 1; index >= 0; index--) {
    const tag = tags[index]!;
    let at = text.lastIndexOf(tag.content, end - tag.content.length);
    while (at > 0 && escaped(at)) at = text.lastIndexOf(tag.content, at - 1);
    end = at;
    const start = starts[index]!;
    while (start < lineStart) {
      lineStart -= lines[--lineIndex]!.length + 1;
      sourceColumn = undefined;
    }
    const inlineLine = lines[lineIndex]!;
    const line = from + lineIndex + 1;
    if (sourceColumn === undefined) {
      const sourceLine = source.lines[line - 1] ?? "";
      const column = sourceLine.indexOf(inlineLine);
      sourceColumn = column === sourceLine.lastIndexOf(inlineLine) ? column : -1;
    }
    if (at === start && sourceColumn !== -1) {
      positions.set(tag, { line, column: sourceColumn + start - lineStart + 1 });
    } else if (at >= lineStart && at < lineStart + inlineLine.length) {
      positions.set(tag, { line });
    }
  }
  return positions;
}

function malformedAttributes(source: Source, raw: Set<number>): Finding[] {
  const found: Finding[] = [];
  // Attributes follow a component name, a `[span]`, or a link or image's `(url)`.
  const opener =
    /(?:^ {0,3}(:{2,}[A-Za-z][\w-]*)|(?<![\w:])(:[A-Za-z][\w-]*)(?:\[[^\]]*\])?|[\])])\{/g;
  for (const [index, line] of source.prose.entries()) {
    if (raw.has(index)) continue;
    for (const match of line.matchAll(opener)) {
      const name = match[1]?.trim() ?? match[2];
      const owner = name ? `\`${name}\`` : "The `{…}` attributes";
      const start = match.index + match[0].length - 1;
      const end = scan(line, start + 1, (char, depth) => char === "}" && !depth);
      if (end === -1) {
        found.push({
          rule: "comark/malformed-attributes",
          line: index + 1,
          column: start + 1,
          message: `${owner} on line ${index + 1} ${name ? "opens its attributes with `{` and never closes them" : "open with `{` and never close"}.`,
          fix: "Add `}` after the last attribute. Comark reads the rest of the line as attributes.",
        });
        continue;
      }
      const seen = new Set<string>();
      const attributes = line.slice(start + 1, end);
      for (let at = 0; at < attributes.length; at++) {
        if (/\s/.test(attributes[at]!)) continue;
        const from = at;
        at = scan(attributes, at, (char, depth) => !depth && /\s/.test(char));
        if (at === -1) at = attributes.length;
        const attribute = attributes.slice(from, at);
        if (/^["'=.]/.test(attribute)) continue;
        const key = attribute.startsWith("#")
          ? "id"
          : attribute.split("=")[0]!.replace(/^(?::|v-bind:)/, "");
        if (!seen.has(key)) {
          seen.add(key);
          continue;
        }
        found.push({
          rule: "comark/malformed-attributes",
          line: index + 1,
          column: start + 2 + from,
          message: `${owner} on line ${index + 1} ${name ? "sets" : "set"} \`${key}\` twice.`,
          fix: `Keep one \`${key}\`. Comark uses the last one and drops the others.`,
        });
      }
    }
  }
  return found;
}

// Values can hold quotes with `\` escapes and nested `{…}` or `[…]`, as in `{data={"a":"}"}}`, so
// a `}` or a space only counts outside them.
function scan(text: string, from: number, stop: (char: string, depth: number) => boolean): number {
  let quote = "";
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    const char = text[at]!;
    if (quote) {
      if (char === "\\") at++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (stop(char, depth)) return at;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") depth--;
  }
  return -1;
}

function blockComponents(tokens: Token[], offset: number, source: Source): Block[] {
  return tokens.flatMap((token) => {
    const opens = ["mdc_block_open", "mdc_block_shorthand_open", "mdc_block_shorthand"].includes(
      token.type,
    );
    if (!opens || !token.map) return [];
    const line = token.map[0] + offset + 1;
    return [{ name: token.tag, line, column: (source.lines[line - 1]?.indexOf(":") ?? 0) + 1 }];
  });
}

function codeBlocks(tokens: Token[], offset: number, source: Source): Block[] {
  return tokens.flatMap((token) => {
    if (!["code_block", "fenced_code_block", "fence"].includes(token.type) || !token.map) return [];
    const line = token.map[0] + offset + 1;
    const text = source.lines[line - 1] ?? "";
    const column = token.type === "code_block" ? text.search(/\S/) : text.search(/`{3,}|~{3,}/);
    return [{ name: "Code block", line, column: Math.max(0, column) + 1 }];
  });
}

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

function unknownComponents(
  tokens: Token[],
  offset: number,
  source: Source,
  blocks: Block[],
  components: NonNullable<LintOptions["components"]>,
): Finding[] {
  const names = [
    ...new Set((Array.isArray(components) ? components : Object.keys(components)).map(kebab)),
  ].sort();
  const candidates = [...names, ...htmlTags];
  const known = new Set(candidates);
  // A plugin can turn its own syntax into a block while parsing, as comark-mathml does with `$$`, under a name the
  // document never writes. Only a block whose line writes `:name`, in any case Comark reads, is the author's.
  const used: { name: string; written: string; line: number; column?: number }[] = blocks.flatMap(
    (block) => {
      const text = source.lines[block.line - 1] ?? "";
      const written = [...text.matchAll(/:([A-Za-z][\w-]*)/g)].map(([, name = ""]) => kebab(name));
      if (!written.includes(kebab(block.name))) return [];
      return [{ ...block, written: `${text.trim().match(/^:+/)?.[0] ?? "::"}${block.name}` }];
    },
  );
  let range: [number, number] | null = null;
  for (const token of tokens) {
    // The inline content of a `:name[…]` line has no map of its own, so it takes its block's.
    range = token.map ?? range;
    if (token.type !== "inline" || !range) continue;
    const counts = new Map<string, number>();
    for (const child of token.children ?? []) {
      if (child.type !== "mdc_inline_component_open" && child.type !== "mdc_inline_component")
        continue;
      const nth = counts.get(child.tag) ?? 0;
      counts.set(child.tag, nth + 1);
      const at = find(source, `:${child.tag}`, {
        nth,
        from: range[0] + offset,
        to: range[1] + offset,
      });
      used.push({
        name: child.tag,
        written: `:${child.tag}`,
        line: at?.line ?? range[0] + offset + 1,
        column: at?.column,
      });
    }
  }
  return used.flatMap((component) => {
    if (known.has(kebab(component.name))) return [];
    const guess = closest(kebab(component.name), candidates);
    const list = names.length ? `Known: ${names.map((name) => `\`${name}\``).join(", ")}.` : "";
    return [
      {
        rule: "comark/unknown-component" as const,
        line: component.line,
        column: component.column,
        message: `\`${component.written}\` on line ${component.line} is not a known component.`,
        fix: guess
          ? `Did you mean \`${guess}\`? ${list}`.trim()
          : `${list} If it is yours, add it to the components you give lint-comark.`.trim(),
      },
    ];
  });
}

// Attribute values and meta entries arrive as strings, numbers, or booleans; anything else is no text.

function collectElement(node: ElementNode, out: ElementNode[]): void {
  out.push(node);
  for (let i = 2; i < node.length; i++) {
    const child = node[i];
    if (isElement(child)) collectElement(child, out);
  }
}

function collectElements(nodes: Node[]): ElementNode[] {
  const out: ElementNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (isElement(node)) collectElement(node, out);
  }
  return out;
}

// Repeated values are matched in order, so the second bad link is placed on the second one in the source.
type Location = { line: number; column: number };

type NeedleNode = { next: Map<string, number>; fail: number; outputs: number[] };

/**
 * Indexes the needles a rule will look up in one pass over prose. Rules often locate hundreds of links or issues;
 * calling `find` for each one would rescan the same source from the beginning each time.
 */
function locations(
  source: Source,
  needles: readonly string[],
  attribute: boolean,
): Map<string, Location[]> {
  const unique = [...new Set(needles)].filter(Boolean).sort((a, b) => b.length - a.length);
  const found = new Map(unique.map((needle): [string, Location[]] => [needle, []]));
  if (!unique.length) return found;

  const trie: NeedleNode[] = [{ next: new Map(), fail: 0, outputs: [] }];
  for (const [index, needle] of unique.entries()) {
    let node = 0;
    for (let at = 0; at < needle.length; at++) {
      const char = needle[at]!;
      const next = trie[node]!.next.get(char);
      if (next === undefined) {
        trie[node]!.next.set(char, trie.length);
        trie.push({ next: new Map(), fail: 0, outputs: [] });
        node = trie.length - 1;
      } else node = next;
    }
    trie[node]!.outputs.push(index);
  }
  const queue: number[] = [];
  for (const child of trie[0]!.next.values()) queue.push(child);
  for (let at = 0; at < queue.length; at++) {
    const node = queue[at]!;
    for (const [char, child] of trie[node]!.next) {
      let fallback = trie[node]!.fail;
      while (fallback && !trie[fallback]!.next.has(char)) fallback = trie[fallback]!.fail;
      trie[child]!.fail = trie[fallback]!.next.get(char) ?? 0;
      queue.push(child);
    }
  }

  for (let index = source.body; index < source.prose.length; index++) {
    const line = source.prose[index]!;
    let node = 0;
    for (let at = 0; at < line.length; at++) {
      const char = line[at]!;
      while (node && !trie[node]!.next.has(char)) node = trie[node]!.fail;
      node = trie[node]!.next.get(char) ?? 0;
      for (let match = node; match; match = trie[match]!.fail)
        for (const needleIndex of trie[match]!.outputs) {
          const needle = unique[needleIndex]!;
          const start = at - needle.length + 1;
          if (/[\w-]/.test(line[at + 1] ?? "") && /[\w-]$/.test(needle)) continue;
          if (attribute && !/["'=(<]/.test(line[start - 1] ?? "")) continue;
          found.get(needle)!.push({ line: index + 1, column: start + 1 });
        }
    }
  }
  return found;
}

function locator(source: Source, attribute = false, needles: readonly string[] = []) {
  const indexed = locations(source, needles, attribute);
  const counts = new Map<string, number>();
  const locate = (...needles: string[]) => {
    for (const needle of needles) {
      const nth = counts.get(needle) ?? 0;
      const places = indexed.get(needle);
      const at = places ? places[nth] : find(source, needle, { nth, from: source.body, attribute });
      if (!at) continue;
      counts.set(needle, nth + 1);
      return at;
    }
    return { line: source.body + 1, column: undefined };
  };
  locate.any = (needles: string[], after?: RegExp) => {
    const key = needles[0]!;
    const nth = counts.get(key) ?? 0;
    const at = findAll(source, needles, { attribute, after })[nth];
    if (at) counts.set(key, nth + 1);
    return at ?? { line: source.body + 1, column: undefined };
  };
  return locate;
}

function brokenAnchors(elements: readonly ElementNode[], source: Source): Finding[] {
  const ids = new Set<string>();
  const links: string[] = [];
  for (const [, attributes] of elements) {
    const id = rawText(attributes.id);
    if (id) ids.add(id);
    const href = rawText(attributes.href);
    if (href.startsWith("#") && href.length > 1) links.push(href);
  }
  const resolves = (href: string) => ids.has(decode(href.slice(1))) || ids.has(href.slice(1));
  if (links.every(resolves)) return [];
  const candidates = [...ids];
  const locate = locator(
    source,
    true,
    links.flatMap((href) => [href, decode(href.slice(1)) && `#${decode(href.slice(1))}`]),
  );
  const available = listIds(ids, "Ids here", "This document has no headings or ids.");
  return links.flatMap((href) => {
    const fragment = decode(href.slice(1));
    if (resolves(href)) {
      locate(href, `#${fragment}`);
      return [];
    }
    const { line, column } = locate(href, `#${fragment}`);
    const guess = closest(fragment, candidates);
    return [
      {
        rule: "comark/broken-anchor",
        line,
        column,
        message: `The link to \`#${fragment}\` on line ${line} matches no heading or id in this document.`,
        fix: `${guess ? `Did you mean \`#${guess}\`? ` : ""}${available} To link somewhere else, add \`{#${fragment}}\` after the element it should point at.`,
      },
    ];
  });
}

// A plugin can leave a tree the walk can't read; then other documents' anchors into this one go unchecked.
function idsOf(parsed: Parsed): Set<string> | undefined {
  if (!parsed.elements) return undefined;
  const ids = new Set<string>();
  try {
    for (const [, attributes] of parsed.elements) {
      const id = rawText(attributes.id);
      if (id) ids.add(id);
    }
  } catch {
    return undefined;
  }
  return ids;
}

// A plugin can derive a URL the writer never wrote, such as an embed's player or a chip's avatar; those aren't
// found in the source and aren't checked. A web URL is matched in prose too, since Comark links a bare one.
function linksOf(elements: readonly ElementNode[], source: Source): Link[] {
  const written: { key: string; value: string; attribute: boolean; forms: string[] }[] = [];
  const wanted: { web: string[]; other: string[] } = { web: [], other: [] };
  for (const [tag, attributes] of elements)
    for (const key of ["href", "src"]) {
      const value = rawText(
        key === "src" && tag === "icon" ? (attributes.image ?? attributes.src) : attributes[key],
      );
      if (!value || value.startsWith("#") || value.startsWith("data:")) continue;
      const attribute = !/^https?:/i.test(value);
      const forms = [...new Set([value, decode(value)])];
      written.push({ key, value, attribute, forms });
      wanted[attribute ? "other" : "web"].push(...forms);
    }
  const indexed = {
    web: locations(source, wanted.web, false),
    other: locations(source, wanted.other, true),
  };
  const counts = new Map<string, number>();
  const links: Link[] = [];
  for (const { key, value, attribute, forms } of written)
    for (const needle of forms) {
      const nth = counts.get(needle) ?? 0;
      const at = indexed[attribute ? "other" : "web"].get(needle)?.[nth];
      if (!at) continue;
      counts.set(needle, nth + 1);
      links.push({ key, value, ...at });
      break;
    }
  return links;
}

// A browser reads a reference past U+10FFFF as U+FFFD.
const character = (code: number) => (code <= 0x10ffff ? String.fromCodePoint(code) : "\uFFFD");

const ENTITIES = new Map([
  ["colon", ":"],
  ["tab", "\t"],
  ["newline", "\n"],
]);

const references = (text: string, names: Map<string, string>) =>
  text
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => character(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => character(Number.parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (entity, name: string) => names.get(name.toLowerCase()) ?? entity);

// A local copy of the idea behind Comark's internal isUnsafeUrlValue: decode what a browser decodes, then read the scheme.
function unsafeScheme(value: string): string | undefined {
  const first = value.charCodeAt(0);
  if (
    first > 32 &&
    first < 127 &&
    first !== 37 &&
    first !== 38 &&
    (first | 32) !== 106 &&
    (first | 32) !== 118 &&
    (first | 32) !== 100
  )
    return undefined;
  let url = decode(value);
  for (let pass = 0; pass < 5; pass++) {
    const next = references(url, ENTITIES);
    if (next === url) break;
    url = next;
  }
  // Browsers skip whitespace and control characters inside a scheme, so `java\tscript:` still runs.
  url = url.replace(/[\s\p{Cc}]/gu, "").toLowerCase();
  const scheme = /^(javascript|vbscript|data):/.exec(url)?.[0];
  return scheme === "data:" && url.startsWith("data:image/") ? undefined : scheme;
}

const REFERENCES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ...ENTITIES,
]);

// Comark decodes character references in HTML attributes, so `jav&#x61;script:` reaches the tree as `javascript:`,
// which the source doesn't contain. These are the quoted values in the source that decode to each value.
function encodedForms(source: Source, values: Set<string>): Map<string, Set<string>> {
  const forms = new Map<string, Set<string>>();
  for (const line of source.prose) {
    if (!line.includes("&")) continue;
    for (const [, , quoted = ""] of line.matchAll(/=\s*(["'])(.*?)\1/g)) {
      const value = references(quoted, REFERENCES);
      if (quoted === value || !values.has(value)) continue;
      forms.set(value, (forms.get(value) ?? new Set()).add(quoted));
    }
  }
  return forms;
}

function unsafeUrls(elements: readonly ElementNode[], source: Source): Finding[] {
  const unsafe: { tag: string; key: string; value: string; scheme: string }[] = [];
  for (const [tag, attributes] of elements)
    for (const key of ["href", "src"]) {
      const value = rawText(attributes[key]);
      const scheme = value && unsafeScheme(value);
      if (scheme) unsafe.push({ tag, key, value, scheme });
    }
  if (!unsafe.length) return [];
  const values = new Set(unsafe.map(({ value }) => value));
  const encoded = encodedForms(source, values);
  const locate = locator(source, true, [
    ...values,
    ...[...encoded.values()].flatMap((forms) => [...forms]),
  ]);
  return unsafe.map(({ tag, key, value, scheme }) => {
    const { line, column } = locate(value, ...(encoded.get(value) ?? []));
    return {
      rule: "comark/unsafe-url",
      line,
      column,
      message: `The \`${key}\` of \`${tag}\` on line ${line} is a \`${scheme}\` URL.`,
      fix: "Use an https: or relative URL. A `javascript:`, `vbscript:`, or non-image `data:` URL can run script when it's clicked or loaded.",
    };
  });
}

const slug = (value: string) => {
  const clean = value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/[*_~]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  return /^\d/.test(clean) ? `_${clean}` : clean;
};

/** Where each heading's text generates one of `ids`, unless its label already writes that id. */
function headingLocations(
  source: Source,
  ids: Set<string>,
  headingIds?: HeadingIdsOption,
): Map<string, Location[]> {
  const found = new Map([...ids].map((id): [string, Location[]] => [id, []]));
  const ancestors: { level: number; text: string }[] = [];
  for (const [index, line] of source.prose.entries()) {
    const heading = /^( {0,3})(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!heading) continue;
    const level = heading[2]!.length;
    const explicitId = /\s+\{#([^}]+)\}\s*$/.exec(heading[3]!)?.[1];
    const content = heading[3]!.replace(/\s+\{#[^}]+\}\s*$/, "");
    while (ancestors.at(-1) && ancestors.at(-1)!.level >= level) ancestors.pop();
    let headingText = content;
    if (headingIds === "nested" && level >= 3) {
      const parts: string[] = [];
      for (const { level, text } of ancestors) if (level >= 2) parts.push(text);
      parts.push(content);
      headingText = parts.join(" ");
    }
    const generated = slug(headingText);
    // An explicit heading label is the parser's sole source for this ID when it
    // matches the generated slug; do not count that heading twice.
    if (explicitId !== generated)
      found.get(generated)?.push({ line: index + 1, column: heading[0].indexOf(heading[3]!) + 1 });
    ancestors.push({ level, text: content });
  }
  return found;
}

function duplicateIds(
  elements: readonly ElementNode[],
  source: Source,
  headingIds?: HeadingIdsOption,
): Finding[] {
  const tagged: { tag: string; id: string }[] = [];
  for (const [tag, attributes] of elements) {
    const id = rawText(attributes.id);
    if (id) tagged.push({ tag, id });
  }
  const seen = new Map<string, number>();
  const repeated: { tag: string; id: string; nth: number }[] = [];
  for (const { tag, id } of tagged) {
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    if (nth) repeated.push({ tag, id, nth });
  }
  if (!repeated.length) return [];
  // IDs may come from heading labels, Comark attributes, or raw HTML. Keep all forms in
  // source order so a mixed document points at the duplicate element itself.
  const places = headingLocations(source, new Set(repeated.map(({ id }) => id)), headingIds);
  const lines = linesAfter(source, /\{#|id=/g, places.keys());
  for (const [id, matches] of places) {
    const explicit = [
      `{#${id}`,
      `{id="${id}"}`,
      `{id='${id}'}`,
      `{id=${id}}`,
      `id="${id}"`,
      `id='${id}'`,
      `id=${id}`,
    ];
    for (const line of lines(id))
      for (const needle of explicit) {
        const at = source.prose[line]!.indexOf(needle);
        if (at !== -1) matches.push({ line: line + 1, column: at + 1 });
      }
    matches.sort((a, b) => a.line - b.line || a.column - b.column);
  }
  return repeated.map(({ tag, id, nth }) => {
    const { line, column } = places.get(id)![nth] ?? { line: source.body + 1, column: undefined };
    return {
      rule: "comark/duplicate-id",
      line,
      column,
      message: `The \`${tag}\` on line ${line} has the id \`${id}\`, which an element before it already has, so links to \`#${id}\` go to that one.`,
      fix: `Give it an id of its own, such as \`{#${id}-2}\`.`,
    };
  });
}

/** Where the source writes each value in one of its `forms`, all of which start with `opener`. */
function writtenLocations(
  source: Source,
  opener: RegExp,
  values: Set<string>,
  forms: (value: string) => string[],
): Map<string, Location[]> {
  const lines = linesAfter(source, opener, values);
  return new Map(
    [...values].map((value) => [value, findAll(source, forms(value), { lines: lines(value) })]),
  );
}

function missingAlts(
  elements: readonly ElementNode[],
  source: Source,
  tokens: Token[],
  offset: number,
): Finding[] {
  const found: Finding[] = [];
  const report = (src: string, { line, column }: { line: number; column?: number }) => {
    found.push({
      rule: "comark/missing-alt",
      line,
      column,
      message: `The image \`${src}\` on line ${line} has no alt text, so screen readers skip it or read its file name.`,
      fix: `Describe what it shows between the brackets, as in \`![Pigeons on the roof](${src})\`, or add \`{alt=""}\` after it if it's only decoration.`,
    });
  };
  let range: [number, number] | null = null;
  for (const token of tokens) {
    range = token.map ?? range;
    if (token.type !== "inline" || !range) continue;
    const from = range[0] + offset;
    const to = range[1] + offset;
    let nth = 0;
    for (const [index, child] of (token.children ?? []).entries()) {
      if (child.type !== "image" || child.content !== "") continue;
      const at = find(source, "![]", { from, to, nth: nth++ });
      const props = token.children?.[index + 1];
      if (
        props?.type === "mdc_inline_props" &&
        props.attrs?.some(([key]) => key === "alt" || key === ":alt")
      )
        continue;
      const src = child.attrs?.find(([key]) => key === "src")?.[1];
      if (src)
        report(src, at ? { line: at.line, column: at.column + 2 } : { line: from + 1, column: 1 });
    }
  }
  const occurrences = new Map<string, number>();
  const missing: { src: string; nth: number }[] = [];
  for (const [tag, attributes] of elements) {
    if (tag !== "img") continue;
    const src = rawText(attributes.src);
    if (!src) continue;
    const nth = occurrences.get(src) ?? 0;
    if (attributes.$?.html) occurrences.set(src, nth + 1);
    if (attributes.alt === undefined) missing.push({ src, nth });
  }
  if (!missing.length) return found;
  const places = writtenLocations(
    source,
    /src\s*=/gi,
    new Set(missing.map(({ src }) => src)),
    (src) => [`src="${src}"`, `src='${src}'`, `src=${src}`],
  );
  const unplaced = missing.filter(({ src, nth }) => !places.get(src)![nth]);
  const locate = locator(
    source,
    false,
    unplaced.map(({ src }) => src),
  );
  for (const { src, nth } of missing) report(src, places.get(src)![nth] ?? locate(src));
  return found;
}

function emptyLinks(elements: readonly ElementNode[], source: Source): Finding[] {
  const empty: { href: string; nth: number }[] = [];
  const occurrences = new Map<string, number>();
  for (const node of elements) {
    const [tag, attributes] = node;
    const href = rawText(attributes.href);
    const nth = occurrences.get(href) ?? 0;
    if (href) occurrences.set(href, nth + 1);
    const named = rawText(attributes["aria-label"]);
    if (tag !== "a" || !href || named) continue;
    let hasContent = false;
    for (let i = 2; i < node.length; i++) {
      const child = node[i];
      if (isElement(child) || rawText(child)) {
        hasContent = true;
        break;
      }
    }
    if (hasContent) continue;
    empty.push({ href, nth });
  }
  if (!empty.length) return [];
  const places = writtenLocations(
    source,
    /\]\(|href\s*=/gi,
    new Set(empty.map(({ href }) => href)),
    (href) => [`](${href}`, `href="${href}"`, `href='${href}'`, `href=${href}`],
  );
  const unplaced = empty.filter(({ href, nth }) => !places.get(href)![nth]);
  const locate = locator(
    source,
    false,
    unplaced.flatMap(({ href }) => [`](${href}`, href]),
  );
  return empty.map(({ href, nth }) => {
    const { line, column } = places.get(href)![nth] ?? locate(`](${href}`, href);
    return {
      rule: "comark/empty-link",
      line,
      column,
      message: `The link to \`${href}\` on line ${line} has no text, so readers can't see it and screen readers read out its URL.`,
      fix: `Write what it links to between the brackets, as in \`[The pigeon census](${href})\`.`,
    };
  });
}

function thumbnailLocations(source: Source, tokens: Token[], offset: number) {
  const rows = new Set(
    tokens.flatMap((token) =>
      token.type === "tr_open" && token.map ? [token.map[0] + offset] : [],
    ),
  );
  const refs = new Map<string, Location[]>();
  source.prose.forEach((line, index) => {
    for (const ref of line.matchAll(/(?<![:\\]):screenshot(?:\[[^\]]*\])?\{([^}]*)\}/gi)) {
      const value = /(?:^|\s)of\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/.exec(ref[1]!);
      if (!value) continue;
      const id = (value[1] ?? value[2] ?? value[3] ?? "").replace(/^#/, "");
      const key = `${rows.has(index)}:${id}`;
      let matches = refs.get(key);
      if (!matches) refs.set(key, (matches = []));
      matches.push({ line: index + 1, column: ref.index + 1 });
    }
  });
  return refs;
}

function pluginIssues(
  meta: Record<string, unknown>,
  source: Source,
  blocks: Block[],
  tokens: Token[],
  offset: number,
): Finding[] {
  const issues = Array.isArray(meta.issues)
    ? meta.issues.flatMap((issue) => rawText(issue) || [])
    : [];
  const named: Record<string, unknown> =
    meta.issueRules instanceof Object ? { ...meta.issueRules } : {};
  const locators = new Map<string, ReturnType<typeof locator>>();
  let thumbnails: ReturnType<typeof thumbnailLocations> | undefined;
  return issues.map((issue) => {
    const rule = rawText(named[issue]);
    const known = Object.hasOwn(catalog, rule);
    // Different rules can report the same image or quoted value without advancing past it.
    let locate = locators.get(rule);
    if (!locate) locators.set(rule, (locate = locator(source)));
    const thumbnail =
      rule === "comark/annotate/unknown-screenshot" ||
      rule === "comark/annotate/thumbnail-outside-table";
    const id = thumbnail ? /^`:screenshot\{of="((?:[^"\\]|\\.)*)"\}`/.exec(issue)?.[1] : undefined;
    if (id !== undefined) thumbnails ??= thumbnailLocations(source, tokens, offset);
    const at =
      id === undefined
        ? place(issue, blocks, locate)
        : (thumbnails
            ?.get(`${rule === "comark/annotate/unknown-screenshot"}:${unescape(id)}`)
            ?.shift() ?? { line: source.body + 1, column: undefined });
    const sentences = issue.split(/(?<=[.!?])\s+(?=[A-Z`])/);
    return {
      // A rule this version doesn't know, from a newer plugin, still reports.
      // SAFETY: `known` says the catalog, whose keys are exactly the rules, has it.
      rule: known ? (rule as Rule) : "comark/plugin-issue",
      ...at,
      message: sentences.length > 1 ? sentences.slice(0, -1).join(" ") : issue,
      fix: sentences.length > 1 ? sentences.at(-1)! : "Change the block as the message says.",
    };
  });
}

// Plugins name their block in prose, such as `compare 2`, `` `::chart` 2 ``, or `screenshot "before.png"`, or quote a
// media image in backticks, so that is what gets searched for.
function place(
  issue: string,
  blocks: Block[],
  locate: ReturnType<typeof locator>,
): { line: number; column?: number } {
  const numbered = /^`?(?::{2,})?(Code block|[a-z][\w-]*)`? (\d+)\b/.exec(issue);
  const block =
    numbered &&
    blocks.filter((candidate) => candidate.name === numbered[1])[Number(numbered[2]) - 1];
  if (block) return block;
  const image = /^`(!\[[^\n]*?\]\()([^\n]*?)\)`/.exec(issue);
  if (image) {
    // Comark removes destination brackets and titles. Match destination prefixes in source order,
    // requiring a closing parenthesis or whitespace so a longer URL doesn't count as this one.
    const at = locate.any([`${image[1]}${image[2]}`, `${image[1]}<${image[2]}>`], /^(?:\)|\s|$)/);
    if (at.column) return at;
  }
  const quoted = /"((?:[^"\\]|\\.)+)"/.exec(issue)?.[1];
  if (quoted) {
    const at = locate(unescape(quoted));
    if (at.column) return at;
  }
  const named = /^([a-z][\w-]*)\b/.exec(issue)?.[1];
  return blocks.find((candidate) => candidate.name === named) ?? { line: 1 };
}

function unescape(quoted: string): string {
  try {
    return String(JSON.parse(`"${quoted}"`));
  } catch {
    return quoted;
  }
}
