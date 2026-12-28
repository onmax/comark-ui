import type { ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import { describeTime } from "comark-time";
import { childrenOf, isElement, isContent, walk } from "../../../shared/nodes.ts";
import { scalar } from "../../../shared/text.ts";
import { report } from "../../../shared/issues.ts";

export interface PropertiesOptions {
  /** The frontmatter keys to show, in this order. Default `["status", "pr", "author", "date", "tags"]`. */
  keys?: string[];
  /** A label per key, such as `{ pr: "Pull request" }`. A key without one shows capitalized, and `pr` as "PR". */
  labels?: Record<string, string>;
  /** Puts the box at the top of a document that has no `::properties`. Default true. */
  top?: boolean;
  /** The language of the dates' words and format, such as `"de-DE"`. Default English. */
  locale?: string;
}

export type PropertiesMeta = {
  /** One readable sentence per problem with the properties. Empty when there are none. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type Issue = { rule: `comark/properties/${string}`; message: string };

const KEYS = ["status", "pr", "author", "date", "tags"];
const LABELS = new Map([
  ["pr", "PR"],
  ["url", "URL"],
]);
// GitHub's and GitLab's pull requests, merge requests, and issues, shown as `owner/repo#123`.
const REFERENCE =
  /^https:\/\/(?:www\.)?(?:github\.com|gitlab\.com)\/([\w.-]+\/[\w.-]+)\/(?:-\/)?(?:pull|issues|merge_requests)\/(\d+)\/?(?:[?#].*)?$/;

const labelOf = (key: string, labels: Record<string, string>) =>
  labels[key] ??
  LABELS.get(key) ??
  (key.charAt(0).toUpperCase() + key.slice(1)).replace(/[-_]+/g, " ");

function link(href: string) {
  const reference = REFERENCE.exec(href);
  const url = new URL(href);
  const text = reference
    ? `${reference[1]}#${reference[2]}`
    : `${url.host.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}`;
  return ["a", { href: url.href }, text] satisfies ElementNode;
}

// A date, or a date and time, in ISO form. The time and its offset are optional.
const DATE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?)?$/i;
const KINDS = new Map([
  ["status", "status"],
  ["pr", "pr"],
  ["author", "person"],
  ["date", "date"],
  ["tags", "tags"],
]);

/** What the row's icon shows: the key's own for the default keys, otherwise one for the kind of value. */
function kindOf(key: string, value: unknown): string {
  const own = KINDS.get(key);
  if (own) return own;
  if (Array.isArray(value)) return "tags";
  if (Number.isFinite(value)) return "number";
  if (value === true || value === false) return "boolean";
  const text = String(value);
  if (DATE.test(text)) return "date";
  return /^https?:\/\//.test(text) ? "link" : "text";
}

// Building a formatter is slow, and a streamed document writes its date again on every chunk.
const formats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string): Intl.DateTimeFormat {
  let format = formats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    if (formats.size >= 32) formats.delete(formats.keys().next().value!);
    formats.set(locale, format);
  }
  return format;
}

/**
 * A date or an instant in comark-time's markup: a `time` that keeps the value for machines, with a tooltip. The words
 * depend on when and where it's read, so the server writes the date with its year, which reads right in any cached
 * copy, and the script after the box (or the component, once mounted) turns it into "2 days ago" in the reader's
 * browser. A time without an offset is UTC.
 */
function dateNode(text: string, locale: string | undefined): ElementNode {
  const time = describeTime(text, { locale, timeZone: "UTC", threshold: "none" });
  if (!time) return ["span", {}, text];
  const label = dateFormat(locale ?? "en-US").format(new Date(time.datetime));
  // getRandomValues is available on HTTP origins too; randomUUID requires HTTPS.
  const id = `cfm-${Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) =>
    word.toString(16).padStart(8, "0"),
  ).join("")}`;
  return [
    "time",
    {
      class: "ctm",
      datetime: time.datetime,
      "data-mode": "absolute",
      tabindex: "0",
      "aria-describedby": id,
      ...(locale ? { lang: locale } : {}),
    },
    label,
    ["span", { class: "ctm-tip", role: "tooltip", id }, ["span", { class: "ctm-pill" }, time.tip]],
  ];
}

/** A frontmatter value as nodes: text, a link for an http(s) URL, or one tag per item of a list of those. */
function valueOf(value: unknown, nested = false): Node[] | undefined {
  if (Array.isArray(value)) {
    if (nested) return;
    const items = value.map((item) => valueOf(item, true));
    if (items.some((item) => item === undefined)) return;
    // A link draws its own pill once comark-chips makes it a chip, so only plain items get a tag.
    return items.map((item): Node =>
      item?.length === 1 && isElement(item[0]) && item[0][0] === "a"
        ? item[0]
        : ["span", { class: "cfm-tag" }, ...(item ?? [])],
    );
  }
  const text = scalar(value);
  if (text === undefined) return;
  return /^https?:\/\/\S+$/.test(text) && URL.canParse(text) ? [link(text)] : [text];
}

