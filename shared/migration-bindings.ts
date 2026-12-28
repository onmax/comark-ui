import type {
  BindingIdentifier,
  BindingPattern,
  BindingRestElement,
  ImportDeclaration,
  Node,
  ParamPattern,
  Program,
} from "oxc-parser";
import { visitorKeys } from "oxc-parser";

/** What the rewrite needs to know about a script's bindings, from one parse: no regexes over source. */
export interface Facts {
  /** Every identifier name in the file, bound or not (`Math`, a parameter), so a new import never shadows one. */
  names: Set<string>;
  /** How many times each name is bound other than by an import. */
  declared: Map<string, number>;
  imports: {
    node: ImportDeclaration;
    source: string;
    specifiers: { local: string; imported: string; typeOnly: boolean }[];
  }[];
  /** Where each name is read, by offset. */
  references: Map<string, Node[]>;
  parent: WeakMap<Node, Node>;
}

/** Calls `visit` with each child of `node` and the property that holds it. */
function eachChild(node: Node, visit: (child: Node, key: string) => void) {
  for (const key of visitorKeys[node.type] ?? []) {
    // SAFETY: visitorKeys names, for each node type, exactly the properties that hold a child node, null, or a list of them.
    const value = Reflect.get(node, key) as Node | null | undefined | (Node | null)[];
    if (Array.isArray(value)) {
      for (const child of value) if (child) visit(child, key);
    } else if (value) visit(value, key);
  }
}

export function children(node: Node): Node[] {
  const found: Node[] = [];
  eachChild(node, (child) => found.push(child));
  return found;
}

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "TSDeclareFunction",
  "TSEmptyBodyFunctionExpression",
  "ArrowFunctionExpression",
  "TSFunctionType",
]);
export const isFunction = (node: Node): node is Extract<Node, { params: ParamPattern[] }> =>
  FUNCTIONS.has(node.type);

export function bindingNames(
  pattern: BindingPattern | ParamPattern | BindingRestElement | null | undefined,
  into: BindingIdentifier[],
) {
  if (!pattern) return;
  if (pattern.type === "Identifier") into.push(pattern);
  else if (pattern.type === "ObjectPattern")
    for (const property of pattern.properties)
      bindingNames(property.type === "RestElement" ? property.argument : property.value, into);
  else if (pattern.type === "ArrayPattern")
    for (const element of pattern.elements) bindingNames(element, into);
  else if (pattern.type === "AssignmentPattern") bindingNames(pattern.left, into);
  else if (pattern.type === "RestElement") bindingNames(pattern.argument, into);
  else if (pattern.type === "TSParameterProperty") bindingNames(pattern.parameter, into);
}

export function facts(program: Program): Facts {
  const result: Facts = {
    names: new Set(),
    declared: new Map(),
    imports: [],
    references: new Map(),
    parent: new WeakMap(),
  };
  const bindings = new WeakSet<Node>();
  const visit = (node: Node, parent?: Node, key?: string) => {
    if (parent) result.parent.set(node, parent);
    if (node.type === "ImportDeclaration") {
      const typeOnly = node.importKind === "type";
      result.imports.push({
        node,
        source: node.source.value,
        specifiers: node.specifiers.map((specifier) => ({
          local: specifier.local.name,
          imported:
            specifier.type === "ImportSpecifier"
              ? specifier.imported.type === "Literal"
                ? specifier.imported.value
                : specifier.imported.name
              : specifier.type === "ImportDefaultSpecifier"
                ? "default"
                : "*",
          typeOnly:
            typeOnly || (specifier.type === "ImportSpecifier" && specifier.importKind === "type"),
        })),
      });
      for (const specifier of node.specifiers) result.names.add(specifier.local.name);
      return;
    }
    const declared: BindingIdentifier[] = [];
    if (node.type === "VariableDeclarator") bindingNames(node.id, declared);
    if (isFunction(node)) {
      if ("id" in node && node.id) declared.push(node.id);
      for (const param of node.params) bindingNames(param, declared);
    }
    if ((node.type === "ClassDeclaration" || node.type === "ClassExpression") && node.id)
      declared.push(node.id);
    if (node.type === "CatchClause") bindingNames(node.param, declared);
    for (const binding of declared) {
      bindings.add(binding);
      result.declared.set(binding.name, (result.declared.get(binding.name) ?? 0) + 1);
    }
    if (node.type === "Identifier" || node.type === "JSXIdentifier") {
      const name = node.name;
      result.names.add(name);
      const isKey =
        (parent?.type === "MemberExpression" && key === "property" && !parent.computed) ||
        ((parent?.type === "Property" ||
          parent?.type === "PropertyDefinition" ||
          parent?.type === "MethodDefinition") &&
          key === "key" &&
          !parent.computed &&
          !("shorthand" in parent && parent.shorthand));
      if (!isKey && !bindings.has(node)) {
        const references = result.references.get(name);
        if (references) references.push(node);
        else result.references.set(name, [node]);
      }
    }
    eachChild(node, (child, childKey) => visit(child, node, childKey));
  };
  for (const node of program.body) visit(node, program);
  return result;
}

export const unwrap = (
  node: Node | undefined,
  parent: WeakMap<Node, Node>,
): [Node | undefined, Node | undefined] => {
  let child = node;
  let up = node && parent.get(node);
  while (
    up &&
    (up.type === "ParenthesizedExpression" ||
      up.type === "TSAsExpression" ||
      up.type === "TSNonNullExpression")
  ) {
    child = up;
    up = parent.get(up);
  }
  return [child, up];
};
