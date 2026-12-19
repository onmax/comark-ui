import { renderMarkdown } from "comark/render";
import * as m from "markshape";
import { comark, sourceOf } from "markshape/comark";
import type { ComponentInfo } from "../../../shared/component-info.ts";
import { isElement } from "../../../shared/nodes.ts";
import { clip, dedent } from "../../../shared/text.ts";
import { blocks, type BlockOptions } from "./blocks.ts";
import { componentDefaults } from "./props.ts";
import {
  correction,
  isReference,
  needsYaml,
  propShapes,
  type BlockProp,
  type PropShape,
} from "./settings.ts";

type Handler = BlockOptions[string];
type Fragment = m.BlockSchema["fragments"][string];
type Shapes = Record<string, PropShape>;

export interface BlockDefinition extends Omit<ComponentInfo, "kind" | "props"> {
  /** What the schema cannot say about its props: a description for the editor and the value a new block starts with. */
  props?: Record<string, BlockProp>;
  /** A worked Markdown example inside the fence, shared by agents and the insert menu. */
  template?: string;
  /**
   * Everything the block checks, as `m.block(tag, …)` from markshape: its props, fragments, nested blocks and checks.
   * A heading, paragraph, list or quote fragment fills the slot of its name.
   */
  schema?: m.BlockSchema;
  /** Per slot, give the content without its element. A heading does by default and the others keep it. */
  unwrap?: Record<string, boolean>;
  /** Slot mappings a schema cannot name, such as a slot filled from a nested component. Checks go in the schema. */
  setup?: (block: Omit<Parameters<Handler>[0], "issue">) => void;
}

const adapter = comark();
type Slot = "heading" | "paragraph" | "list" | "quote";
const SLOTS: ReadonlySet<string> = new Set<Slot>(["heading", "paragraph", "list", "quote"]);
const isSlot = (type: string): type is Slot => SLOTS.has(type);
// With a variant the block's own props and fragments are empty and each shape holds its own.
const shapesOf = (schema: m.BlockSchema): readonly m.Shape[] => schema.variant?.shapes ?? [schema];
const fragmentsOf = (schema: m.BlockSchema) =>
  shapesOf(schema).flatMap((shape) => Object.entries(shape.fragments ?? {}));
// A nested block is its schema, or an `optional` or `array` fragment that carries it.
const nestedName = (fragment: Fragment | undefined) => {
  if (fragment?.kind === "block") return fragment.name;
  // SAFETY: a `block` or `array` fragment always carries the block schema it nests.
  return fragment &&
    "schema" in fragment &&
    (fragment.type === "block" || fragment.type === "array")
    ? (fragment.schema as m.BlockSchema).name
    : undefined;
};
const hasAction = (fragment: Fragment, type: string) =>
  !!fragment.pipe?.some((action) => action.type === type);
