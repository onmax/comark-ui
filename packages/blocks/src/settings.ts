import { clip, isString } from "../../../shared/text.ts";
import { isWebUrl } from "../../../shared/url.ts";
import type { BlockOptions } from "./blocks.ts";

/** A setting has a fixed shape. Write titles, descriptions and collections in the Markdown body. */
export type BlockProp = { description?: string } & (
  | { type: "boolean"; default?: boolean }
  | { type: "number"; default?: number }
  | { type: "string"; options: readonly string[]; format?: never; default?: string }
  | { type: "string"; format: "url" | "id" | "reference"; options?: never; default?: string }
);

const examples = { url: "/walk", id: "walk", reference: "frontmatter.author" };

function accepts(prop: BlockProp, value: unknown) {
  if (prop.type === "boolean") return value === true || value === false;
  if (prop.type === "number") return Number.isFinite(value);
  if (!isString(value) || /[\r\n]/.test(value)) return false;
  switch (prop.format) {
    case "url":
      return !/\s/.test(value) && (/^(?:\/|\.\.?\/|#|\?)/.test(value) || isWebUrl(value));
    case "id":
      return /^[\w-]+$/.test(value);
    case "reference":
      return (
        /^\$?[a-zA-Z_][\w-]*(?:\.[\w-]+)*$/.test(value) && !/^(?:true|false|null)$/.test(value)
      );
    default:
      return prop.options.includes(value);
  }
}

export function checkSettings(tag: string, props: Record<string, BlockProp>) {
  for (const [name, prop] of Object.entries(props)) {
    if (prop.type !== "boolean" && prop.type !== "number" && prop.type !== "string")
      throw new TypeError(
        `Use a scalar setting for ${tag}.${name} and put collections in Markdown.`,
      );
    const reference = prop.type === "string" && prop.format === "reference";
    if (reference !== name.startsWith(":"))
      throw new TypeError(`Use a colon only for a reference such as ":speaker" in ${tag}.`);
    if (prop.type === "string") {
      const valid =
        prop.format === undefined
          ? Array.isArray(prop.options) &&
            prop.options.length > 0 &&
            prop.options.every((value) => isString(value) && !/[\r\n]/.test(value))
          : Object.hasOwn(examples, prop.format) && prop.options === undefined;
      if (!valid)
        throw new TypeError(
          `Give ${tag}.${name} options or a format, or write its text in Markdown.`,
        );
    }
    if (prop.default !== undefined && !accepts(prop, prop.default))
      throw new TypeError(`Choose a valid default for ${tag}.${name}.`);
  }
}

export function checkAttributes(
  block: Parameters<BlockOptions[string]>[0],
  props: Record<string, BlockProp>,
) {
  for (const [key, raw] of Object.entries(block.attributes)) {
    const name = key.replace(/^:/, "");
    const field = Object.hasOwn(props, key) ? key : name;
    if (!Object.hasOwn(props, field)) {
      block.issue(
        `Remove the \`${clip(key)}\` prop and write its content in the Markdown body.`,
        "comark/blocks/unknown-prop",
      );
      continue;
    }
    const prop = props[field]!;
    if (accepts(prop, field.startsWith(":") ? raw : block.props[name])) continue;
    block.issue(`Use ${example(field, prop)} on the fence.`, "comark/blocks/invalid-prop");
  }
}

function example(name: string, prop: BlockProp) {
  if (prop.type === "boolean") return `:${name}="true"`;
  if (prop.type === "number") return `:${name}="1"`;
  if (prop.options) return prop.options.map((option) => `${name}="${option}"`).join(" or ");
  return `${name}="${examples[prop.format]}"`;
}
