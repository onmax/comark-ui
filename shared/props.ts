import type { ElementNode } from "comark";
import { resolveAttributes } from "comark/render";

/** What a node's bound props (`:prop="$frontmatter.x"`) read from. */
export type Data = Parameters<typeof resolveAttributes>[1];

/** A parse plugin's `Data`: the document's frontmatter and meta, with no render data and no parent props. */
export const dataOf = (tree: Pick<Data, "frontmatter" | "meta">): Data => ({
  frontmatter: tree.frontmatter,
  meta: tree.meta,
  data: {},
  props: {},
});

/** A node's props, with bound ones read as JSON or from `data`. */
export const propsOf = (node: ElementNode, data: Data) =>
  resolveAttributes(node[1], data, { parseJson: true });
