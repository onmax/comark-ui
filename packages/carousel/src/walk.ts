import type { ElementNode, Node } from "comark";
import type { resolveAttributes } from "comark/render";
import { textContent } from "comark/utils";
import { text } from "../../../shared/text.ts";
import { isElement } from "../../../shared/nodes.ts";

export type Issue = { rule: `comark/carousel/${string}`; message: string };

export type Data = Parameters<typeof resolveAttributes>[1];

export interface Walk {
  data: Data;
  issues: Issue[];
  carousels: number;
  galleries: number;
  strays: number;
}

export const clip = (value: string) => {
  const words = value.trim().replace(/\s+/g, " ");
  return words.length > 40 ? `${words.slice(0, 39)}…` : words;
};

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
