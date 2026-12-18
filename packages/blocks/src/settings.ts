import * as m from "markshape";
import { isString } from "../../../shared/text.ts";

/** What a schema cannot say about a prop. Its type, choices and fallback come from the schema. */
export interface BlockProp {
  /** One sentence for the editor's props panel. */
  description?: string;
  /** The value a new block starts with. A prop with a fallback in the schema starts with that. */
  default?: string | number | boolean;
}

/** How a prop is written on the fence, read from the schema. */
export type PropShape =
  | { type: "boolean" | "number" }
  | { type: "string"; options?: readonly string[]; format?: "url" | "reference" };

const examples = { url: "/walk", reference: "frontmatter.author" };
const REFERENCE = /^\$?[a-zA-Z_][\w-]*(?:\.[\w-]+)*$/;

/** A path into the page's data, as a reference prop is written. */
export const isReference = (value: unknown) =>
  isString(value) && REFERENCE.test(value) && !/^(?:true|false|null)$/.test(value);

export function needsYaml(value: unknown) {
  return isString(value) && value.includes('"') && value.includes("'");
}

function shapeOf(tag: string, name: string, json: m.JsonSchema): PropShape {
  // A flag is `true`, `false` or what its schema reads, and the editor offers the last.
  const value = json.anyOf?.[1] ?? json;
  if (value.format === "reference") return { type: "string", format: "reference" };
  if (value.type === "boolean") return { type: "boolean" };
  if (value.type === "number" || value.type === "integer") return { type: "number" };
  if (value.type !== "string")
    throw new TypeError(`Use a markshape atom for ${tag}.${name} and put collections in Markdown.`);
  if (value.enum) return { type: "string", options: value.enum };
  if (value.format === "uri-reference") return { type: "string", format: "url" };
  if (value.pattern === undefined)
    throw new TypeError(
      `Give ${tag}.${name} a picklist, a url or a pattern, or write its text in Markdown.`,
    );
  return { type: "string" };
}

/** Every prop of the schema, over all the shapes of a variant, with the fallback as its default. */
export function propShapes(tag: string, schema: m.BlockSchema) {
  const json = m.toJsonSchema(schema);
  const shapes: Record<string, PropShape & Pick<BlockProp, "default">> = {};
  for (const { properties = {} } of json.oneOf ?? [json])
    for (const [name, prop] of Object.entries(properties)) {
      const shape = shapeOf(tag, name, prop);
      const seen = Object.hasOwn(shapes, name) ? shapes[name] : undefined;
      // The prop a variant is picked by lists the choices of one shape in each.
      const options =
        seen && "options" in seen && seen.options && "options" in shape && shape.options
          ? { options: [...new Set([...seen.options, ...shape.options])] }
          : {};
      // The fallback of a reference is the value it gives, which no fence can write.
      const fallback =
        shape.type === "string" && shape.format === "reference" ? undefined : prop.default;
      const scalar =
        isString(fallback) || typeof fallback === "number" || typeof fallback === "boolean";
      shapes[name] = { ...shape, ...options, ...(scalar ? { default: fallback } : {}) };
    }
  return shapes;
}

/** The sentence an author reads for a prop the schema refused: what to write on the fence. */
export function correction(name: string, prop: PropShape) {
  if (prop.type === "boolean") return `Use :${name}="true" on the fence.`;
  if (prop.type === "number") return `Use :${name}="1" on the fence.`;
  const choices = prop.options ?? (prop.format ? [examples[prop.format]] : []);
  if (!choices.length) return undefined;
  const key = prop.format === "reference" ? `:${name}` : name;
  if (choices.some(needsYaml)) {
    const lines = choices.map((value) => `${key}: ${JSON.stringify(value)}`);
    return `Use ${lines.join(" or ")} in the YAML props block.`;
  }
  const attrs = choices.map((value) =>
    value.includes('"') ? `${key}='${value}'` : `${key}="${value}"`,
  );
  return `Use ${attrs.join(" or ")} on the fence.`;
}
