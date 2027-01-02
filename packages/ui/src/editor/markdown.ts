import type { JSONContent } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import type { ComarkPlugin, ElementNode, ElementNodeAttributes, Node as AstNode } from "comark";
import { createMarkdownParser, defineComarkPlugin, parseMarkdown } from "comark";
import attributes from "comark/plugins/attributes";
import components from "comark/plugins/components";
import frontmatterPlugin from "comark/plugins/frontmatter";
import taskList from "comark/plugins/task-list";
import { parseFrontmatter } from "comark/plugins/frontmatter";
import { renderFrontmatter, renderMarkdown } from "comark/render";
import {
  between,
  blockNode,
  definitionList,
  footnoteDefinition,
  footnoteReference,
  inlineComponent,
  own,
  record,
  substitution,
  task,
  trailingLines,
  verbatim,
  writeOptions,
} from "./handlers.ts";
import { blockStartsOf, SHORTHAND, SUBSTITUTION, syntax, TIGHT } from "./syntax.ts";
import { hash, scalar } from "../../../../shared/text.ts";
import { childrenOf, isElement } from "../../../../shared/nodes.ts";

type Props = ElementNodeAttributes;
type Mark = { type: string; attrs?: Record<string, unknown> };

// Paragraphs stay explicit, so an element among blocks is a block (`::badge`) and one in a paragraph is inline
// (`:badge`). Only the heading ids an author wrote are kept: an id derived from the text would go stale on an edit.
const parseOptions = { autoUnwrap: false, headingIds: false } as const;

/**
 * How the page parses Markdown: the plugins it renders with, and `registerDefaultPlugins: false` when it leaves out
 * Comark's defaults. The editor reads and checks a document the same way, so a bare URL the page shows as text stays
 * text, rather than becoming a link that a save writes as `<url>`.
 */
export interface PageParser {
  plugins?: readonly ComarkPlugin<any, any>[];
  registerDefaultPlugins?: boolean;
}

// Comark's defaults that change only how text reads. The editor follows the page on each; it always reads the rest,
// which hold the components, tasks, and frontmatter its schema models.
const followed = ["linkify", "html"];

type Parser = ReturnType<typeof createMarkdownParser>;
const noPlugins: readonly ComarkPlugin[] = [];

// Building a parser takes longer than reading a short document, so each page's is kept with its plugins.
let defaultParser: Parser | undefined;
const pageParsers = new WeakMap<object, Parser>();

function parserFor({ plugins = noPlugins, registerDefaultPlugins }: PageParser): Parser {
  if (registerDefaultPlugins !== false)
    return (defaultParser ??= createMarkdownParser({ ...parseOptions, plugins: syntax }));
  const known = pageParsers.get(plugins);
  if (known) return known;
  const page = (name: string) => plugins.filter((plugin) => plugin.name === name);
  const parser = createMarkdownParser({
    ...parseOptions,
    registerDefaultPlugins: false,
    plugins: [
      ...page(followed[0]!),
      frontmatterPlugin(),
      ...page(followed[1]!),
      taskList(),
      components(),
      attributes(),
      ...syntax,
    ],
  });
  pageParsers.set(plugins, parser);
  return parser;
}

const marks = new Map([
  ["strong", "bold"],
  ["em", "italic"],
  ["del", "strike"],
  ["code", "code"],
  ["a", "link"],
]);
// comark-footnotes' markers, each followed by its label.
const DEFINITION = "cfn-def:";
const REFERENCE = "cfn-ref:";
const NOTE = "cfn-note";
const markTags = new Map([...marks].map(([tag, mark]) => [mark, tag]));
const inlineTags = new Set([
  ...marks.keys(),
  "br",
  "img",
  "span",
  "input",
  "ins",
  "mark",
  SUBSTITUTION,
  NOTE,
]);
const headings = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

// A text node is a string and every other node an array, so the array check tells them apart.
const isText = (node: AstNode): node is string => !Array.isArray(node);
// Raw HTML carries `$: { html, block }`; an inline tag such as `<kbd>` belongs in a paragraph.
const inlineHtml = ({ $: meta }: Props) =>
  meta instanceof Object && "block" in meta && meta.block === 0;
// Comark leaves the Markdown inside raw HTML unwrapped, so only there does a tag tell `**bold**` from a block.
// Anywhere else a paragraph is explicit, and an element named like an inline tag, such as `::input`, is a block.
const isInline = (node: AstNode, html: boolean) =>
  isText(node) ||
  (isElement(node) &&
    (node[0].startsWith(REFERENCE) || inlineHtml(node[1]) || (html && inlineTags.has(node[0]))));
// Raw HTML is written by Comark's HTML handler, so only a component is the codec's to write.
const isHtml = (props: Props) => props.$ instanceof Object;

/** The props a node has no field for, or `undefined` when none are left. */
function rest(props: Props, ...keys: string[]) {
  const left = Object.fromEntries(Object.entries(props).filter(([key]) => !keys.includes(key)));
  return Object.keys(left).length ? left : undefined;
}

const classes = (props: Props) => scalar(props.class)?.split(/\s+/) ?? [];
function withoutClass(props: Props, name: string): Props {
  const left = classes(props).filter((value) => value && value !== name);
  const { class: _, ...others } = props;
  return left.length ? { ...others, class: left.join(" ") } : others;
}
function withClass(props: Props, name: string): Props {
  return {
    ...props,
    class: [name, ...classes(props).filter((value) => value && value !== name)].join(" "),
  };
}

const withProps = (attrs: Record<string, unknown>, props: Props | undefined) =>
  props ? { ...attrs, props } : attrs;
