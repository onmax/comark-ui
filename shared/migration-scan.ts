import {
  parseSync,
  visitorKeys,
  type Node,
  type PropertyKey,
  type StringLiteral,
} from "oxc-parser";

const NODE_TYPES = new Set<unknown>(Object.keys(visitorKeys));
const isNode = (value: unknown): value is Node =>
  value instanceof Object && "type" in value && NODE_TYPES.has(value.type);

/** Visit nodes in source property order, keeping the parent through arrays. */
export function walk(node: unknown, visit: (node: Node, parent?: Node) => void, parent?: Node) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit, parent);
    return;
  }
  if (!isNode(node)) return;
  visit(node, parent);
  for (const [key, value] of Object.entries(node)) {
    if (key !== "type") walk(value, visit, node);
  }
}

// A string literal is the only one written in quotes.
export const isString = (node: Extract<Node, { type: "Literal" }>): node is StringLiteral =>
  /^["']/.test(node.raw ?? "");

// `resolve` and `"resolve"` both name a property.
export const keyName = (key: PropertyKey): string | undefined =>
  key.type === "Identifier"
    ? key.name
    : key.type === "Literal" && isString(key)
      ? key.value
      : undefined;

/** The module each imported name comes from, in one script. */
export function importsOf(source: string, file: string): Map<string, string> {
  const imports = new Map<string, string>();
  try {
    for (const node of parseSync(file, source).program.body) {
      if (node.type !== "ImportDeclaration") continue;
      for (const specifier of node.specifiers) imports.set(specifier.local.name, node.source.value);
    }
  } catch {}
  return imports;
}
