import {
  parseSync,
  visitorKeys,
  type Node,
  type PropertyKey,
  type StringLiteral,
} from "oxc-parser";

/** Visit a node and everything under it, each before its children. */
export function walk(node: Node, visit: (node: Node, parent?: Node) => void, parent?: Node) {
  visit(node, parent);
  for (const key of visitorKeys[node.type] ?? []) {
    // SAFETY: visitorKeys names, for each node type, exactly the properties that hold a child node, null, or a list of them.
    const value = Reflect.get(node, key) as Node | null | undefined | (Node | null)[];
    if (Array.isArray(value)) {
      for (const child of value) if (child) walk(child, visit, node);
    } else if (value) walk(value, visit, node);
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