const node = (
  type: string,
  attrs: Record<string, unknown>,
  content?: JSONContent[],
): JSONContent => {
  const json: JSONContent = { type };
  if (Object.keys(attrs).length) json.attrs = attrs;
  if (content?.length) json.content = content;
  return json;
};

/** Set when the document holds something the schema can't keep, so writing it back would change it. */
interface Reading {
  lossy: boolean;
  looseLists: Set<Props>;
}

function readBlocks(children: AstNode[], reading: Reading, html = false): JSONContent[] {
  const out: JSONContent[] = [];
  let run: AstNode[] = [];
  const flush = () => {
    if (run.some((child) => !isText(child) || child.trim()))
      out.push(node("paragraph", {}, readInline(run, [], reading)));
    run = [];
  };
  for (const child of children) {
    if (isInline(child, html)) run.push(child);
    else {
      flush();
      out.push(...readBlock(child, reading));
    }
  }
  flush();
  return out;
}

function readBlock(child: AstNode, reading: Reading): JSONContent[] {
  if (isText(child)) return [];
  if (!isElement(child)) return [node("comarkComment", { text: child[2] })];
  const [tag, props] = child;
  const children = childrenOf(child);
  // `:name[text]{props}` alone on its line reads as a block, but it's an inline component in its own paragraph.
  if (SHORTHAND in props) {
    const { [SHORTHAND]: _, ...attrs } = props;
    return [node("paragraph", {}, readInline([[tag, attrs, ...children]], [], reading))];
  }
  if (tag === "p")
    return [node("paragraph", withProps({}, rest(props)), readInline(children, [], reading))];
  if (headings.has(tag))
    return [
      node(
        "heading",
        withProps({ level: Number(tag[1]) }, rest(props)),
        readInline(children, [], reading),
      ),
    ];
  if (tag === "blockquote")
    return [node("blockquote", withProps({}, rest(props)), readBlocks(children, reading))];
  if (tag === "hr") return [node("horizontalRule", withProps({}, rest(props)))];
  if (tag === "pre") return [readCode(props, children)];
  if (
    tag === "table" &&
    children.length &&
    children.every((part) => isElement(part) && ["thead", "tbody", "tr"].includes(part[0]))
  )
    return [readTable(props, children, reading)];
  if (tag === "ul" || tag === "ol") return [readList(tag, props, children, reading)];
  if (tag.startsWith(DEFINITION))
    return [
      node(
        "footnoteDefinition",
        { label: tag.slice(DEFINITION.length) },
        filled(readBlocks(children, reading)),
      ),
    ];
  if (tag === "dl") return [readDefinitions(props, children, reading)];
  // A slot only means something inside a component.
  if (tag === "template") reading.lossy = true;
  return [
    node(
      "comarkBlock",
      withProps({ name: tag }, rest(props)),
      readComponent(children, reading, isHtml(props)),
    ),
  ];
}

/** Blocks that need at least one, as an empty item or definition writes nothing. */
const filled = (blocks: JSONContent[]) =>
  blocks.length ? blocks : [{ type: "paragraph" } satisfies JSONContent];

function readDefinitions(props: Props, children: AstNode[], reading: Reading): JSONContent {
  return node(
    "definitionList",
    withProps({}, rest(props)),
    children.flatMap((item) => {
      if (!isElement(item)) return [];
      return item[0] === "dt"
        ? [
            node(
              "definitionTerm",
              withProps({}, rest(item[1])),
              readInline(childrenOf(item), [], reading),
            ),
          ]
        : [
            node(
              "definitionDescription",
              withProps({}, rest(item[1])),
              filled(readBlocks(childrenOf(item), reading)),
            ),
          ];
    }),
  );
}

function readComponent(children: AstNode[], reading: Reading, html: boolean): JSONContent[] {
  const out: JSONContent[] = [];
  let run: AstNode[] = [];
  const flush = () => {
    out.push(...readBlocks(run, reading, html));
    run = [];
  };
  for (const child of children) {
    if (isElement(child) && child[0] === "template") {
      flush();
      const { name, ...props } = child[1];
      out.push(
        node(
          "comarkSlot",
          withProps({ name: scalar(name) ?? "default" }, rest(props)),
          readBlocks(childrenOf(child), reading),
        ),
      );
    } else run.push(child);
  }
  flush();
  return out;
}

function readCode(props: Props, children: AstNode[]): JSONContent {
  const code = children.find(isElement);
  const text = (code ? childrenOf(code) : children).filter(isText).join("");
  const language = scalar(props.language) ?? null;
  return node(
    "codeBlock",
    withProps(language ? { language } : {}, rest(props, "language")),
    text ? [{ type: "text", text }] : [],
  );
}

const isTaskItem = (child: AstNode) =>
  isElement(child) && child[0] === "li" && classes(child[1]).includes("task-list-item");
const isCheckbox = (child: AstNode): child is ElementNode =>
  isElement(child) && child[0] === "input" && child[1].type === "checkbox";

function readList(
  tag: "ul" | "ol",
  props: Props,
  children: AstNode[],
  reading: Reading,
): JSONContent {
  const items = children.filter(isElement);
  const loose = reading.looseLists.has(props);
  const spacing = loose ? { loose } : {};
  // Tiptap's task list is a bullet list, so an ordered one would come back as `::ol{.contains-task-list}`.
  if (tag === "ol" && items.some(isTaskItem)) reading.lossy = true;
  if (tag === "ul" && items.length && items.every(isTaskItem))
    return node(
      "taskList",
      withProps(spacing, rest(withoutClass(props, "contains-task-list"))),
      items.map((item) => readTaskItem(item, reading)),
    );
  const listItems = items.map((item) => {
    const blocks = readBlocks(childrenOf(item), reading);
    // A list item opens with a paragraph; an empty one writes nothing.
    if (blocks[0]?.type !== "paragraph") blocks.unshift({ type: "paragraph" });
    return node("listItem", withProps({}, rest(item[1])), blocks);
  });
  if (tag === "ul") return node("bulletList", withProps(spacing, rest(props)), listItems);
  const start = Number(props.start ?? 1);
  return node(
    "orderedList",
    withProps(start === 1 ? spacing : { ...spacing, start }, rest(props, "start")),
    listItems,
  );
}