/**
 * The rows of the properties box for a document's frontmatter, as `div` nodes of a `dt` and a `dd`, and a problem for
 * each value it can't show. An editor uses it to show the same box above the text.
 */
export function rowsOf(
  frontmatter: Record<string, unknown>,
  options: PropertiesOptions = {},
): { rows: ElementNode[]; issues: Issue[] } {
  const keys = options.keys ?? KEYS;
  const labels = options.labels ?? {};
  const issues: Issue[] = [];
  const rows: ElementNode[] = [];
  let locale = options.locale;
  if (locale !== undefined) {
    try {
      Intl.getCanonicalLocales(locale);
    } catch {
      locale = undefined;
      issues.push({
        rule: "comark/properties/invalid-locale",
        message:
          "properties: `locale` is not a valid language tag, so dates are in English. Use a tag such as `de-DE`, or leave `locale` unset.",
      });
    }
  }
  for (const key of keys) {
    const value: unknown = frontmatter[key];
    if (
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0)
    )
      continue;
    const nodes = valueOf(value);
    if (!nodes) {
      issues.push({
        rule: "comark/properties/invalid-value",
        message: `properties: \`${key}\` in the frontmatter is neither text, a number, a link, nor a list of them, so it isn't shown. Write it as one of those.`,
      });
      continue;
    }
    const kind = kindOf(key, value);
    const text = scalar(value);
    const shown: Node[] =
      kind === "status" && text !== undefined
        ? [["span", { class: "cfm-status" }, ...nodes]]
        : kind === "date" && text !== undefined && DATE.test(text)
          ? [dateNode(text, locale)]
          : nodes;
    rows.push([
      "div",
      { "data-key": key, "data-kind": kind },
      ["dt", {}, labelOf(key, labels)],
      ["dd", {}, ...shown],
    ]);
  }
  return { rows, issues };
}

// Streaming reuses finished boxes. Keep each block's diagnostics, or null for a box added automatically.
const boxes = new WeakMap<ElementNode, Issue[] | null>();

/**
 * Shows chosen frontmatter keys, such as a review document's status, pull request, author, date, and tags, as a box of
 * properties where `::properties` sits, or at the top of the document. Problems are added to `meta.issues`.
 */
export default defineComarkPlugin<PropertiesOptions, PropertiesMeta>((options = {}) => ({
  name: "comark-properties",
  post(state) {
    const { tree } = state;
    const keys = options.keys ?? KEYS;
    const { rows, issues } = rowsOf(tree.frontmatter, options);
    let placed = 0;
    let automatic: ElementNode | undefined;
    walk(tree.nodes, (node) => {
      if (node[0] !== "properties") return;
      const previous = boxes.get(node);
      if (previous === null) {
        automatic = node;
        return false;
      }
      const name = `\`::properties\` ${++placed}`;
      if (previous) {
        issues.push(...previous);
        return false;
      }
      const start = issues.length;
      if (childrenOf(node).some(isContent))
        issues.push({
          rule: "comark/properties/content-dropped",
          message: `${name} drops the content inside it. Close the block with \`::\` on the line after it, and write text outside it.`,
        });
      for (const key of Object.keys(node[1])) {
        if (key === "$") continue;
        const prop = key.replace(/^:/, "");
        if (prop !== "id" && prop !== "class")
          issues.push({
            rule: "comark/properties/unknown-prop",
            message: `${name}: \`${prop}\` isn't a prop of \`::properties\`, so it's ignored. Choose the keys with the plugin's \`keys\` option.`,
          });
      }
      if (!rows.length)
        issues.push({
          rule: "comark/properties/nothing-to-show",
          message: `${name} has nothing to show: the frontmatter has none of ${keys.map((key) => `\`${key}\``).join(", ")}. Add one, or remove the block.`,
        });
      const box: ElementNode = [
        "properties",
        {},
        ...(placed === 1 ? rows : rowsOf(tree.frontmatter, options).rows),
      ];
      boxes.set(box, issues.slice(start));
      return box;
    });
    if (automatic && placed) tree.nodes = tree.nodes.filter((node) => node !== automatic);
    if (!automatic && !placed && rows.length && options.top !== false) {
      const box: ElementNode = ["properties", {}, ...rows];
      boxes.set(box, null);
      tree.nodes.unshift(box);
    }
    report(tree.meta, issues);
  },
}));
