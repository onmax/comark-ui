import type { ElementNode, Node } from "comark";

// Comark text nodes are strings, elements are arrays, and comments are arrays with a null tag.
export const isElement = (node: ElementNode[number] | undefined): node is ElementNode =>
  Array.isArray(node) && node[0] !== null;

export const childrenOf = ([, , ...rest]: ElementNode): Node[] => rest;

/** Whether a node renders anything: comments render nothing, and neither does blank text. */
export const isContent = (node: Node) =>
  Array.isArray(node) ? node[0] !== null : node.trim() !== "";

/**
 * Visits every element in `nodes` from `start`, in document order. `visit` returns the node to put in the element's
 * place, which isn't visited, `false` to skip the element's children, or nothing to visit its children next.
 */
export function walk(nodes: Node[], visit: (node: ElementNode) => Node | false | void, start = 0) {
  for (let index = start; index < nodes.length; index++) {
    const node = nodes[index];
    if (!isElement(node)) continue;
    const next = visit(node);
    if (next === false) continue;
    if (next !== undefined) nodes[index] = next;
    // SAFETY: an element node is [tag, attributes, ...children], so its items from index 2 are nodes.
    else walk(node as Node[], visit, 2);
  }
}

/**
 * Visits every element in `nodes`, in document order, as `walk` does, for a `visit` that returns any number of nodes to
 * put in the element's place. Those aren't visited.
 */
export function replaceEach(nodes: Node[], visit: (node: ElementNode) => Node[] | void, start = 0) {
  for (let index = start; index < nodes.length; index++) {
    const node = nodes[index];
    if (!isElement(node)) continue;
    const next = visit(node);
    if (next) {
      nodes.splice(index, 1, ...next);
      index += next.length - 1;
    }
    // SAFETY: an element node is [tag, attributes, ...children], so its items from index 2 are nodes.
    else replaceEach(node as Node[], visit, 2);
  }
}

/** Fences in document order. A raw HTML `pre` can itself contain a fence. */
export function codeBlocks(nodes: Node[]) {
  const blocks: ElementNode[] = [];
  walk(nodes, (node) => {
    if (node[0] !== "pre" || node[1].$?.html === 1) return;
    blocks.push(node);
    return false;
  });
  return blocks;
}