function readTaskItem(item: ElementNode, reading: Reading): JSONContent {
  let checked = false;
  // The checkbox opens the item's first paragraph, or the item itself in a tight list.
  const strip = (content: AstNode[]): AstNode[] => {
    const [box, next, ...after] = content;
    if (box === undefined || !isCheckbox(box)) return content;
    checked = box[1][":checked"] === "true" || box[1].checked === true;
    if (next === undefined) return after;
    return isText(next) ? [next.replace(/^\s+/, ""), ...after] : [next, ...after];
  };
  const [first, ...others] = childrenOf(item);
  let content: AstNode[];
  if (first !== undefined && isElement(first) && first[0] === "p") {
    const paragraph: ElementNode = [first[0], first[1], ...strip(childrenOf(first))];
    content = [paragraph, ...others];
  } else content = strip(childrenOf(item));
  const blocks = readBlocks(content, reading);
  if (blocks[0]?.type !== "paragraph") blocks.unshift({ type: "paragraph" });
  return node(
    "taskItem",
    withProps({ checked }, rest(withoutClass(item[1], "task-list-item"))),
    blocks,
  );
}

function readTable(props: Props, children: AstNode[], reading: Reading): JSONContent {
  const rows = children
    .filter(isElement)
    .flatMap((section) =>
      section[0] === "tr" ? [section] : childrenOf(section).filter(isElement),
    );
  return node(
    "table",
    withProps({}, rest(props)),
    rows.map((row) =>
      node(
        "tableRow",
        withProps({}, rest(row[1])),
        childrenOf(row)
          .filter(isElement)
          .map((cell) =>
            node(cell[0] === "th" ? "tableHeader" : "tableCell", withProps({}, rest(cell[1])), [
              node("paragraph", {}, readInline(childrenOf(cell), [], reading)),
            ]),
          ),
      ),
    ),
  );
}

// comark-critic's classes: a `del` without one is `~~strikethrough~~`.
const critics = new Map([
  ["ins", { className: "ccm-ins", type: "criticInsertion" }],
  ["del", { className: "ccm-del", type: "criticDeletion" }],
  ["mark", { className: "ccm-mark", type: "criticHighlight" }],
]);
const COMMENT = "ccm-comment";

function criticMark([tag, props]: ElementNode) {
  const critic = critics.get(tag);
  if (!critic || !classes(props).includes(critic.className)) return;
  return { className: critic.className, mark: { type: critic.type } satisfies Mark };
}

function readInline(children: AstNode[], active: Mark[], reading: Reading): JSONContent[] {
  const out: JSONContent[] = [];
  const marked = (json: JSONContent): JSONContent =>
    active.length ? { ...json, marks: active } : json;
  for (const child of children) {
    if (isText(child)) {
      // A soft break stays a line break: a callout's title is its first line.
      if (child) out.push(marked({ type: "text", text: child }));
      continue;
    }
    if (!isElement(child)) {
      // A comment inside a paragraph has no node to live in.
      reading.lossy = true;
      continue;
    }
    const [tag, props] = child;
    const content = childrenOf(child);
    const critic = criticMark(child);
    const mark = marks.get(tag);
    if (critic) {
      if (rest(withoutClass(props, critic.className))) reading.lossy = true;
      out.push(...readInline(content, [...active, critic.mark], reading));
    } else if (tag === SUBSTITUTION) {
      const [removed, added] = content.filter(isElement);
      const half = (element: ElementNode | undefined, type: string): JSONContent[] =>
        element
          ? readInline(
              childrenOf(element),
              [...active, { type, attrs: { substitution: true } }],
              reading,
            )
          : [];
      out.push(...half(removed, "criticDeletion"), ...half(added, "criticInsertion"));
    } else if (tag === "span" && classes(props).includes(COMMENT)) {
      if (rest(withoutClass(props, COMMENT))) reading.lossy = true;
      out.push(marked(node("criticComment", {}, readInline(content, [], reading))));
    } else if (tag.startsWith(REFERENCE))
      out.push(marked(node("footnoteReference", { label: tag.slice(REFERENCE.length) })));
    else if (tag === NOTE)
      out.push(marked(node("inlineFootnote", {}, readInline(content, [], reading))));
    // A mark needs text to sit on, so `:strong{icon="x"}` with none is a component.
    else if (mark && content.length && !(tag === "code" && !content.every(isText))) {
      const attrs =
        mark === "link"
          ? withProps(
              { href: props.href ?? null, title: props.title ?? null },
              rest(props, "href", "title"),
            )
          : withProps({}, rest(props));
      const next: Mark = Object.keys(attrs).length ? { type: mark, attrs } : { type: mark };
      out.push(...readInline(content, [...active, next], reading));
    } else if (tag === "br") out.push(marked(node("hardBreak", withProps({}, rest(props)))));
    else if (tag === "img")
      out.push(
        marked(
          node(
            "image",
            withProps(
              { src: props.src ?? null, alt: props.alt ?? null, title: props.title ?? null },
              rest(props, "src", "alt", "title"),
            ),
          ),
        ),
      );
    else
      out.push(
        marked(
          node(
            "comarkInline",
            withProps({ name: tag }, rest(props)),
            readInline(content, [], reading),
          ),
        ),
      );
  }
  return out;
}

