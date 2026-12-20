import { parseMarkdown, type ComarkPlugin, type Node, type ParserOptions } from "comark";
import { VOID } from "./normalize.ts";

export type Parser = "marked" | "markdown-it" | "remark";

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");

function attribute(name: string, value: unknown): string {
  if (value === false || value == null) return "";
  if (value === true) return ` ${name}`;
  const text =
    typeof value === "string"
      ? value
      : Array.isArray(value) && name === "class"
        ? value.join(" ")
        : JSON.stringify(value);
  return ` ${name}="${escapeAttribute(text)}"`;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/**
 * Comark's tree as plain HTML. The harness compares the tree every renderer starts from, so a formatting bug in one
 * renderer doesn't hide or fake a parser difference.
 */
export function toHtml(nodes: Node[], parser: Parser, parent?: string): string {
  // The remark fixture escapes all text. The other renderers leave script and style bodies alone.
  const raw = parser !== "remark" && (parent === "script" || parent === "style");
  return nodes
    .map((node) => {
      if (typeof node === "string") return raw ? node : escapeText(node);
      if (node[0] === null) return `<!--${node[2]}-->`;
      const [tag, attributes, ...children] = node;
      const { $: _meta, ...rest } = attributes;
      const open = `<${tag}${Object.entries(rest)
        // `:name` props hold JSON, so `:disabled="true"` is the boolean attribute.
        .map(([name, value]) =>
          name.startsWith(":")
            ? attribute(name.slice(1), parseJson(value))
            : attribute(name, value),
        )
        .join("")}>`;
      if (VOID.has(tag)) return open;
      return `${open}${toHtml(children as Node[], parser, tag)}</${tag}>`;
    })
    .join("");
}

export interface ComarkSetup {
  plugins?: ComarkPlugin[];
  options?: Omit<ParserOptions, "plugins">;
}

/** Comark's parse tree as HTML: what every Comark renderer draws from. */
export async function comarkHtml(
  parser: Parser,
  markdown: string,
  setup: ComarkSetup = {},
): Promise<string> {
  const document = await parseMarkdown(markdown, {
    ...setup.options,
    plugins: setup.plugins ?? [],
  });
  return toHtml(document.nodes, parser);
}
