import type { ElementNode, Node } from "comark";
import { lines, pair, MAX_CELLS, type DiffRow } from "./read.ts";
import type { Issue } from "./schema.ts";
import { isGenerated, languageOf, readUnified, type FileStatus } from "./unified.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { text } from "../../../shared/text.ts";
import { propsOf, type Data } from "../../../shared/props.ts";

/** A line, with `eof` when git says it ends its file without a newline. */
export type PullLine = DiffRow & { eof: boolean };

/** A line, or the `@@` line that starts a hunk at lines `old` and `new`. */
export type PullRow = PullLine | { kind: "hunk"; old: number; new: number; context: string };

export interface PullFile {
  path: string;
  from?: string;
  status: FileStatus;
  binary: boolean;
  /** A lockfile, a build, or a minified file: its diff starts closed. */
  generated: boolean;
  /** The file's fragment suffix within its pull. */
  id: string;
  added: number;
  removed: number;
  rows: PullRow[];
  /** Its code block's `class` and `style`, which carry Shiki's theme. */
  code: { class?: string; style?: string };
}

export interface PullScope {
  title?: string;
  /** What the scope's author wrote beside its diff, rendered above its files. */
  summary: Node[];
  files: PullFile[];
}

export interface Pull {
  title?: string;
  href?: string;
  open: boolean;
  scopes: PullScope[];
  files: number;
  added: number;
  removed: number;
}

/** The word a file fence carries its hunks in, so the renderer can put each line back in its hunk. */
const META = "cd-pull";
const SUBMODULE = "cd-pull-submodule";
/**
 * The word on the fence after a file's, holding the code before the change. Shiki reads each side on its own, so a
 * removed line that opens a string or a comment doesn't color the added lines after it.
 */
const OLD = "cd-pull-old";
type Encoded = {
  path: string;
  from?: string;
  status: FileStatus;
  binary: boolean;
  hunks: { old: number; new: number; context: string; kinds: string }[];
  /** Whether the next fence holds the old side. */
  split: boolean;
  unread?: string;
};

// `path|from|status|binary|split|unread|old,new,kinds,context;…`, each text part URI-encoded so it holds no `|`, `,`,
// `;`, or `"`.
const encode = (file: Encoded) =>
  [
    encodeURIComponent(file.path),
    encodeURIComponent(file.from ?? ""),
    file.status,
    file.binary ? "1" : "",
    file.split ? "1" : "",
    encodeURIComponent(file.unread ?? ""),
    file.hunks
      .map((hunk) => `${hunk.old},${hunk.new},${hunk.kinds},${encodeURIComponent(hunk.context)}`)
      .join(";"),
  ].join("|");

const STATUSES = new Map<string, FileStatus>(
  (["added", "deleted", "renamed", "modified"] as const).map((status) => [status, status]),
);
const ENCODED =
  /^([^|]+)\|([^|]*)\|(\w+)\|(1?)\|(1?)\|([^|]*)\|((?:\d+,\d+,[sdaSDA]*,[^,;|]*)(?:;\d+,\d+,[sdaSDA]*,[^,;|]*)*|)$/;

function decodeText(source: string): Encoded | undefined {
  const match = ENCODED.exec(source);
  const status = match && STATUSES.get(match[3]!);
  if (!match || !status) return;
  try {
    return {
      path: decodeURIComponent(match[1]!),
      from: match[2] ? decodeURIComponent(match[2]) : undefined,
      status,
      binary: match[4] === "1",
      split: match[5] === "1",
      unread: match[6] ? decodeURIComponent(match[6]) : undefined,
      hunks: match[7]
        ? match[7].split(";").map((part) => {
            const [old, next, kinds, context] = part.split(",");
            return {
              old: Number(old),
              new: Number(next),
              kinds: kinds!,
              context: decodeURIComponent(context!),
            };
          })
        : [],
    };
  } catch {
    // A hand-written word with a broken escape isn't one `splitFences` wrote.
    return undefined;
  }
}

type Token = { type: string; tag: string; info: string; content: string; nesting: number };

/**
 * Turns each ```diff fence inside a `::pull` into one fence per file, in that file's language with git's signs taken
 * off, so Shiki highlights it like the file itself. Runs before any plugin's `post`.
 */
export function splitFences(tokens: Token[]) {
  let depth = 0;
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at]!;
    if (token.type === "mdc_block_open" && token.tag === "pull") depth++;
    else if (token.type === "mdc_block_close" && token.tag === "pull") depth--;
    if (!depth || token.type !== "fence" || !/^(?:diff|patch)(?:\s|$)/i.test(token.info.trim()))
      continue;
    const { files, submodules } = readUnified(token.content);
    if (!files.length && !submodules.size) continue;
    // SAFETY: a copy of a markdown-it token, made from its own prototype, is a token with the same fields.
    const fence = (info: string, code: string[]) =>
      Object.assign(Object.create(Object.getPrototypeOf(token)) as Token, token, {
        info,
        content: code.join("\n") + "\n",
      });
    const fences = files.flatMap((file) => {
      const language = languageOf(file.path);
      const kinds = file.hunks.map((hunk) => hunk.kinds.toLowerCase()).join("");
      // One side alone reads in order, and plain text has no state to carry.
      const split = language !== "text" && kinds.includes("a") && kinds.includes("d");
      const info = `${language} ${META}="${encode({ ...file, split })}"`;
      if (!split) return [fence(info, file.code)];
      const side = (skip: string) => file.code.filter((_, at) => kinds[at] !== skip);
      return [fence(info, side("d")), fence(`${language} ${OLD}`, side("a"))];
    });
    for (const path of submodules)
      fences.push(fence(`text ${SUBMODULE}="${encodeURIComponent(path)}"`, []));
    tokens.splice(at, 1, ...fences);
    at += fences.length - 1;
  }
}