// Tiptap types attributes as `any`; the codec wrote `props` as a plain object or left it out.
const propsOf = (attrs: JSONContent["attrs"]): Props => attrs?.props ?? {};
const plainText = (content: JSONContent[] = []) =>
  content.map((child) => child.text ?? "").join("");

function writeBlocks(content: JSONContent[] = []): AstNode[] {
  return content.flatMap(writeBlock);
}

/** A list item's blocks, its first paragraph unwrapped the way Comark reads a tight list, which it writes tight. */
function itemBlocks(content: JSONContent[] = [], loose = false): AstNode[] {
  const blocks = writeBlocks(content);
  const [first, ...after] = blocks;
  if (!loose && isElement(first) && first[0] === "p" && !Object.keys(first[1]).length)
    return [...childrenOf(first), ...after];
  return blocks;
}

function writeItems(content: JSONContent[] = [], loose = false): AstNode[] {
  return content.map((item, index) => {
    const li: ElementNode = ["li", propsOf(item.attrs), ...itemBlocks(item.content, loose)];
    const handler = item.type === "taskItem" ? task(Boolean(item.attrs?.checked)) : undefined;
    if (!handler && !loose) return li;
    return own(li, async (node, state, parent) => {
      const written = await (handler ?? state.handlers.li)(node, state, parent);
      return loose && index < content.length - 1 ? `${written}\n` : written;
    });
  });
}

function writeBlock(json: JSONContent): AstNode[] {
  const props = propsOf(json.attrs);
  const attrs = json.attrs ?? {};
  switch (json.type) {
    case "paragraph":
      // Markdown has no empty paragraph.
      return json.content?.length ? [["p", props, ...writeInline(json.content)]] : [];
    case "heading":
      return [[`h${Number(attrs.level ?? 1)}`, props, ...writeInline(json.content)]];
    case "blockquote":
      return [["blockquote", props, ...writeBlocks(json.content)]];
    case "horizontalRule":
      return [["hr", props]];
    case "codeBlock": {
      const language = scalar(attrs.language) || undefined;
      const code = plainText(json.content);
      const pre: ElementNode = [
        "pre",
        language ? { ...props, language } : props,
        ["code", language ? { class: `language-${language}` } : {}, code],
      ];
      return [code.trimEnd() === code ? pre : own(pre, trailingLines)];
    }
    case "bulletList":
      return [["ul", props, ...writeItems(json.content, attrs.loose === true)]];
    case "orderedList": {
      const start = Number(attrs.start ?? 1);
      return [
        [
          "ol",
          start === 1 ? props : { ...props, start },
          ...writeItems(json.content, attrs.loose === true),
        ],
      ];
    }
    case "listItem":
      return [["li", props, ...itemBlocks(json.content)]];
    case "taskList":
      return [
        [
          "ul",
          withClass(props, "contains-task-list"),
          ...writeItems(json.content, attrs.loose === true),
        ],
      ];
    case "taskItem":
      return [own(["li", props, ...itemBlocks(json.content)], task(Boolean(attrs.checked)))];
    case "table":
      return [writeTable(json, props)];
    case "comarkBlock": {
      const [only, ...more] = json.content ?? [];
      // The reader wraps raw HTML's inline content, such as the text after a `<summary>`, in a paragraph. Comark
      // writes a paragraph in HTML between blank lines, which would read back as one.
      if (isHtml(props) && only?.type === "paragraph" && !more.length && !only.attrs)
        return [[String(attrs.name), props, ...writeInline(only.content)]];
      const children = (json.content ?? []).flatMap((child): AstNode[] =>
        child.type === "comarkSlot"
          ? [
              [
                "template",
                { ...propsOf(child.attrs), name: child.attrs?.name },
                ...writeBlocks(child.content),
              ],
            ]
          : writeBlock(child),
      );
      const name = String(attrs.name);
      return [isHtml(props) ? [name, props, ...children] : blockNode(name, props, children)];
    }
    case "footnoteDefinition": {
      const label = scalar(attrs.label) ?? "";
      return [own(["footnote", {}, ...writeBlocks(json.content)], footnoteDefinition(label))];
    }
    case "definitionList":
      return [
        own(
          [
            "dl",
            props,
            ...(json.content ?? []).map((item): ElementNode =>
              item.type === "definitionTerm"
                ? ["dt", propsOf(item.attrs), ...writeInline(item.content)]
                : ["dd", propsOf(item.attrs), ...writeBlocks(item.content)],
            ),
          ],
          definitionList,
        ),
      ];
    case "comarkComment":
      return [[null, {}, scalar(attrs.text) ?? ""]];
    default:
      return [];
  }
}

function writeTable(json: JSONContent, props: Props): ElementNode {
  const rows = json.content ?? [];
  const isHeader = (row: JSONContent) =>
    row.content?.every((cell) => cell.type === "tableHeader") ?? false;
  // A Markdown table always has a header row.
  const firstBody = rows.findIndex((row) => !isHeader(row));
  const split = firstBody === -1 ? rows.length : Math.max(1, firstBody);
  const row =
    (tag: "th" | "td") =>
    (json: JSONContent): ElementNode => [
      "tr",
      propsOf(json.attrs),
      ...(json.content ?? []).map((cell): ElementNode => [
        tag,
        propsOf(cell.attrs),
        // A Markdown cell holds one line.
        ...(cell.content ?? []).flatMap((paragraph, index): AstNode[] => [
          ...(index ? [["br", {}] satisfies ElementNode] : []),
          ...writeInline(paragraph.content),
        ]),
      ]),
    ];
  const body = rows.slice(split).map(row("td"));
  const thead: ElementNode = ["thead", {}, ...rows.slice(0, split).map(row("th"))];
  return [
    "table",
    props,
    thead,
    ...(body.length ? [["tbody", {}, ...body] satisfies ElementNode] : []),
  ];
}

