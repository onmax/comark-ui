import { defineComarkPlugin, type ElementNode, type Node } from "comark";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { rawText } from "../../../shared/text.ts";

export { typesetCss, typesetStylesheet } from "./typeset-css.ts";

/** The node that adds the styles. The plugin adds one at the start of every document. */
export const TYPESET_TAG = "typeset-styles";

const isTypeset = (node: unknown) => Array.isArray(node) && node[0] === TYPESET_TAG;

function pixels(value: unknown) {
  const digits = rawText(value);
  const size = /^\d+$/.test(digits) ? Number(digits) : 0;
  return Number.isSafeInteger(size) ? size : 0;
}

function sizeImage(node: ElementNode): ElementNode {
  const [tag, attrs] = node;
  const width = pixels(attrs.width);
  const height = pixels(attrs.height);
  const style = rawText(attrs.style);
  if (!width || !height || (attrs.style !== undefined && attrs.style !== style)) return node;
  if (style.includes("--_ty-image-w:")) return node;
  return [
    tag,
    {
      ...attrs,
      style: `${style ? `${style};` : ""}--_ty-image-w:${width};--_ty-image-h:${height}`,
    },
    ...childrenOf(node),
  ];
}

/** `nodes` from `start` with their images sized, or `nodes` itself when none is. */
function sizeImages<T extends Node[]>(nodes: T, start = 0): T {
  let sized = nodes;
  for (let index = start; index < nodes.length; index++) {
    const node = nodes[index];
    // A fence holds a span for each token Shiki colored and never an image; a raw HTML `pre` can hold one.
    if (!isElement(node) || (node[0] === "pre" && node[1].$?.html !== 1)) continue;
    // SAFETY: an element node is [tag, attributes, ...children], so its items from index 2 are nodes.
    const next = node[0] === "img" ? sizeImage(node) : sizeImages(node as Node[], 2);
    if (next === node) continue;
    // SAFETY: a copy of the same array.
    if (sized === nodes) sized = nodes.slice() as T;
    sized[index] = next as Node;
  }
  return sized;
}

/**
 * Adds the node that writes the typeset styles at the start of the document. The preset turns it on by default.
 *
 * The node goes first because renderers match a document's blocks by index: at the end, every block a stream adds
 * would replace the `<style>`, and each new stylesheet restyles the whole document. A streaming parse keeps the
 * previous tree's first nodes, so the node may already be there.
 */
export const typeset = defineComarkPlugin(() => ({
  name: "comark-ui-typeset",
  post(state) {
    state.tree.nodes = [
      [TYPESET_TAG, {}],
      ...sizeImages(state.tree.nodes.filter((node) => !isTypeset(node))),
    ];
  },
}));