function decode(pre: ElementNode) {
  const match = new RegExp(`(?:^|\\s)${META}="([^"]*)"`).exec(text(pre[1].meta));
  return match ? decodeText(match[1]!) : undefined;
}

function submoduleOf(node: Node) {
  if (!isElement(node) || node[0] !== "pre") return;
  const match = new RegExp(`(?:^|\\s)${SUBMODULE}="([^"]+)"`).exec(text(node[1].meta));
  if (!match) return;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return undefined;
  }
}

// A code block that isn't a diff's file is reported and left out, rather than shown as the scope's summary.
const isCode = (node: Node) => isElement(node) && node[0] === "pre";
const fileOf = (node: Node) =>
  isElement(node) && node[0] === "pre" && decode(node) !== undefined ? node : undefined;
const isOld = (node: Node | undefined): node is ElementNode =>
  isElement(node) &&
  node[0] === "pre" &&
  new RegExp(`(?:^|\\s)${OLD}(?:\\s|$)`).test(text(node[1].meta));

// Each file's block with the block after it that holds its old side, when it has one.
function filesIn(nodes: Node[]) {
  const files = new Map<ElementNode, ElementNode | undefined>();
  nodes.forEach((node, at) => {
    const pre = fileOf(node);
    if (!pre) return;
    const next = nodes.slice(at + 1).find((each) => isElement(each) || text(each).trim());
    files.set(pre, decode(pre)!.split && isOld(next) ? next : undefined);
  });
  return files;
}

function readFile(
  pre: ElementNode,
  oldPre: ElementNode | undefined,
  budget: { cells: number },
  index: number,
): PullFile {
  // SAFETY: `fileOf` only passes a block `decode` reads.
  const encoded = decode(pre)!;
  const code = lines(pre);
  const before = oldPre ? lines(oldPre) : code;
  const rows: PullRow[] = [];
  let at = 0;
  let atOld = 0;
  let added = 0;
  let removed = 0;
  for (const { old, new: next, context, kinds } of encoded.hunks) {
    rows.push({ kind: "hunk", old, new: next, context });
    let oldLine = old;
    let newLine = next;
    let dels: PullLine[] = [];
    let adds: PullLine[] = [];
    const flush = () => {
      for (let k = 0; k < Math.min(dels.length, adds.length); k++) pair(dels[k]!, adds[k]!, budget);
      // One push per row: spreading a lockfile's thousands of lines passes more arguments than the engine allows.
      for (const row of [dels, adds].flat()) rows.push(row);
      dels = [];
      adds = [];
    };
    for (const letter of kinds) {
      const kind = letter.toLowerCase();
      const eof = letter !== kind;
      // Comark drops a fence's last line when it's empty, so a missing line is a blank one.
      const nodes = (kind === "d" && oldPre ? before[atOld++] : code[at++]) ?? [];
      if (kind === "s" && oldPre) atOld++;
      if (kind === "d") {
        dels.push({ kind: "del", old: oldLine++, nodes, highlight: false, eof });
        removed++;
      } else if (kind === "a") {
        adds.push({ kind: "add", new: newLine++, nodes, highlight: false, eof });
        added++;
      } else {
        flush();
        rows.push({ kind: "same", old: oldLine++, new: newLine++, nodes, highlight: false, eof });
      }
    }
    flush();
  }
  return {
    path: encoded.path,
    from: encoded.from,
    status: encoded.status,
    binary: encoded.binary,
    generated: isGenerated(encoded.path),
    id: `file${index}`,
    added,
    removed,
    rows,
    code: { class: text(pre[1].class) || undefined, style: text(pre[1].style) || undefined },
  };
}

