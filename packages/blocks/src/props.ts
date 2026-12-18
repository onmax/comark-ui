import { isString } from "../../../shared/text.ts";

type Props = Record<string, unknown>;

/** A string field keeps the spelling in the file, even if a newer schema changed its default. */
export function componentPropName(props: Props, name: string, type: string): string {
  if (type !== "string" || Object.hasOwn(props, name)) return name;
  if (name.startsWith(":")) return Object.hasOwn(props, name.slice(1)) ? name.slice(1) : name;
  const bound = props[`:${name}`];
  return isString(bound) && parse(bound) === bound ? `:${name}` : name;
}

/**
 * Read a typed field, or the expression itself when the field name starts with a colon.
 * A `boolean`, `number` or `string` type gives that type back, or `undefined` when the field is not set.
 */
export function readComponentProp(props: Props, name: `:${string}`, type: string): unknown;
export function readComponentProp(props: Props, name: string, type: "boolean"): boolean | undefined;
export function readComponentProp(props: Props, name: string, type: "number"): number | undefined;
export function readComponentProp(props: Props, name: string, type: "string"): string | undefined;
export function readComponentProp(props: Props, name: string, type: string): unknown;
export function readComponentProp(props: Props, name: string, type: string): unknown {
  if (name.startsWith(":")) return props[name];
  if (Object.hasOwn(props, name)) {
    const value = props[name];
    if (type === "boolean") return value !== false && value !== "false";
    if (type === "number") return value === "" ? undefined : Number(value);
    if (type === "json" || isString(value) || value === undefined) return value;
    return JSON.stringify(value);
  }
  const bound = props[`:${name}`];
  if (bound === undefined) return undefined;
  const parsed = isString(bound) ? parse(bound) : bound;
  if (type === "boolean") return parsed === true || parsed === "true";
  if (type === "number") return Number(parsed);
  if (type === "json") return parsed;
  return isString(parsed) ? parsed : JSON.stringify(parsed);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Replace either spelling in place. A colon on a string field keeps the binding. Pass undefined to remove a prop. */
export function writeComponentProp(props: Props, name: string, value: unknown): Props | undefined {
  const plain = name.replace(/^:/, "");
  const key = isString(value) ? name : `:${plain}`;
  const stored = isString(value) ? value : JSON.stringify(value);
  const next: Props = {};
  let placed = value === undefined;
  for (const [current, old] of Object.entries(props)) {
    if (current !== plain && current !== `:${plain}`) next[current] = old;
    else if (!placed) {
      next[key] = stored;
      placed = true;
    }
  }
  if (!placed) next[key] = stored;
  return Object.keys(next).length ? next : undefined;
}

/** Initial attributes for an editor inserting a component, using the same encoding as an edit. */
export function componentDefaults(component: {
  props?: Record<string, { default?: unknown }>;
}): Props {
  let attrs: Props = {};
  for (const [name, prop] of Object.entries(component.props ?? {})) {
    if (prop.default !== undefined) attrs = writeComponentProp(attrs, name, prop.default) ?? {};
  }
  return attrs;
}
