import { renderMarkdown } from "comark/render";
import * as m from "markshape";
import { comark, sourceOf } from "markshape/comark";
import type { ComponentInfo } from "../../../shared/component-info.ts";
import { htmlTags } from "../../../shared/html-tags.ts";
import { isElement } from "../../../shared/nodes.ts";
import { dedent } from "../../../shared/text.ts";
import { blocks, type BlockOptions } from "./blocks.ts";
import { componentDefaults } from "./props.ts";
import { checkSettings, checkAttributes, needsYaml, type BlockProp } from "./settings.ts";

type Handler = BlockOptions[string];
type Fragment = m.BlockSchema["fragments"][string];

export interface BlockDefinition extends Omit<ComponentInfo, "kind" | "props"> {
  /** Settings only. Put labels, prose and repeated items in the body. */
  props?: Record<string, BlockProp>;
  /** A worked Markdown example inside the fence, shared by agents and the insert menu. */
  template?: string;
  /**
   * What the body must hold: fragments, nested blocks and checks, as `m.block(tag, …)` from markshape.
   * A heading, paragraph, list or quote fragment fills the slot of its name.
   */
  schema?: m.BlockSchema;
  /** Per slot, give the content without its element. A heading does by default and the others keep it. */
  unwrap?: Record<string, boolean>;
  /** Slot mappings a schema cannot name, such as the second heading. Checks go in the schema. */
  setup?: (block: Omit<Parameters<Handler>[0], "issue">) => void;
}

const adapter = comark();
const SLOTS = new Set(["heading", "paragraph", "list", "quote"]);
const nestedName = (fragment: Fragment | undefined) =>
  fragment && "schema" in fragment && (fragment.type === "child" || fragment.type === "children")
    ? (fragment.schema as m.BlockSchema).name
    : undefined;
