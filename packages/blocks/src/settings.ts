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

export function needsYaml(value: unknown) {
  return isString(value) && value.includes('"') && value.includes("'");
}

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
    if (reference && Object.hasOwn(props, name.slice(1)))
      throw new TypeError(`Declare either ${name.slice(1)} or ${name} in ${tag}, not both.`);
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
  known: readonly string[] = [],
) {
  for (const [key, raw] of Object.entries(block.attributes)) {
    const name = key.replace(/^:/, "");
    const field = Object.hasOwn(props, key) ? key : name;
    if (!Object.hasOwn(props, field)) {
      if (known.includes(name)) continue;
      block.issue(
        `Remove the \`${clip(key)}\` prop and write its content in the Markdown body.`,
        "comark/blocks/unknown-prop",
      );
      continue;
    }
    const prop = props[field]!;
    if (accepts(prop, field.startsWith(":") ? raw : block.props[name])) continue;
    block.issue(correction(field, prop), "comark/blocks/invalid-prop");
  }
}

function correction(name: string, prop: BlockProp) {
  if (prop.type === "boolean") return `Use :${name}="true" on the fence.`;
  if (prop.type === "number") return `Use :${name}="1" on the fence.`;
  const choices = prop.options ?? [examples[prop.format]];
  if (choices.some(needsYaml)) {
    const lines = choices.map((value) => `${name}: ${JSON.stringify(value)}`);
    return `Use ${lines.join(" or ")} in the YAML props block.`;
  }
  const attrs = choices.map((value) =>
    value.includes('"') ? `${name}='${value}'` : `${name}="${value}"`,
  );
  return `Use ${attrs.join(" or ")} on the fence.`;
}
