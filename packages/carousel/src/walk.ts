import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import { text, clip } from "../../../shared/text.ts";
import { isElement } from "../../../shared/nodes.ts";
import { type Data } from "../../../shared/props.ts";

export type Issue = { rule: `comark/carousel/${string}`; message: string };

export interface Walk {
  data: Data;
  issues: Issue[];
  carousels: number;
  galleries: number;
  strays: number;
}

const KINDS = new Map([
  ["p", "paragraph"],
  ["pre", "code block"],
  ["img", "image"],
  ["blockquote", "quote"],
  ["ul", "list"],
  ["ol", "list"],
  ["table", "table"],
]);

export function describe(node: Node) {
  if (!Array.isArray(node)) return `the text "${clip(node)}"`;
  if (!isElement(node)) return "a comment";
  const [tag, attrs] = node;
  const kind = KINDS.get(tag) ?? (/^h[1-6]$/.test(tag) ? "heading" : `::${tag} block`);
  const words = clip(tag === "img" ? text(attrs.alt) : textContent(node));
  return `the ${kind}${words ? ` "${words}"` : ""}`;
}

export const unknownProps = (attrs: ElementNode[1], props: string[]) =>
  Object.keys(attrs)
    .map((key) => key.replace(/^:/, ""))
    .filter((prop) => !props.includes(prop));