const sentence = ({ where, problem, fix }: m.Issue) => {
  const text = [where && `${where}:`, problem, fix].filter(Boolean).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// The catalog stays plain data: what the schema asks for, without its checks.
function summary(schema: m.BlockSchema, unwrap: Record<string, boolean>) {
  const content: Record<string, { from: string; required: boolean; unwrap: boolean }> = {};
  const children: Record<string, { required: boolean }> = {};
  for (const [name, fragment] of Object.entries(schema.fragments)) {
    const child = nestedName(fragment);
    const required =
      fragment.type === "children"
        ? !!fragment.pipe?.some((action) => action.type === "minLength")
        : !fragment.optional;
    if (child) children[child] = { required };
    else if (SLOTS.has(fragment.type))
      content[name] = {
        from: fragment.type,
        required,
        unwrap: unwrap[name] ?? fragment.type === "heading",
      };
  }
  return { content, children };
}

function check(
  block: Parameters<Handler>[0],
  tag: string,
  schema: m.BlockSchema,
  unwrap: Record<string, boolean>,
  defined: (name: string) => boolean,
) {
  const authored = block.children.filter((child) => !isElement(child) || child[0] !== "template");
  const result = m.safeParse(schema, adapter.from([tag, block.attributes, ...authored]));
  const undeclared = (name: string) =>
    block.issue(
      `Remove the undeclared \`:::${name}\` child or use the template.`,
      "comark/blocks/unexpected-child",
    );
  // markshape's rest() takes any nested block, so a parent that names its children still checks the others here.
  const allowed = Object.values(schema.fragments).map(nestedName).filter(Boolean);
  if (allowed.length)
    for (const child of authored)
      if (isElement(child) && !allowed.includes(child[0]))
        if (!htmlTags.has(child[0]) || defined(child[0])) undeclared(child[0]);
  const strays = result.issues.filter(({ code }) => code === "content-unexpected");
  for (const issue of [...strays, ...result.issues.filter((issue) => !strays.includes(issue))]) {
    if (issue.code === "prop-unknown" || issue.code === "prop-unbound") continue;
    if (issue.node?.type === "block" && allowed.length) continue;
    const key = String(issue.path[0]);
    const fragment = Object.hasOwn(schema.fragments, key) ? schema.fragments[key] : undefined;
    const child = nestedName(fragment);
    if (issue.node?.type === "block") undeclared(String(issue.node.tag));
    else if (child && issue.path.length > 1) {
      // A nested block that is defined here reports its own issues.
      if (!defined(child)) block.issue(sentence(issue));
    } else if (child && (issue.code === "fragment-missing" || issue.code === "too-short"))
      block.issue(
        `Add a \`:::${child}\` child as shown in the template.`,
        "comark/blocks/missing-child",
      );
    else if (fragment && issue.code === "fragment-missing" && SLOTS.has(fragment.type)) {
      if (!block.hasSlot(key))
        block.issue(
          `Add a ${fragment.type} for the \`${key}\` slot.`,
          "comark/blocks/missing-slot",
        );
    } else
      block.issue(
        sentence(issue),
        Object.hasOwn(schema.props, key) ? "comark/blocks/invalid-prop" : undefined,
      );
  }
  const parts = [...block.headings, ...block.paragraphs, ...block.lists, ...block.quotes];
  for (const [name, fragment] of Object.entries(schema.fragments)) {
    if (!SLOTS.has(fragment.type)) continue;
    const [node] = m.nodesOf(result.output as Record<string, unknown>, name);
    const source = node && sourceOf(node);
    const part = parts.find((part) => part.node === source);
    if (part) block.slot(name, part, unwrap[name] ?? fragment.type === "heading");
  }
}

function templateBody(template: string) {
  if (!/^\r?\n/.test(template) || !/\n[ \t]*$/.test(template)) return template;
  return dedent(template.split(/\r?\n/).slice(1, -1)).join("\n");
}

/** One plain catalog for editors and agents, and a plugin for the page that renders their Markdown. */
export function defineBlocks<Tag extends string>(definitions: Record<Tag, BlockDefinition>) {
  const handlers: BlockOptions = {};
  const componentInfo: Record<
    string,
    Omit<BlockDefinition, "setup" | "schema" | "unwrap"> & {
      kind: "block";
    } & Partial<ReturnType<typeof summary>>
  > = {};
  for (const tag in definitions) {
    if (!/^[a-z][a-z0-9-]*$/.test(tag))
      throw new TypeError(`Use a lowercase Comark tag such as "field-note" instead of "${tag}".`);
    const { setup, schema, unwrap = {}, ...info } = definitions[tag];
    const props = info.props ?? {};
    checkSettings(tag, props);
    if (schema && schema.name !== tag)
      throw new TypeError(`Name the schema of ${tag} "${tag}" instead of "${schema.name}".`);
    if (info.template) info.template = templateBody(info.template);
    componentInfo[tag] = { kind: "block", ...info, ...(schema && summary(schema, unwrap)) };
    const known = Object.keys(schema?.props ?? {});
    handlers[tag] = (block) => {
      checkAttributes(block, props, known);
      if (schema) check(block, tag, schema, unwrap, (name) => Object.hasOwn(definitions, name));
      setup?.(block);
    };
  }
  return {
    componentInfo,
    plugin: blocks(handlers),
    /** Start with the insert template, or supply a replacement Markdown body. */
    async create(tag: Tag, body = componentInfo[tag]!.template) {
      const attrs = componentDefaults(definitions[tag]);
      // A real tag such as "span" or "code" would select Comark's inline writer.
      const fence = await renderMarkdown(
        { nodes: [["comark-block", attrs]] },
        { maxInlineAttributes: Object.values(attrs).some(needsYaml) ? 0 : Infinity },
      );
      const block = fence.replace("comark-block", tag);
      return body ? block.replace(/\n::$/, () => `\n${body}\n::`) : block;
    },
  };
}