const sameMark = (a: Mark, b: Mark) =>
  a.type === b.type &&
  // Text that shares a ProseMirror mark shares its attributes, so most pairs are the same object.
  (a.attrs === b.attrs || JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {}));

const criticDelimiters = new Map<string, [open: string, close: string]>([
  ["criticInsertion", ["{++", "++}"]],
  ["criticDeletion", ["{--", "--}"]],
  ["criticHighlight", ["{==", "==}"]],
]);

function writeMark(mark: Mark, children: AstNode[]): ElementNode {
  const delimiters = criticDelimiters.get(mark.type);
  if (delimiters) {
    // Tagged for `pairSubstitutions`, which writes the two halves of a substitution as one.
    const half = mark.attrs?.substitution ? mark.type : "critic";
    return own([half, {}, ...children], between(...delimiters));
  }
  const props = propsOf(mark.attrs);
  if (mark.type !== "link") return [markTags.get(mark.type) ?? "span", props, ...children];
  const href = scalar(mark.attrs?.href);
  const title = scalar(mark.attrs?.title);
  const link: Props = { ...props, href };
  if (title) link.title = title;
  return ["a", link, ...children];
}

// Adjacent text joins into one node, as Comark's parser would have read it.
function append(children: AstNode[], child: AstNode) {
  const last = children.at(-1);
  if (last !== undefined && isText(last) && isText(child))
    children[children.length - 1] = last + child;
  else children.push(child);
}

function writeInline(content: JSONContent[] = []): AstNode[] {
  // The marks open around the current text, outermost first, each with the children written inside it so far.
  const open: Array<{ mark: Mark; children: AstNode[] }> = [];
  const root: AstNode[] = [];
  const close = (depth: number) => {
    for (let frame = open.pop(); frame; frame = open.length > depth ? open.pop() : undefined)
      append(open.at(-1)?.children ?? root, writeMark(frame.mark, frame.children));
  };
  for (const json of content) {
    // ProseMirror orders marks by schema rank. Code must wrap only text in Markdown, so formatting goes outside it
    // even when the schema ranks code before italic, and a suggested change wraps the formatting it changes.
    const active: Mark[] = [...(json.marks ?? [])].sort(
      (left, right) => markOrder(left) - markOrder(right),
    );
    const same = (index: number) => {
      const frame = open[index];
      const mark = active[index];
      return frame !== undefined && mark !== undefined && sameMark(frame.mark, mark);
    };
    let keep = 0;
    while (same(keep)) keep++;
    if (open.length > keep) close(keep);
    for (const mark of active.slice(keep)) open.push({ mark, children: [] });
    for (const child of writeLeaf(json)) append(open.at(-1)?.children ?? root, child);
  }
  if (open.length) close(0);
  return pairSubstitutions(root);
}

const markOrder = (mark: Mark) =>
  criticDelimiters.has(mark.type) ? -1 : mark.type === "code" ? 1 : 0;

/** Joins a deletion and the insertion right after it, both from one `{~~old~>new~~}`, back into one. */
function pairSubstitutions(children: AstNode[]): AstNode[] {
  const out: AstNode[] = [];
  for (const child of children) {
    const last = out.at(-1);
    if (
      isElement(child) &&
      child[0] === "criticInsertion" &&
      last !== undefined &&
      isElement(last) &&
      last[0] === "criticDeletion"
    )
      out[out.length - 1] = own([SUBSTITUTION, {}, last, child], substitution);
    else out.push(child);
  }
  return out;
}

function writeLeaf(json: JSONContent): AstNode[] {
  const props = propsOf(json.attrs);
  const attrs = json.attrs ?? {};
  if (json.type === "text") return json.text ? [json.text] : [];
  if (json.type === "hardBreak") return [["br", props]];
  if (json.type === "image") {
    const image: Props = { ...props, src: attrs.src };
    if (attrs.alt) image.alt = attrs.alt;
    if (attrs.title) image.title = attrs.title;
    return [["img", image]];
  }
  if (json.type === "comarkInline") {
    const component: ElementNode = [String(attrs.name), props, ...writeInline(json.content)];
    // An empty link is Markdown's own `[](url)`, which Comark writes itself.
    const link = attrs.name === "a" && "href" in props && !json.content?.length;
    return [isHtml(props) || link ? component : own(component, inlineComponent)];
  }
  if (json.type === "footnoteReference")
    return [own(["footnote", {}], footnoteReference(scalar(attrs.label) ?? ""))];
  if (json.type === "inlineFootnote")
    return [own(["footnote", {}, ...writeInline(json.content)], between("^[", "]"))];
  if (json.type === "criticComment")
    return [own(["span", {}, ...writeInline(json.content)], between("{>>", "<<}"))];
  return [];
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a))
    return (
      Array.isArray(b) && a.length === b.length && a.every((value, index) => equal(value, b[index]))
    );
  if (!(a instanceof Object) || !(b instanceof Object) || Array.isArray(b)) return false;
  // A key set to `undefined` counts as missing.
  let unmatched = 0;
  for (const value of Object.values(b)) if (value !== undefined) unmatched++;
  for (const [key, value] of Object.entries(a)) {
    if (value === undefined) continue;
    if (!Object.hasOwn(b, key) || !equal(value, Reflect.get(b, key))) return false;
    unmatched--;
  }
  return unmatched === 0;
}

