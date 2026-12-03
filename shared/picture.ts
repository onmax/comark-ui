import type { ElementNode, Node } from "comark";
import { childrenOf, isElement } from "./nodes.ts";

// Comments are arrays with a null tag and render nothing, so they aren't content.
export const isContent = (node: Node) =>
  Array.isArray(node) ? node[0] !== null : node.trim() !== "";

export const only = (node: ElementNode) => {
  const content = childrenOf(node).filter(isContent);
  return content.length === 1 ? content[0] : undefined;
};

/** An image, or a link around nothing but an image. */
export const isPicture = (node: Node | undefined): node is ElementNode =>
  isElement(node) &&
  !node[1].$?.html &&
  (node[0] === "img" || (node[0] === "a" && isElement(only(node)) && only(node)?.[0] === "img"));

/** The `img` of a picture. */
export const imageOf = (picture: ElementNode): ElementNode =>
  picture[0] === "img" ? picture : (only(picture) as ElementNode);

// A paragraph's lines: a soft break is a "\n" in a text node, a hard one a `br`. Space around a line is dropped.
function lines(nodes: Node[]): Node[][] {
  const result: Node[][] = [[]];
  for (const node of nodes) {
    if (typeof node === "string") {
      node.split(/\r?\n/).forEach((part, index) => {
        if (index > 0) result.push([]);
        if (part) result.at(-1)?.push(part);
      });
    } else if (isElement(node) && node[0] === "br") result.push([]);
    else result.at(-1)?.push(node);
  }
  return result
    .map((line) => {
      const start = line.findIndex(isContent);
      if (start < 0) return [];
      const content = line.slice(start, line.findLastIndex(isContent) + 1);
      const first = content[0];
      if (typeof first === "string") content[0] = first.trimStart();
      const last = content.at(-1);
      if (typeof last === "string") content[content.length - 1] = last.trimEnd();
      return content;
    })
    .filter((line) => line.length);
}

export interface Captioned {
  picture: ElementNode;
  /** The inline content on the lines after the picture, joined by a space; empty when there are none. */
  caption: Node[];
}

/**
 * Reads a paragraph as pictures that each own the lines that follow them. A line is a picture alone, or text that
 * captions the picture above it. `stray` holds the lines that belong to no picture: text before the first one, and
 * text on a picture's own line.
 */
export function readCaptions(nodes: Node[]): { pictures: Captioned[]; stray: Node[][] } {
  const pictures: Captioned[] = [];
  const stray: Node[][] = [];
  for (const line of lines(nodes)) {
    const [first, ...rest] = line;
    if (isPicture(first)) {
      pictures.push({ picture: first, caption: [] });
      if (rest.length) stray.push(rest);
      continue;
    }
    const current = pictures.at(-1);
    if (!current) stray.push(line);
    else current.caption.push(...(current.caption.length ? [" "] : []), ...line);
  }
  return { pictures, stray };
}