/** Reads a `::pull` node: its scopes, each with its summary and the files its diff changes. */
export function readPull(node: ElementNode, data: Data): Pull {
  const attrs = propsOf(node, data);
  const budget = { cells: MAX_CELLS };
  const scopes: PullScope[] = [];
  let nextFile = 0;
  let loose: PullScope | undefined;
  const children = childrenOf(node);
  const files = filesIn(children);
  for (const child of children) {
    if (isElement(child) && child[0] === "scope") {
      loose = undefined;
      const content = childrenOf(child);
      scopes.push({
        title: text(propsOf(child, data).title) || undefined,
        summary: content.filter((each) => !isCode(each) && (isElement(each) || text(each))),
        files: [...filesIn(content)].map(([pre, old]) => readFile(pre, old, budget, ++nextFile)),
      });
    } else if (isElement(child) && files.has(child)) {
      if (!loose) scopes.push((loose = { summary: [], files: [] }));
      loose.files.push(readFile(child, files.get(child), budget, ++nextFile));
    } else if (!isCode(child) && (isElement(child) || text(child))) {
      if (!loose) scopes.push((loose = { summary: [], files: [] }));
      loose.summary.push(child);
    }
  }
  const all = scopes.flatMap((scope) => scope.files);
  const open = attrs.open;
  return {
    title: text(attrs.title) || undefined,
    href: /^https?:\/\//i.test(text(attrs.href)) ? text(attrs.href) : undefined,
    open: open === true || open === "" || open === "true",
    scopes,
    files: all.length,
    added: all.reduce((sum, file) => sum + file.added, 0),
    removed: all.reduce((sum, file) => sum + file.removed, 0),
  };
}

const PULL_PROPS = ["title", "href", "open"];
const SCOPE_PROPS = ["title"];
const NATIVE = /^(?:id|class|style|data-.+|aria-.+)$/i;

function unknown(node: ElementNode, valid: string[], block: string, issues: Issue[]) {
  for (const key of Object.keys(node[1])) {
    const name = key.replace(/^:/, "");
    if (name === "$" || NATIVE.test(name) || valid.includes(name)) continue;
    issues.push({
      rule: "comark/diff/pull-unknown-prop",
      message: `${block}: \`${name}\` isn't a valid prop. Valid props: ${valid.join(", ")}.`,
    });
  }
}

/** Every problem in a document's pulls and scopes. */
export function checkPulls(nodes: Node[], issues: Issue[]) {
  let pulls = 0;
  let scopes = 0;
  const checkFences = (nodes: Node[], block: string) => {
    const files = filesIn(nodes);
    for (const pre of nodes) {
      if (!isElement(pre) || pre[0] !== "pre") continue;
      const submodule = submoduleOf(pre);
      const unread = files.has(pre) && decode(pre)!.unread;
      if (submodule)
        issues.push({
          rule: "comark/diff/pull-unreadable-diff",
          message: `${block}: it can't draw the submodule summary for \`${submodule}\`. Regenerate the diff with \`git diff --submodule=short\`.`,
        });
      else if (unread)
        issues.push({
          rule: "comark/diff/pull-unreadable-diff",
          message: `${block}: the diff of \`${decode(pre)!.path}\` holds a line git doesn't print, ${JSON.stringify(unread)}. Paste \`git diff\` output as it is, with nothing added between its lines.`,
        });
      else if (!files.has(pre) && ![...files.values()].includes(pre))
        issues.push({
          rule: "comark/diff/pull-unreadable-diff",
          message: `${block}: a ${text(pre[1].language) ? `\`\`\`${text(pre[1].language)}` : "code"} block isn't a git diff it can read. Paste \`git diff\` output, with its \`diff --git\` and \`@@\` lines, into a \`\`\`diff fence.`,
        });
    }
  };
  const walk = (nodes: Node[], inside = false, parent?: string) => {
    for (const node of nodes) {
      if (!isElement(node)) continue;
      const tag = node[0];
      const children = childrenOf(node);
      if (tag === "pull") {
        const block = `\`::pull\` ${++pulls}`;
        unknown(node, PULL_PROPS, block, issues);
        checkFences(children, block);
        const hasDiff = (child: Node) => fileOf(child) || submoduleOf(child);
        if (
          !children.some(
            (child) =>
              hasDiff(child) ||
              (isElement(child) && child[0] === "scope" && childrenOf(child).some(hasDiff)),
          )
        )
          issues.push({
            rule: "comark/diff/pull-missing-diff",
            message: `${block} has no changes to show. Paste the output of \`git diff\` into a \`\`\`diff fence inside it.`,
          });
      } else if (tag === "scope") {
        const block = `\`:::scope\` ${++scopes}`;
        if (!inside)
          issues.push({
            rule: "comark/diff/scope-outside-pull",
            message: `${block} sits outside a \`::pull\`, so nothing draws it. Put it inside the \`::pull\` whose changes it groups.`,
          });
        else if (parent !== "pull")
          issues.push({
            rule: "comark/diff/scope-outside-pull",
            message: `${block} sits inside a \`${parent}\` block, so its \`::pull\` doesn't draw it. Move it up to sit directly inside the \`::pull\`, beside the other scopes.`,
          });
        if (parent === "pull") {
          unknown(node, SCOPE_PROPS, block, issues);
          if (!text(node[1].title) && !node[1][":title"])
            issues.push({
              rule: "comark/diff/scope-missing-title",
              message: `${block} has no title, so the reader can't tell what its files do together. Name it, like \`:::scope{title="Retry failed uploads"}\`.`,
            });
          checkFences(children, block);
        }
      }
      walk(children, inside || tag === "pull", tag);
    }
  };
  walk(nodes);
  return issues;
}