export interface EditorDocument {
  /** The document as Tiptap JSON, for `setContent` or a collaborative room. */
  doc: JSONContent;
  /** The front matter, which stays outside the editor. A collaborative room keeps it beside the body, in its fields. */
  frontmatter: Record<string, unknown>;
  /** The Markdown holds something the editor can't keep, so writing it back would change more than the edit. */
  lossy: boolean;
}

const isParagraph = (node: AstNode | undefined): node is ElementNode =>
  isElement(node) && node[0] === "p";

/**
 * Whether a page shows this list item's text as a paragraph. Comark unwraps the first paragraph of a tight item, and
 * then the only paragraph of any item, except inside a raw `<p>`.
 */
function opensWithParagraph(item: AstNode, inParagraph: boolean) {
  if (!isElement(item)) return false;
  const tight = TIGHT in item[1];
  delete item[1][TIGHT];
  let content = childrenOf(item);
  const [first, ...after] = content;
  if (tight && isParagraph(first) && !Object.keys(first[1]).length)
    content = [...childrenOf(first), ...after];
  if (!inParagraph) {
    const [only, ...more] = content.filter((child) => !isText(child) || child.trim());
    if (isParagraph(only) && !more.length) content = childrenOf(only);
  }
  return isParagraph(content[0]);
}

/** Finds the lists a page shows with paragraphs, and takes the marks off their items. */
function findLooseLists(nodes: AstNode[], loose: Set<Props>, inParagraph = false) {
  for (const node of nodes) {
    if (!isElement(node)) continue;
    const [tag, props] = node;
    const children = childrenOf(node);
    // Every item, not the first that matches, since each one's mark comes off.
    if (
      (tag === "ul" || tag === "ol") &&
      children.filter((item) => opensWithParagraph(item, inParagraph)).length
    )
      loose.add(props);
    findLooseLists(children, loose, inParagraph || tag === "p");
  }
}

/** Reads Markdown into the editor's document, as a page that parses it with `page` reads it. */
export async function fromMarkdown(
  markdown: string,
  page: PageParser = {},
): Promise<EditorDocument> {
  return (await read(markdown, page)).document;
}

async function read(markdown: string, page: PageParser) {
  const tree = await parserFor(page)(markdown);
  const reading: Reading = { lossy: tree.meta.hasLinkDefinitions === true, looseLists: new Set() };
  findLooseLists(tree.nodes, reading.looseLists);
  const content = readBlocks(tree.nodes, reading);
  const document: EditorDocument = {
    doc: { type: "doc", content: content.length ? content : [{ type: "paragraph" }] },
    frontmatter: tree.frontmatter ?? {},
    lossy: reading.lossy,
  };
  return { document, blocks: blocksOf(markdown, blockStartsOf(tree)) };
}

interface WrittenBlock {
  /** The block's lines. */
  text: string;
  /** The same lines with the blank ones that follow, up to the next block. */
  spaced: string;
}

function blocksOf(markdown: string, starts: number[]): WrittenBlock[] {
  const lines = markdown.split("\n");
  return starts.map((start, index) => {
    const spaced = lines.slice(start, starts[index + 1]).join("\n");
    return { text: spaced.trimEnd(), spaced };
  });
}

/**
 * `written` with the blocks an edit left alone as `previous` wrote them. A block is one at the top level of the
 * document, and it counts as left alone when the editor writes it the same before and after.
 */
async function keepWritten(previous: string, written: string, page: PageParser): Promise<string> {
  const frontmatter = readFrontmatter(previous);
  if (frontmatter.kind === "lost") return written;
  const body = frontmatter.kind === "kept" ? frontmatter.body : previous;
  const source = await read(body, page);
  if (source.document.lossy) return written;
  const canonical = await toMarkdown(source.document.doc);
  const normal = canonical === body ? source : await read(canonical, page);
  if (normal.blocks.length !== source.blocks.length) return written;
  const next = written === canonical ? normal : await read(written, page);
  // Where each block text is in `normal`, last first, so the next one to use is at the end.
  const places = new Map<string, number[]>();
  for (const [index, { text }] of [...normal.blocks.entries()].reverse()) {
    const at = places.get(text);
    if (at) at.push(index);
    else places.set(text, [index]);
  }
  let from = 0;
  let last = -1;
  // What is written so far. Only its end changes, so that part stays apart: a trim copies the string it runs on.
  let kept = "";
  let end = "";
  const add = (text: string) => {
    if (text.trim()) {
      kept += end;
      end = text;
    } else end += text;
  };
  // Ends what is written in the blank line a block needs before it.
  const separate = () => {
    if (end !== "" && !end.endsWith("\n\n")) end = `${end.trimEnd()}\n\n`;
  };
  for (const block of next.blocks) {
    const indexes = places.get(block.text);
    while (indexes?.length && indexes.at(-1)! < from) indexes.pop();
    const at = indexes?.pop();
    if (at === undefined) {
      separate();
      add(`${block.text}\n\n`);
      last = -1;
      continue;
    }
    // After the block that came before it in `previous` too, the lines between the two stay as they were.
    if (last === -1 || at !== last + 1) separate();
    add(`${source.blocks[at]!.spaced}\n`);
    from = at + 1;
    last = at;
  }
  kept = (kept + end).trim();
  const markdown = kept ? `${kept}\n` : "";
  if (markdown === written) return written;
  const again = markdown === body ? source : await read(markdown, page);
  if (again.document.lossy || !equal(again.document.doc, next.document.doc)) return written;
  return (await samePage(written, markdown, page)) ? markdown : written;
}

export interface WriteOptions {
  frontmatter?: Record<string, unknown>;
  /**
   * The Markdown the document was read from. The blocks an edit left alone are written as it has them, so a save
   * changes only the lines of the blocks that changed.
   */
  previous?: string;
  /** How the page parses Markdown, to read `previous` as `fromMarkdown()` did. */
  page?: PageParser;
}