const sentence = ({ where, problem, fix }: m.Issue) => {
  const text = [where && `${where}:`, problem, fix].filter(Boolean).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
// A prop gets the same sentence whichever way its value is wrong, so these codes share one correction.
const WRITTEN_WRONG = new Set([
  "prop-invalid",
  "prop-missing",
  "prop-literal",
  "prop-unbound",
  "prop-unsafe",
  "url",
  "variant-unknown",
]);

// The catalog stays plain data: what the schema asks for, without its checks.
function summary(schema: m.BlockSchema, unwrap: Record<string, boolean>) {
  const content: Record<string, { from: Slot; required: boolean; unwrap: boolean }> = {};
  const children: Record<string, { required: boolean }> = {};
  const shapes = shapesOf(schema);
  for (const [name, fragment] of fragmentsOf(schema)) {
    const child = nestedName(fragment);
    // Required when every shape of a variant asks for it.
    const required = shapes.every((shape) => {
      const own = shape.fragments?.[name];
      if (!own) return false;
      return own.type === "array" ? hasAction(own, "minLength") : !("optional" in own);
    });
    if (child) children[child] = { required };
    else if (isSlot(fragment.type))
      content[name] = {
        from: fragment.type,
        required,
        unwrap: unwrap[name] ?? fragment.type === "heading",
      };
  }
  return { content, children };
}

function propIssue(block: Parameters<Handler>[0], issue: m.Issue, shapes: Shapes) {
  const name = String(issue.path[0]);
  const shape = Object.hasOwn(shapes, name) ? shapes[name] : undefined;
  // A prop of another shape of the variant is unknown to the one written.
  if (!shape || issue.code === "prop-unknown") {
    const written = Object.hasOwn(block.attributes, `:${name}`) ? `:${name}` : name;
    return block.issue(
      `Remove the \`${clip(written)}\` prop and write its content in the Markdown body.`,
      "comark/blocks/unknown-prop",
    );
  }
  // The data a page renders with is not known here, so a path that names nothing yet is left alone.
  if (issue.code === "prop-unbound" && shape.format === "reference")
    if (isReference(issue.received)) return;
  const own = (issue.code === "regex" || issue.code === "check" || issue.rule) && issue.fix;
  const fixed = WRITTEN_WRONG.has(issue.code) ? correction(name, shape) : undefined;
  block.issue(own || fixed || sentence(issue), "comark/blocks/invalid-prop");
}

function check(
  block: Parameters<Handler>[0],
  tag: string,
  schema: m.BlockSchema,
  shapes: Shapes,
  unwrap: Record<string, boolean>,
  defined: (name: string) => boolean,
) {
  const authored = block.children.filter((child) => !isElement(child) || child[0] !== "template");
  const source = adapter.from([tag, block.attributes, ...authored], { data: { ...block.data } });
  const result = m.safeParse(schema, source);
  const { variant } = schema;
  // The shape a prop picked is the one whose fragments were read. Without one, any shape may name the key.
  const picked = variant?.shapes.find((shape) => {
    const prop = shape.props?.[variant.key];
    return prop && "options" in prop && [prop.options].flat().includes(source.props[variant.key]);
  });
  const fragments = picked ? Object.entries(picked.fragments ?? {}) : fragmentsOf(schema);
  const isProp = (issue: m.Issue) =>
    issue.path.length === 1 &&
    (/^prop-|^variant-unknown$/.test(issue.code) || Object.hasOwn(shapes, String(issue.path[0])));
  // Props come first as they are written on the fence, then content that fits nowhere, then the rest.
  const order = (issue: m.Issue) =>
    isProp(issue) ? 0 : /^(?:content-unexpected|block-unknown)$/.test(issue.code) ? 1 : 2;
  for (const issue of [...result.issues].sort((a, b) => order(a) - order(b))) {
    if (isProp(issue)) {
      propIssue(block, issue, shapes);
      continue;
    }
    const key = String(issue.path[0]);
    const fragment = fragments.find(([name]) => name === key)?.[1];
    // A list slot takes the whole list, so an item may hold a nested list or a second paragraph.
    if (fragment?.type === "list" && issue.code === "content-unexpected") continue;
    const child = nestedName(fragment);
    const missing = issue.code === "fragment-missing" || issue.code === "too-short";
    // The sentence of an `m.missing` on the fragment replaces the stock one.
    const own = fragment && hasAction(fragment, "missing") ? issue.fix : undefined;
    if (child && issue.path.length > 1) {
      // A nested block that is defined here reports its own issues.
      if (!defined(child)) block.issue(sentence(issue));
    } else if (issue.code === "block-unknown" || issue.node?.type === "block")
      block.issue(
        `Remove the undeclared \`:::${String(issue.node?.tag ?? issue.received)}\` child or use the template.`,
        "comark/blocks/unexpected-child",
      );
    else if (child && missing)
      block.issue(
        own ?? `Add a \`:::${child}\` child as shown in the template.`,
        "comark/blocks/missing-child",
      );
    else if (fragment && issue.code === "fragment-missing" && SLOTS.has(fragment.type)) {
      if (!block.hasSlot(key))
        block.issue(
          own ?? `Add a ${fragment.type} for the \`${key}\` slot.`,
          "comark/blocks/missing-slot",
        );
    } else block.issue(sentence(issue));
  }
  const parts = [...block.headings, ...block.paragraphs, ...block.lists, ...block.quotes];
  for (const [name, fragment] of fragments) {
    // SAFETY: the output of a block schema is an object keyed by its props and fragments.
    const [node] = m.nodesOf(result.output as Record<string, unknown>, name);
    // Two shapes of a variant can give one name to two kinds of fragment, so the node read decides.
    if (!node || node.type !== fragment.type || !SLOTS.has(node.type)) continue;
    const source = sourceOf(node);
    const part = parts.find((part) => part.node === source);
    if (part) block.slot(name, part, unwrap[name] ?? node.type === "heading");
  }
}

/** Whether the schema takes the value a new block would start with. */
function starts(schema: m.BlockSchema, name: string, value: unknown, reference: boolean) {
  if (reference) return isReference(value);
  const { issues } = m.safeParse(schema, {
    name: schema.name,
    props: { [name]: value },
    children: [],
  });
  return !issues.some((issue) => issue.path[0] === name && issue.code !== "prop-missing");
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
    Omit<BlockDefinition, "setup" | "schema" | "unwrap" | "props"> & {
      kind: "block";
      /** Read from the schema, with a reference under `:name`. */
      props?: Record<string, PropShape & BlockProp>;
    } & Partial<ReturnType<typeof summary>>
  > = {};
  for (const tag in definitions) {
    if (!/^[a-z][a-z0-9-]*$/.test(tag))
      throw new TypeError(`Use a lowercase Comark tag such as "field-note" instead of "${tag}".`);
    const { setup, schema, unwrap = {}, props: settings = {}, ...info } = definitions[tag];
    if (schema && schema.name !== tag)
      throw new TypeError(
        `Name the schema of ${tag} "${tag}" instead of "${schema.name}": a fence is matched by the key.`,
      );
    // A block without a schema takes any Markdown and no props.
    const read = schema ?? m.block(tag, { fragments: { body: m.richText() } });
    const shapes = propShapes(tag, read);
    const props: Record<string, PropShape & BlockProp> = {};
    for (const name in settings)
      if (!Object.hasOwn(shapes, name))
        throw new TypeError(
          `Declare ${tag}.${name} in the props of its schema. Settings only describe a prop.`,
        );
    for (const [name, { default: fallback, ...shape }] of Object.entries(shapes)) {
      const reference = shape.format === "reference";
      const start = settings[name]?.default ?? fallback;
      if (start !== undefined && !starts(read, name, start, reference))
        throw new TypeError(`Choose a valid default for ${tag}.${name}.`);
      // A reference keeps its colon, which is how an editor writes it back.
      props[reference ? `:${name}` : name] = {
        ...shape,
        ...settings[name],
        ...(start === undefined ? {} : { default: start }),
      };
    }
    if (info.template) info.template = templateBody(info.template);
    componentInfo[tag] = {
      kind: "block",
      ...info,
      ...(Object.keys(props).length ? { props } : {}),
      ...(schema && summary(schema, unwrap)),
    };
    handlers[tag] = (block) => {
      check(block, tag, read, shapes, unwrap, (name) => Object.hasOwn(definitions, name));
      setup?.(block);
    };
  }
  return {
    componentInfo,
    plugin: blocks(handlers),
    /** Start with the insert template, or supply a replacement Markdown body. */
    async create(tag: Tag, body = componentInfo[tag]!.template) {
      const attrs = componentDefaults(componentInfo[tag]!);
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
