import { renderMarkdown } from "comark/render";
import type { ComponentInfo } from "../../../shared/component-info.ts";
import { htmlTags } from "../../../shared/html-tags.ts";
import { isElement } from "../../../shared/nodes.ts";
import { dedent, isString } from "../../../shared/text.ts";
import { blocks, type BlockOptions } from "./blocks.ts";
import { componentDefaults } from "./props.ts";
import { checkSettings, checkAttributes, type BlockProp } from "./settings.ts";

type Slot = {
  from: "heading" | "paragraph" | "list" | "quote";
  /** Zero-based occurrence among direct children of this kind. */
  index?: number;
  required?: boolean;
  /** Keep the element and its attributes by default. A heading supplies its inline content. */
  unwrap?: boolean;
};

export interface BlockDefinition extends Omit<ComponentInfo, "kind" | "props"> {
  /** Settings only. Put labels, prose and repeated items in the body. */
  props?: Record<string, BlockProp>;
  /** A worked Markdown example inside the fence, shared by agents and the insert menu. */
  template?: string;
  /** Which direct Markdown children supply the named slots on the page. */
  content?: Record<string, Slot>;
  /** Allowed direct child components. Each may repeat in the default slot. */
  children?: Record<string, { required?: boolean }>;
  /** Extra checks or slot mappings for this component. */
  setup?: BlockOptions[string];
}

function templateBody(template: string) {
  if (!/^\r?\n/.test(template) || !/\n[ \t]*$/.test(template)) return template;
  return dedent(template.split(/\r?\n/).slice(1, -1)).join("\n");
}

/** One plain catalog for editors and agents, and a plugin for the page that renders their Markdown. */
export function defineBlocks<Tag extends string>(definitions: Record<Tag, BlockDefinition>) {
  const handlers: BlockOptions = {};
  const componentInfo: Record<string, Omit<BlockDefinition, "setup"> & { kind: "block" }> = {};
  for (const tag in definitions) {
    if (!/^[a-z][a-z0-9-]*$/.test(tag))
      throw new TypeError(`Use a lowercase Comark tag such as "field-note" instead of "${tag}".`);
    const { setup, ...info } = definitions[tag];
    const props = info.props ?? {};
    checkSettings(tag, props);
    if (info.template) info.template = templateBody(info.template);
    if (info.content)
      info.content = Object.fromEntries(
        Object.entries<Slot>(info.content).map(([name, slot]) => [
          name,
          { unwrap: slot.from === "heading", ...slot },
        ]),
      );
    const rules = Object.entries<Slot>(info.content ?? {});
    componentInfo[tag] = { kind: "block", ...info };
    handlers[tag] = (block) => {
      checkAttributes(block, props);
      if (info.children) {
        for (const child of block.children) {
          if (!isElement(child) || Object.hasOwn(info.children, child[0])) continue;
          if (!htmlTags.has(child[0]) || Object.hasOwn(definitions, child[0]))
            block.issue(
              `Remove the undeclared \`:::${child[0]}\` child or use the template.`,
              "comark/blocks/unexpected-child",
            );
        }
        for (const [name, rule] of Object.entries(info.children))
          if (rule.required && !block.components(name).length)
            block.issue(
              `Add a \`:::${name}\` child as shown in the template.`,
              "comark/blocks/missing-child",
            );
      }
      const sources = {
        heading: block.headings,
        paragraph: block.paragraphs,
        list: block.lists,
        quote: block.quotes,
      };
      for (const [name, { from, index = 0, required, unwrap }] of rules) {
        const source = sources[from][index];
        if (source) block.slot(name, source, unwrap);
        else if (required && !block.hasSlot(name))
          block.issue(`Add a ${from} for the \`${name}\` slot.`, "comark/blocks/missing-slot");
      }
      setup?.(block);
    };
  }
  return {
    componentInfo,
    plugin: blocks(handlers),
    /** Start with the insert template, or supply a replacement Markdown body. */
    async create(tag: Tag, body = componentInfo[tag]!.template) {
      const attrs = componentDefaults(definitions[tag]);
      const needsYaml = Object.values(attrs).some(
        (value) => isString(value) && value.includes('"') && value.includes("'"),
      );
      // A real tag such as "span" or "code" would select Comark's inline writer.
      const fence = await renderMarkdown(
        { nodes: [["comark-block", attrs]] },
        { maxInlineAttributes: needsYaml ? 0 : Infinity },
      );
      const block = fence.replace("comark-block", tag);
      return body ? block.replace(/\n::$/, () => `\n${body}\n::`) : block;
    },
  };
}
