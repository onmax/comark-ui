import { renderMarkdown } from "comark/render";
import type { ComponentInfo } from "../../../shared/component-info.ts";
import { isString } from "../../../shared/text.ts";
import { blocks, type BlockOptions } from "./blocks.ts";
import { componentDefaults } from "./props.ts";

type Slot = {
  from: "heading" | "paragraph" | "list" | "quote";
  /** Zero-based occurrence among direct children of this kind. */
  index?: number;
  required?: boolean;
};

export interface BlockDefinition extends Omit<ComponentInfo, "kind"> {
  /** Markdown inside the fence for a new block. */
  template?: string;
  /** Which direct Markdown children supply the named slots on the page. */
  content?: Record<string, Slot>;
  /** Extra checks or slot mappings for this component. */
  setup?: BlockOptions[string];
}

/** One plain catalog for editors and agents, and a plugin for the page that renders their Markdown. */
export function defineBlocks<Tag extends string>(definitions: Record<Tag, BlockDefinition>) {
  const handlers: BlockOptions = {};
  const componentInfo: Record<string, Omit<BlockDefinition, "setup"> & { kind: "block" }> = {};
  for (const tag in definitions) {
    if (!/^[a-z][a-z0-9-]*$/.test(tag))
      throw new TypeError(`Use a lowercase Comark tag such as "field-note" instead of "${tag}".`);
    const { setup, ...info } = definitions[tag];
    componentInfo[tag] = { kind: "block", ...info };
    const rules = Object.entries<Slot>(info.content ?? {});
    handlers[tag] = (block) => {
      const sources = {
        heading: block.headings,
        paragraph: block.paragraphs,
        list: block.lists,
        quote: block.quotes,
      };
      for (const [name, { from, index = 0, required }] of rules) {
        const source = sources[from][index];
        if (source) block.slot(name, source);
        else if (required && !block.hasSlot(name))
          block.issue(`Add a ${from} for the \`${name}\` slot.`);
      }
      setup?.(block);
    };
  }
  return {
    componentInfo,
    plugin: blocks(handlers),
    /** Start with the insert template, or supply a replacement Markdown body. */
    async create(tag: Tag, body = definitions[tag].template) {
      const attrs = componentDefaults(definitions[tag]);
      const needsYaml = Object.values(attrs).some(
        (value) =>
          isString(value) && (/[\r\n]/.test(value) || (value.includes('"') && value.includes("'"))),
      );
      // A real tag such as "span" or "code" would select Comark's inline writer.
      const fence = await renderMarkdown(
        { nodes: [["comark-block", attrs]] },
        { maxInlineAttributes: needsYaml ? 0 : Infinity },
      );
      const block = fence.replace("comark-block", tag);
      return body ? block.replace(/\n::$/, () => `\n${body.trimEnd()}\n::`) : block;
    },
  };
}