async function writeNodes(nodes: AstNode[]): Promise<string> {
  const markdown = await renderMarkdown({ nodes, frontmatter: {}, meta: {} }, writeOptions);
  // Two rules at the start of a body can enclose what looks like YAML when the file reopens.
  if (markdown.startsWith("---\n") && markdown.includes("\n---"))
    return `***${markdown.slice(3).trimEnd()}\n`;
  return markdown.trim() ? `${markdown.trimEnd()}\n` : "";
}

interface EditorBlock {
  child: DocumentNode;
  tag: string | null | undefined;
  /** Its Markdown, once written. */
  text?: string;
  node?: AstNode;
}

// How each top-level block was written. ProseMirror keeps the nodes an edit leaves alone, so a save writes only the
// blocks that changed.
const writtenBlocks = new WeakMap<DocumentNode, EditorBlock>();

const isList = (block: EditorBlock | undefined) => block?.tag === "ul" || block?.tag === "ol";

/** `toMarkdown()` for the document an editor holds, which writes again only the blocks that changed since the last. */
export async function writeDocument(
  doc: DocumentNode,
  frontmatter: Record<string, unknown>,
): Promise<string> {
  const blocks = doc.children.flatMap((child): EditorBlock[] => {
    const known = writtenBlocks.get(child);
    if (known) return [known];
    return writeBlock(child.toJSON()).map((node) => ({
      child,
      node,
      tag: isText(node) ? undefined : node[0],
    }));
  });
  const nodes = blocks.flatMap((block, at): AstNode[] => {
    const { child, node, tag, text } = block;
    // A list next to another one changes its marker, so what it writes depends on more than itself.
    if (isList(block) && (isList(blocks[at - 1]) || isList(blocks[at + 1])))
      return node === undefined ? writeBlock(child.toJSON()) : [node];
    if (text !== undefined) return [verbatim(text)];
    if (!isElement(node)) return node === undefined ? [] : [node];
    return [record(node, (written) => writtenBlocks.set(child, { child, tag, text: written }))];
  });
  return withFrontmatter(await writeNodes(nodes), frontmatter);
}

/** Writes the editor's document, such as `editor.getJSON()`, back to Markdown. */
export async function toMarkdown(doc: JSONContent, options: WriteOptions = {}): Promise<string> {
  const written = await writeNodes(writeBlocks(doc.content));
  return withFrontmatter(
    options.previous === undefined
      ? written
      : await keepWritten(options.previous, written, options.page ?? {}),
    options.frontmatter,
  );
}

/** A Markdown file as a collaborative room holds it: the body the editor shows, and the frontmatter beside it. */
export interface SplitMarkdown {
  body: string;
  fields: Record<string, unknown>;
}

type Frontmatter =
  | { kind: "none" }
  | ({ kind: "kept" } & SplitMarkdown)
  | {
      kind: "lost";
      problem: string;
      /** The text below a block Comark can't parse. */ body?: string;
    };

/** Finds the frontmatter block where Comark does, and says why a save wouldn't write it back. */
export function readFrontmatter(markdown: string): Frontmatter {
  if (!markdown.startsWith("---") || !markdown.includes("\n---")) return { kind: "none" };
  let read: ReturnType<typeof parseFrontmatter>;
  try {
    read = parseFrontmatter(markdown);
  } catch (error) {
    const reason = String(error instanceof Error && "reason" in error ? error.reason : error);
    return {
      kind: "lost",
      problem: `The frontmatter isn't valid YAML (${reason}); fix it to edit the document.`,
      body: markdown.slice(markdown.indexOf("\n---") + 4).replace(/^(?:\r?\n)+/, ""),
    };
  }
  const { data, frontmatterText: yaml } = read;
  // Comark types the parsed YAML as a mapping, but plain text parses to a string and a list to an array.
  const value: unknown = data;
  if (!(value instanceof Object) || Array.isArray(value))
    return {
      kind: "lost",
      problem: `The frontmatter is a YAML ${Array.isArray(value) ? "list" : "scalar"}, which a save would rewrite; turn it into \`key: value\` lines to edit the document.`,
    };
  const comments = hasComment(yaml, value);
  if (!Object.keys(data).length)
    return {
      kind: "lost",
      problem: comments
        ? "The frontmatter holds only YAML comments, which a save would drop; delete them or move them into the text to edit the document."
        : "The frontmatter block is empty, so a save wouldn't write it back; delete its `---` lines or add a `key: value` line to edit the document.",
    };
  if (comments)
    return {
      kind: "lost",
      problem:
        "The frontmatter has YAML comments, which a save would drop; delete them or move them into the text to edit the document.",
    };
  // Y.Map.toJSON() and Yjs update decoding assign to plain objects, whose __proto__ setter drops this key.
  if (hasProtoKey(data))
    return {
      kind: "lost",
      problem:
        "The frontmatter has a `__proto__` key, which the room's fields would drop on save; rename it to edit the document.",
    };
  return { kind: "kept", body: read.content.replace(/^(?:\r?\n)+/, ""), fields: data };
}

function hasProtoKey(value: unknown, seen = new Set<object>()): boolean {
  if (!(value instanceof Object) || seen.has(value)) return false;
  seen.add(value);
  return (
    Object.hasOwn(value, "__proto__") ||
    Object.values(value).some((child) => hasProtoKey(child, seen))
  );
}

/**
 * Whether the YAML, which parses to `value`, has a comment. A `#` after a space may sit inside a quoted value, so each
 * candidate counts only when cutting the line there leaves the same data.
 */
