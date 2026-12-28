import type { ElementNode, Node } from "comark";
import type { NodeHandler, RenderMarkdownOptions } from "comark/render";
import { indent } from "comark/utils";
import { childrenOf, isElement } from "../../../../shared/nodes.ts";

// Nodes the codec writes itself, rather than through the handler Comark's writer picks by tag. Keyed by node, so a
// component named like a Markdown element, such as `:comment` or `::table`, still writes as a component.
const handlers = new WeakMap<ElementNode, NodeHandler>();

/** Marks `node` to be written by `handler`. */
export function own(node: ElementNode, handler: NodeHandler): ElementNode {
  handlers.set(node, handler);
  return node;
}

/** Marks `node` to be written as it would be anyway, and passes on the text. */
export function record(node: ElementNode, written: (text: string) => void): ElementNode {
  const handler = handlers.get(node);
  return own(node, async (_, state, parent) => {
    if (handler) handlers.set(node, handler);
    else handlers.delete(node);
    const text = await state.one(node, state, parent);
    written(text);
    return text;
  });
}

/** A node written as `text`. */
export const verbatim = (text: string): ElementNode => own(["verbatim", {}], () => text);

export const writeOptions: RenderMarkdownOptions = {
  headingIds: false,
  // Authors write a component's props on its line; past three, Comark moves them into a YAML block.
  maxInlineAttributes: Number.POSITIVE_INFINITY,
  components: {
    owned: {
      match: (node) => handlers.has(node),
      handler: (node, state, parent) => handlers.get(node)?.(node, state, parent) ?? "",
    },
  },
};

const BLOCK = "comark-editor-block";

/**
 * A block component, `::name`. Written under a placeholder tag so Comark's list-item writer and tag handlers never
 * mistake a component named `a`, `span`, or `table` for an HTML element, and with no parent because authors write
 * nested fences flush.
 */
export function blockComponent(tag: string): NodeHandler {
  return async (node, state) => (await state.handlers.mdc(node, state)).replace(BLOCK, tag);
}

/** An AST node whose tag hides the component name from Comark's HTML tag checks until `blockComponent` writes it. */
export function blockNode(tag: string, attrs: ElementNode[1], children: Node[]): ElementNode {
  return own([BLOCK, attrs, ...children], blockComponent(tag));
}

/** An inline component, `:name[text]{props}`, which Comark would write as a block when it's alone in its paragraph. */
export const inlineComponent: NodeHandler = async (node, state, parent) => {
  const revert = state.applyContext({ inline: true });
  try {
    return await state.handlers.mdc(node, state, parent);
  } finally {
    state.applyContext(revert);
  }
};

/**
 * A task, written as a list item with its check box added after the marker. Comark's own writer indents the blocks
 * under a task by the width of `- [ ] `, which reads them back as code.
 */
export const task =
  (checked: boolean): NodeHandler =>
  async (node, state, parent) =>
    (await state.handlers.li(node, state, parent)).replace(
      /^(- |\d+\. )/,
      `$1[${checked ? "x" : " "}] `,
    );

// A private-use character, which ends the code while Comark's writer trims it and is taken out after.
const END = "\uE000";

/** A code block that ends in blank lines, which Comark's writer trims off. */
export const trailingLines: NodeHandler = async ([tag, attrs, ...children], state) => {
  const written = await state.handlers.pre([tag, attrs, ...children, END], state);
  const at = written.lastIndexOf(END);
  return written.slice(0, at) + written.slice(at + END.length);
};

/** Inline content between two delimiters, such as `{++` and `++}`. */
export const between =
  (open: string, close: string): NodeHandler =>
  async (node, state) =>
    `${open}${await state.flow(node, state)}${close}`;

/** `{~~old~>new~~}`, from its `del` and `ins` halves. */
export const substitution: NodeHandler = async (node, state) => {
  const [removed, added] = childrenOf(node);
  const flow = async (half: Node | undefined) => (isElement(half) ? state.flow(half, state) : "");
  return `{~~${await flow(removed)}~>${await flow(added)}~~}`;
};

export const footnoteReference =
  (label: string): NodeHandler =>
  () =>
    `[^${label}]`;

/** `[^label]: text`, with the rest of its blocks indented under it. */
export const footnoteDefinition =
  (label: string): NodeHandler =>
  async (node, state) => {
    const content = (await state.flow(node, state)).trim();
    return `[^${label}]: ${indent(content, { width: 4, ignoreFirstLine: true })}${state.context.blockSeparator}`;
  };

/** Each term on its line, each definition after `:   ` with its blocks indented under it, and a blank line before the next term. */
export const definitionList: NodeHandler = async (node, state) => {
  let written = "";
  for (const item of childrenOf(node)) {
    if (!isElement(item)) continue;
    const content = (await state.flow(item, state)).trim();
    if (item[0] === "dt") written += `${written ? "\n" : ""}${content}\n`;
    else written += `:   ${indent(content, { width: 4, ignoreFirstLine: true })}\n`;
  }
  return written.trimEnd() + state.context.blockSeparator;
};
