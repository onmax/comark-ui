import { defineComarkPlugin, type ElementNode } from "comark";
import { textContent } from "comark/utils";
import { type Issue, report } from "../../../shared/issues.ts";
import { childrenOf, isContent, isElement, walk } from "../../../shared/nodes.ts";
import { imageOf, isPicture, only } from "../../../shared/picture.ts";
import { type Data, dataOf, propsOf } from "../../../shared/props.ts";
import { isString, rawText } from "../../../shared/text.ts";

function part(node: ElementNode) {
  return { node, children: childrenOf(node), text: textContent(node) };
}

function standaloneChild(node: ElementNode): ElementNode | undefined {
  if (node[0] !== "p" && node[0] !== "li") return node;
  const child = only(node);
  if (isElement(child)) return standaloneChild(child);
}

/** Direct children only. A link stands alone in a paragraph or list item, never inside prose or a quote. */
export function readBlock(node: ElementNode) {
  const children = childrenOf(node);
  const elements = children.filter(isElement);
  const headings = elements.filter(([tag]) => /^h[1-6]$/.test(tag)).map(part);
  const paragraphs = elements.filter(([tag]) => tag === "p").map(part);
  const quotes = elements.filter(([tag]) => tag === "blockquote").map(part);
  const lists = elements
    .filter(([tag]) => tag === "ol" || tag === "ul")
    .map((list) => ({
      ...part(list),
      items: childrenOf(list)
        .filter(isElement)
        .filter(([tag]) => tag === "li")
        .map(part),
    }));
  const standalone =
    children.filter((child) => isContent(child) && !(isElement(child) && child[0] === "template"))
      .length === 1;
  const candidates = elements
    .filter(([tag]) => (tag !== "a" && tag !== "img") || standalone)
    .flatMap((element) =>
      element[0] === "ol" || element[0] === "ul"
        ? childrenOf(element).filter(isElement)
        : [element],
    )
    .map(standaloneChild)
    .filter(isElement);
  const links = candidates.flatMap((node) =>
    node[0] === "a" && isString(node[1].href) ? [{ ...part(node), href: node[1].href }] : [],
  );
  const images = candidates.filter(isPicture).map((picture) => {
    const image = imageOf(picture);
    return {
      node: image,
      src: rawText(image[1].src),
      alt: rawText(image[1].alt),
      href: picture[0] === "a" ? rawText(picture[1].href) : undefined,
    };
  });
  const components = (name: string) => elements.filter(([tag]) => tag === name).map(part);
  return { children, headings, paragraphs, quotes, lists, links, images, components };
}

type Block = ReturnType<typeof readBlock>;
export type BlockOptions = Record<
  string,
  (
    block: Block & {
      /** Original attributes, including the colon on bindings. */
      attributes: Readonly<Record<string, unknown>>;
      props: Record<string, unknown>;
      /** What a bound prop reads while parsing: the front matter and meta. */
      data: Data;
      hasSlot: (name: string) => boolean;
      /** Move the contents of a direct child to a named slot. The default slot keeps the rest in order. */
      slot: (name: string, source: ReturnType<typeof part>, unwrap?: boolean) => void;
      /** Give the author a fix in Markdown. The plugin adds the block name and occurrence. */
      issue: (message: string, rule?: string) => void;
    },
  ) => void
>;
type BlockMeta = { issues: string[]; issueRules: Record<string, string> };

/** Map Markdown to a component's rich slots when parsing the page. Keep the editor on the original Markdown. */
export const blocks = defineComarkPlugin<BlockOptions, BlockMeta>((options = {}) => ({
  name: "comark-blocks",
  post({ tree }) {
    const data = dataOf(tree);
    const issues: Issue[] = [];
    const counts = new Map<string, number>();
    walk(tree.nodes, (node) => {
      const tag = node[0];
      if (!Object.hasOwn(options, tag)) return;
      const count = (counts.get(tag) ?? 0) + 1;
      counts.set(tag, count);
      const block = readBlock(node);
      const issue = (message: string, rule = "comark/plugin-issue") =>
        issues.push({
          rule,
          message: `\`::${tag}\` ${count}: ${message}`,
        });
      const slots = new Set<string>();
      const slotIssue = (name: string) =>
        issue(`Use one direct child for the \`${name}\` slot.`, "comark/blocks/duplicate-slot");
      for (const child of block.children) {
        if (!isElement(child) || child[0] !== "template") continue;
        const name = child[1].name;
        if (!isString(name)) continue;
        if (slots.has(name)) slotIssue(name);
        slots.add(name);
      }
      options[tag]!({
        ...block,
        attributes: node[1],
        props: propsOf(node, data),
        data,
        issue,
        hasSlot: (name) => slots.has(name),
        slot(name, part, unwrap = true) {
          const index = block.children.indexOf(part.node);
          if (index < 0 || slots.has(name)) {
            slotIssue(name);
            return;
          }
          slots.add(name);
          block.children[index] = ["template", { name }, ...(unwrap ? part.children : [part.node])];
        },
      });
      node.splice(2, node.length - 2, ...block.children);
    });
    report(tree.meta, issues);
  },
}));