function hasComment(yaml: string, value: unknown): boolean {
  if (!yaml.includes("#")) return false;
  const data = (text: string) => parseFrontmatter(`---\n${text}\n---\n`).data;
  // Tagging every candidate at once finds the ones inside a value with one parse: their tags show up in the data.
  const hashes = /(?:^|[^\S\n])#/gm;
  const tag = (index: number) => `\uE000${index}\uE000`;
  let count = 0;
  const tagged = yaml.replace(hashes, (match) => match + tag(count++));
  if (!count) return false;
  let values = "";
  let original = "";
  try {
    // YAML escapes can decode to a tag already present before tagging.
    original = JSON.stringify(value);
    values = JSON.stringify(data(tagged));
  } catch {
    // Then every candidate is checked below.
  }
  return [...yaml.matchAll(hashes)].some(({ index }, at) => {
    if (values.includes(tag(at)) && !original.includes(tag(at))) return false;
    const end = yaml.indexOf("\n", index + 1);
    try {
      return equal(data(yaml.slice(0, index) + (end === -1 ? "" : yaml.slice(end))), value);
    } catch {
      return false;
    }
  });
}

/** Writes the frontmatter above the body. Comark's own writer leaves out the `---` lines when the body is empty. */
export function withFrontmatter(body: string, frontmatter: Record<string, unknown> = {}): string {
  if (!Object.keys(frontmatter).length) return body;
  return `---\n${renderFrontmatter(frontmatter, "")}\n---\n${body ? `\n${body}` : ""}`;
}

export type MarkdownCheck =
  | {
      editable: true;
      /** The Markdown as the editor writes it, which the first save produces. */ markdown: string;
    }
  | {
      editable: false;
      /** Why, when it's the frontmatter the editor can't keep. */ reason?: string;
    };

/**
 * Whether the editor can open this Markdown and save it without changing what readers see. Pass how the page parses
 * it, so syntax only its plugins read, such as footnote definitions, counts too, and the page's tree before and after a
 * save must match.
 */
export async function checkMarkdown(
  markdown: string,
  page: PageParser = {},
): Promise<MarkdownCheck> {
  return checkRead(markdown, page, () => fromMarkdown(markdown, page));
}

/** Reads Markdown and checks it, for an editor that shows it either way. */
export async function openMarkdown(
  markdown: string,
  page: PageParser,
): Promise<{ read: EditorDocument; check: MarkdownCheck }> {
  const read = await fromMarkdown(markdown, page);
  return { read, check: await checkRead(markdown, page, () => read) };
}

async function checkRead(
  markdown: string,
  page: PageParser,
  read: () => EditorDocument | Promise<EditorDocument>,
): Promise<MarkdownCheck> {
  const frontmatter = readFrontmatter(markdown);
  if (frontmatter.kind === "lost") return { editable: false, reason: frontmatter.problem };
  const first = await read();
  if (first.lossy) return { editable: false };
  const written = await toMarkdown(first.doc, first);
  // The same text reads the same.
  if (written === markdown) return { editable: true, markdown };
  const again = await fromMarkdown(written, page);
  if (again.lossy || !equal(first.doc, again.doc) || !equal(first.frontmatter, again.frontmatter))
    return { editable: false };
  return (await samePage(markdown, written, page))
    ? { editable: true, markdown: written }
    : { editable: false };
}

/** Whether the page reads the same tree from both, when it parses with more than the editor's own syntax. */
async function samePage(before: string, after: string, page: PageParser): Promise<boolean> {
  if (!page.plugins?.length && page.registerDefaultPlugins !== false) return true;
  return equal(...(await Promise.all([readPage(before, page), readPage(after, page)])));
}

/**
 * The page's tree, with the key that plugins such as comark-tabs derive their ids from, a hash of the source, masked:
 * any rewrite changes it, and readers don't see it.
 */
async function readPage(markdown: string, { plugins = [], registerDefaultPlugins }: PageParser) {
  let key: string | undefined;
  const sourceKey = defineComarkPlugin(() => ({
    name: "editor-source-key",
    // After the frontmatter plugin's `pre` takes the frontmatter off, as the plugins that derive ids read it.
    post(state) {
      key ??= hash(state.markdown);
    },
  }));
  const tree = await parseMarkdown(markdown, {
    registerDefaultPlugins,
    plugins: [sourceKey(), ...plugins],
  });
  // Property tooltip IDs identify rendered occurrences, not document content. Canonicalize only
  // paired IDs inside generated date rows, preserving their reference relationships for comparison.
  let tooltip = 0;
  const normalize = (nodes: AstNode[], properties = false) => {
    for (const node of nodes) {
      if (!isElement(node)) continue;
      const inProperties = properties || node[0] === "properties";
      if (inProperties && node[0] === "time" && node[1].class === "ctm") {
        const id = node[1]["aria-describedby"];
        const tip = node
          .slice(2)
          .find(
            (child) =>
              Array.isArray(child) &&
              child[0] === "span" &&
              child[1].class === "ctm-tip" &&
              child[1].role === "tooltip" &&
              child[1].id === id,
          );
        if (typeof id === "string" && id.startsWith("cfm-") && Array.isArray(tip)) {
          const canonical = `cfm-tooltip-${tooltip++}`;
          node[1]["aria-describedby"] = canonical;
          tip[1].id = canonical;
        }
      }
      normalize(childrenOf(node), inProperties);
    }
  };
  normalize(tree.nodes);
  const read = JSON.stringify(
    { nodes: tree.nodes, frontmatter: tree.frontmatter },
    (_, value: unknown) => (key && typeof value === "string" ? value.replaceAll(key, "#") : value),
  );
  // SAFETY: JSON.parse returns what JSON.stringify wrote, a tree of plain values.
  return JSON.parse(read) as unknown;
}
