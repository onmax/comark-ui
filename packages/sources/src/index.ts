import type { ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import { textContent } from "comark/utils";
import { text } from "../../../shared/text.ts";
import { childrenOf, isElement, isContent, walk } from "../../../shared/nodes.ts";
import { report } from "../../../shared/issues.ts";
import { dataOf, later, propsOf } from "../../../shared/props.ts";

export type SourcesMeta = {
  /** One readable sentence per problem with a citation or `::sources`. Empty when there are none. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type Issue = { rule: `comark/sources/${string}`; message: string };

/** What a `::sources` becomes, and all its renderers read. Its children are the numbered list. */
export type SourcesAttributes = { title?: string };

interface Source {
  number: number;
  item: ElementNode;
  title: string;
  /** The ids of the markers that cite it, for its back-links. */
  cited: string[];
}

// Streaming reuses finished blocks. Keep their unnumbered citations and lists so later chunks can link them.
const originals = new WeakMap<ElementNode, ElementNode>();

const sourceId = (number: number) => `cso-${number}`;

/** The source numbers in a marker, such as `2` or `1, 3`, or undefined when it holds anything else. */
function numbersOf(marker: ElementNode) {
  const value = textContent(marker).trim();
  if (!/^\d+(?:\s*,\s*\d+)*$/.test(value)) return;
  return value.split(",").map(Number);
}

/**
 * Turns `:cite[2]` into a numbered link to the second item of the document's `::sources` list, and that list into the
 * sources, each with a link back to where it's cited. Problems are added to `meta.issues`.
 */
export default defineComarkPlugin<void, SourcesMeta>(() => ({
  name: "comark-sources",
  post(state) {
    const { tree } = state;
    const issues: Issue[] = [];
    const sources = new Map<number, Source>();
    const data = dataOf(tree);
    const hasLink = (node: Node): boolean => {
      if (!isElement(node)) return false;
      if (
        (node[0] === "a" || node[0] === "chip") &&
        (later(text(node[1][":href"])) || text(propsOf(node, data).href))
      )
        return true;
      return childrenOf(node).some(hasLink);
    };
    let title = "";
    let lists = 0;
    let first: ElementNode | undefined;
    const readList = (node: ElementNode): ElementNode => {
      const name = `\`::sources\` ${++lists}`;
      for (const key of Object.keys(node[1])) {
        if (key === "$") continue;
        const prop = key.replace(/^:/, "");
        if (prop !== "title" && prop !== "id" && prop !== "class")
          issues.push({
            rule: "comark/sources/unknown-prop",
            message: `${name}: \`${prop}\` isn't a prop of \`::sources\`, so it's ignored. Use \`title\`.`,
          });
      }
      const content = childrenOf(node).filter(isContent);
      const list = content.find(
        (child): child is ElementNode => isElement(child) && child[0] === "ol",
      );
      if (lists > 1)
        issues.push({
          rule: "comark/sources/second-list",
          message: `${name}: a document has one list of sources, and this is a second. Merge it into the first.`,
        });
      else if (!list)
        issues.push({
          rule: "comark/sources/missing-list",
          message: `${name} needs a numbered list of links, such as \`1. [Vite](https://vite.dev)\`.`,
        });
      else {
        title = text(propsOf(node, data).title);
        if (content.length > 1)
          issues.push({
            rule: "comark/sources/content-dropped",
            message: `${name} drops everything but its list. Move the rest outside the block.`,
          });
        for (const [position, item] of childrenOf(list).filter(isElement).entries()) {
          const number = position + 1;
          if (!hasLink(item))
            issues.push({
              rule: "comark/sources/missing-link",
              message: `${name}: source ${number} has no link. Write it as \`[Title](https://...)\`.`,
            });
          sources.set(number, { number, item, title: textContent(item).trim(), cited: [] });
        }
      }
      const placeholder: ElementNode = ["sources", {}];
      first ??= placeholder;
      return placeholder;
    };

    // Copy only the paths we change. Reused blocks still belong to the previous document.
    const prepare = (node: ElementNode): ElementNode => {
      if (node[0] === "sources") return readList(node);
      let copy: ElementNode | undefined;
      // SAFETY: an element node is [tag, attributes, ...children], so its items from index 2 are nodes.
      const nodes = node as Node[];
      for (let index = 2; index < nodes.length; index++) {
        const child = nodes[index];
        if (!isElement(child)) continue;
        const next = prepare(child);
        if (next === child && child[0] !== "cite") continue;
        copy ??= [...node];
        copy[index] = next;
      }
      return copy ?? node;
    };
    walk(tree.nodes, (block) => {
      const original = originals.get(block) ?? block;
      const next = prepare(original);
      if (next !== original) originals.set(next, original);
      return next;
    });

    let markers = 0;
    const cite = (nodes: Node[], start: number) => {
      for (let index = start; index < nodes.length; index++) {
        const node = nodes[index];
        if (!node || !isElement(node)) continue;
        if (node[0] !== "cite") {
          // SAFETY: an element node is [tag, attributes, ...children], so its items from index 2 are nodes.
          cite(node as Node[], 2);
          continue;
        }
        const replace = (output: ElementNode) => {
          if (nodes === tree.nodes) originals.set(output, node);
          nodes[index] = output;
        };
        const name = `\`:cite\` ${++markers}`;
        const numbers = numbersOf(node);
        if (!numbers) {
          issues.push({
            rule: "comark/sources/invalid-cite",
            message: `${name} needs source numbers inside it, such as \`:cite[2]\` or \`:cite[1,3]\`.`,
          });
          // An empty sources block renders nothing but can remember a standalone invalid marker.
          if (nodes === tree.nodes) replace(["sources", {}]);
          else nodes[index] = "";
          continue;
        }
        const links: Node[] = [];
        for (const number of numbers) {
          const source = sources.get(number);
          if (links.length) links.push(", ");
          if (!source) {
            issues.push({
              rule: "comark/sources/unknown-source",
              message: sources.size
                ? `${name} cites source ${number}, but \`::sources\` lists ${sources.size}. Fix the number, or add the source.`
                : `${name} cites source ${number}, but the document has no \`::sources\` list. Add one with the links it cites.`,
            });
            links.push(String(number));
            continue;
          }
          const id = `${sourceId(number)}-cite-${source.cited.length + 1}`;
          source.cited.push(id);
          links.push([
            "a",
            { href: `#${sourceId(number)}`, id, title: source.title },
            String(number),
          ]);
        }
        replace(["sup", { class: "cso-cite" }, "[", ...links, "]"]);
        // A marker sits against the word it follows, though `:cite` needs a space before it to be read.
        const before = nodes[index - 1];
        if (index > 2 && before !== undefined && !Array.isArray(before))
          nodes[index - 1] = before.trimEnd();
      }
    };
    cite(tree.nodes, 0);

    const items: ElementNode[] = [...sources.values()].map(({ number, item, cited }) => [
      "li",
      { id: sourceId(number) },
      ...childrenOf(item),
      ...cited.flatMap((id, n): Node[] => [
        " ",
        [
          "a",
          { href: `#${id}`, class: "cso-back", "aria-label": `Back to citation ${n + 1}` },
          cited.length > 1 ? `↩${n + 1}` : "↩",
        ],
      ]),
    ]);
    if (first && items.length) {
      if (title) first[1] = { title };
      first.push(["ol", {}, ...items]);
    }
    report(tree.meta, issues);
  },
}));
