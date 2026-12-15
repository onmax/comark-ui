import { defineComarkPlugin, type ElementNode } from "comark";
import { textContent } from "comark/utils";
import { type Issue, report } from "../../../shared/issues.ts";
import { childrenOf, isContent, isElement, walk } from "../../../shared/nodes.ts";
import { dataOf, propsOf } from "../../../shared/props.ts";
import { isString } from "../../../shared/text.ts";

function part(node: ElementNode) {
  return { node, children: childrenOf(node), text: textContent(node) };
}

function linkOf(node: ElementNode): (ReturnType<typeof part> & { href: string }) | undefined {
  if (node[0] === "a" && isString(node[1].href)) return { ...part(node), href: node[1].href };
  if (node[0] !== "p" && node[0] !== "li") return;
  const content = childrenOf(node).filter(isContent);
  if (content.length === 1 && isElement(content[0])) return linkOf(content[0]);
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
  const standalone = children.filter(isContent).length === 1;
  const links = elements
    .filter(([tag]) => tag !== "a" || standalone)
    .flatMap((element) =>
      element[0] === "ol" || element[0] === "ul"
        ? childrenOf(element).filter(isElement)
        : [element],
    )
    .map(linkOf)
    .filter((link) => link !== undefined);
  return { children, headings, paragraphs, quotes, lists, links };
}

type Block = ReturnType<typeof readBlock>;
type BlockOptions = Record<
  string,
  (
    block: Block & {
      props: Record<string, unknown>;
      hasSlot: (name: string) => boolean;
      /** Move the contents of a direct child to a named slot. The default slot keeps the rest in order. */
      slot: (name: string, source: ReturnType<typeof part>) => void;
      /** Give the author a fix in Markdown. The plugin adds the block name and occurrence. */
      issue: (message: string) => void;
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
      const issue = (message: string) =>
        issues.push({
          rule: "comark/plugin-issue",
          message: `\`::${tag}\` ${count}: ${message}`,
        });
      const slots = new Set(
        block.children
          .filter(isElement)
          .filter(([tag]) => tag === "template")
          .map(([, attrs]) => attrs.name),
      );
      options[tag]!({
        ...block,
        props: propsOf(node, data),
        issue,
        hasSlot: (name) => slots.has(name),
        slot(name, part) {
          const index = block.children.indexOf(part.node);
          if (index < 0 || slots.has(name)) {
            issue(`Use one direct child for the \`${name}\` slot.`);
            return;
          }
          slots.add(name);
          block.children[index] = ["template", { name }, ...part.children];
        },
      });
      node.splice(2, node.length - 2, ...block.children);
    });
    report(tree.meta, issues);
  },
}));
