import type { NodeHandler, State } from "comark";
import { escapeHtml } from "comark/utils";
import { readPull, type PullFile, type PullRow } from "./pull.ts";
import { readDiff } from "./read.ts";
import { css } from "./styles.ts";
import { attr } from "../../../shared/html.ts";

export { default } from "./index.ts";
export type { DiffMeta } from "./index.ts";

// Each render gets a fresh `state.context`, so a document carries the styles once.
const styled = new WeakSet<object>();
const pullCounts = new WeakMap<object, number>();
function styles(state: State) {
  if (styled.has(state.context)) return "";
  styled.add(state.context);
  return `<style data-comark-diff>${css}</style>`;
}

// Comark restores shared render state after each node, so rows render one at a time to keep the output deterministic.
async function each<T>(items: T[], render: (item: T) => Promise<string>) {
  let html = "";
  for (const item of items) html += await render(item);
  return html;
}

// Lucide's file-diff (ISC).
const FILE_DIFF = `<svg class="cd-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M9 10h6"/><path d="M12 13V7"/><path d="M9 17h6"/></svg>`;

// A table, so the line numbers stay beside their lines however long the code is. The numbers and the + and − come
// from CSS, so a copied selection holds only the code. The table keeps the first block's Shiki class for the token
// colors. Each line renders as a paragraph's children, which the renderer keeps on one line, where a cell would indent
// its `ins` and `del`. The header uses spans, since a host's rules for `code` and `strong` would beat the plugin's.
const diff: NodeHandler = async (node, state) => {
  const { file, label, line, rows, code } = readDiff(node, [], state.renderData);
  const count = (kind: string) => rows.filter((row) => row.kind === kind).length;
  const number = (value?: number) =>
    `<td class="cd-num"${value === undefined ? "" : ` data-line="${value}"`}></td>`;
  const body = await each(
    rows,
    async (row) =>
      `<tr class="cd-${row.kind}"${row.highlight ? " data-highlight" : ""}>${line === undefined ? "" : number(row.old) + number(row.new)}<td class="cd-line">${await state.flow(["p", {}, ...row.nodes], state)}</td></tr>`,
  );
  const header = [
    FILE_DIFF,
    `<span class="cd-heading">${[
      label && `<span class="cd-label">${escapeHtml(label)}</span>`,
      file && `<span class="cd-file">${escapeHtml(file)}</span>`,
    ]
      .filter(Boolean)
      .join("")}</span>`,
    `<span class="cd-counts"><span class="cd-added">+${count("add")}</span> <span class="cd-removed">−${count("del")}</span></span>`,
  ]
    .filter(Boolean)
    .join("");
  const classes = ["cd-code", code.class].filter(Boolean).join(" ");
  return (
    `${styles(state)}<figure class="cd" data-comark-frame data-not-typeset><figcaption>${header}</figcaption>` +
    `<div class="cd-scroll" tabindex="0" role="region" aria-label="${attr(file ? `Code changes in ${file}` : "Code changes")}"><table class="${attr(classes)}"${code.style ? ` style="${attr(code.style)}"` : ""}><tbody>${body}</tbody></table></div></figure>`
  );
};

// Lucide's git-pull-request, file, and folder (ISC).
const PULL = `<svg class="cd-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/></svg>`;
const FILE = `<svg class="cd-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.7.7l3.6 3.6A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/></svg>`;
const FOLDER = `<svg class="cd-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
// A real element rather than a pseudo-element, so the motion layer can turn it.
const CHEVRON = '<span class="cd-chevron" aria-hidden="true" data-motion-chevron></span>';
const counts = (added: number, removed: number) =>
  `<span class="cd-counts">${added ? `<span class="cd-added">+${added}</span>` : ""}${removed ? `<span class="cd-removed">−${removed}</span>` : ""}</span>`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
// One letter per file, as a review's file list shows it, with its word for a screen reader.
const LETTER: Record<PullFile["status"], [string, string]> = {
  added: ["A", "Added"],
  deleted: ["D", "Deleted"],
  renamed: ["R", "Renamed"],
  modified: ["M", "Modified"],
};
const letter = (file: PullFile) =>
  `<abbr class="cd-status" data-status="${file.status}" title="${LETTER[file.status][1]}">${LETTER[file.status][0]}</abbr>`;

// How big a file's change is, as a T-shirt size, so a reviewer sees in the tree where the weight is.
const SIZES: [number, string][] = [
  [10, "XS"],
  [30, "S"],
  [100, "M"],
  [500, "L"],
  [Infinity, "XL"],
];
const size = (file: PullFile) => {
  const lines = file.added + file.removed;
  const label = SIZES.find(([below]) => lines < below)![1];
  return `<span class="cd-size" data-size="${label.toLowerCase()}" title="${plural(lines, "line")} changed">${label}</span>`;
};

// A pull request's link reads as its number when it has one, as GitHub, GitLab, and Bitbucket write it.
const refOf = (href: string) => {
  const path = URL.parse(href)?.pathname ?? "";
  const number = /\/(?:pull|merge_requests|pull-requests)\/(\d+)\/?$/.exec(path)?.[1];
  return number ? `#${number}` : href.replace(/^https?:\/\/(?:www\.)?/i, "");
};

// A folder and a file name, the folder quieter, as a review lists a path.
const pathHtml = (path: string) => {
  const at = path.lastIndexOf("/") + 1;
  return `<span class="cd-path">${at ? `<span class="cd-dir">${escapeHtml(path.slice(0, at))}</span>` : ""}<span class="cd-name">${escapeHtml(path.slice(at))}</span></span>`;
};

// Lucide's circle-minus (ISC), after a line git says ends its file without a newline. It holds no text, so a copied
// selection doesn't take it.
const NO_NEWLINE = `<svg class="cd-eof" viewBox="0 0 24 24" role="img" aria-label="No newline at end of file"><title>No newline at end of file</title><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/></svg>`;

// One column of line numbers, as a review shows them: a removed line's old number, any other line's new one. Both
// stay in `data-old` and `data-new`, so a host can pin a comment to either side.
async function rowHtml(row: PullRow, state: State) {
  if (row.kind === "hunk")
    return `<tr class="cd-hunk" data-old="${row.old}" data-new="${row.new}"><td class="cd-num"></td><td class="cd-line">${row.context ? escapeHtml(row.context) : ""}</td></tr>`;
  const line = row.kind === "del" ? row.old : row.new;
  const change = row.kind === "del" ? "Removed" : row.kind === "add" ? "Added" : "";
  const label = change ? ` aria-label="${change} line ${line}"` : "";
  const sign = `<span class="cd-sign" aria-hidden="true">${row.kind === "del" ? "−" : row.kind === "add" ? "+" : ""}</span>`;
  return `<tr class="cd-${row.kind}"${row.old === undefined ? "" : ` data-old="${row.old}"`}${row.new === undefined ? "" : ` data-new="${row.new}"`}><td class="cd-num"${line === undefined ? "" : ` data-line="${line}"`}${label}>${sign}</td><td class="cd-line">${await state.flow(["p", {}, ...row.nodes], state)}${row.eof ? NO_NEWLINE : ""}</td></tr>`;
}

// Each file folds on its own, open unless it's generated, with its rows in the table `::diff` draws.
async function fileHtml(file: PullFile, state: State) {
  const head =
    `<summary class="cd-pull-file-head">${CHEVRON}${file.from ? `<span class="cd-path cd-from">${escapeHtml(file.from)} →</span>` : ""}${pathHtml(file.path)}` +
    `${counts(file.added, file.removed)}${letter(file)}</summary>`;
  const note = file.binary
    ? "Binary file, not shown."
    : !file.rows.length
      ? file.from
        ? "Renamed without changes."
        : "No lines changed."
      : "";
  const classes = ["cd-code", file.code.class].filter(Boolean).join(" ");
  const body = note
    ? `<p class="cd-note">${note}</p>`
    : `<div class="cd-scroll" tabindex="0" role="region" aria-label="${attr(`Changes in ${file.path}`)}"><table class="${attr(classes)}"${file.code.style ? ` style="${attr(file.code.style)}"` : ""}><tbody>${await each(file.rows, (row) => rowHtml(row, state))}</tbody></table></div>`;
  return `<details class="cd-pull-file" data-comark-frame data-not-typeset id="${file.id}" data-path="${attr(file.path)}"${file.generated ? "" : " open"}>${head}${body}</details>`;
}

type Folder = { name: string; folders: Map<string, Folder>; files: PullFile[] };

// The scope's files as a tree of folders, a folder with nothing but one folder in it joined to it, as `a/b`.
function treeOf(files: PullFile[]): Folder {
  const root: Folder = { name: "", folders: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let folder = root;
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.get(part);
      if (!next) folder.folders.set(part, (next = { name: part, folders: new Map(), files: [] }));
      folder = next;
    }
    folder.files.push(file);
  }
  const join = (folder: Folder): Folder => {
    let current = folder;
    while (current.files.length === 0 && current.folders.size === 1) {
      const [only] = current.folders.values();
      current = { ...only!, name: `${current.name}/${only!.name}` };
    }
    return {
      ...current,
      folders: new Map([...current.folders].map(([key, each]) => [key, join(each)])),
    };
  };
  return { ...root, folders: new Map([...root.folders].map(([key, each]) => [key, join(each)])) };
}

function treeHtml(folder: Folder): string {
  const folders = [...folder.folders.values()]
    .map(
      (each) =>
        `<li><span class="cd-tree-row">${FOLDER}<span class="cd-tree-name">${escapeHtml(each.name)}</span></span>${treeHtml(each)}</li>`,
    )
    .join("");
  const files = folder.files
    .map(
      (file) =>
        `<li><a class="cd-tree-row" href="#${file.id}">${FILE}<span class="cd-tree-name">${escapeHtml(file.path.slice(file.path.lastIndexOf("/") + 1))}</span>${size(file)}</a></li>`,
    )
    .join("");
  return `<ul>${folders}${files}</ul>`;
}

// One disclosure, closed unless the block sets `open`, so a long change doesn't push the rest of the document down.
// Open, it reads like a review guide: the scopes in a row, then each scope with its summary and a tree of its files
// beside them, and the files' changes.
const pull: NodeHandler = async (node, state) => {
  const instance = (pullCounts.get(state.context) ?? 0) + 1;
  pullCounts.set(state.context, instance);
  const model = readPull(node, state.renderData);
  for (const scope of model.scopes) {
    for (const file of scope.files) file.id = `cd-${instance}x${file.id}`;
  }
  const title = model.title ?? "Code changes";
  const sum = (files: PullFile[], key: "added" | "removed") =>
    files.reduce((total, file) => total + file[key], 0);
  const meta = (files: PullFile[]) =>
    `<span class="cd-meta">${counts(sum(files, "added"), sum(files, "removed"))}<span>${plural(files.length, "file")}</span></span>`;
  // The link sits with the counts, so the open block starts with its code instead of a line of URL.
  const link = model.href
    ? `<a class="cd-pull-ref" href="${attr(model.href)}" title="${attr(model.href)}">${escapeHtml(refOf(model.href))}</a>`
    : "";
  const all = model.scopes.flatMap((scope) => scope.files);
  const head =
    `<summary class="cd-pull-head" data-not-typeset>${PULL}<span class="cd-title">${escapeHtml(title)}</span>` +
    `<span class="cd-meta">${counts(sum(all, "added"), sum(all, "removed"))}<span>${plural(all.length, "file")}</span>${link}</span>${CHEVRON}</summary>`;
  const ids = model.scopes.map((_, at) => `cd-scope-${instance}x${at + 1}`);
  const nav =
    model.scopes.length > 1
      ? `<nav class="cd-scopes" data-not-typeset aria-label="Scopes">${model.scopes
          .map(
            (scope, at) =>
              `<a href="#${ids[at]}"><span class="cd-scope-name">${escapeHtml(scope.title ?? "Other changes")}</span>${meta(scope.files)}</a>`,
          )
          .join("")}</nav>`
      : "";
  const scopes = await each(model.scopes, async (scope) => {
    const at = model.scopes.indexOf(scope);
    // With several scopes, the row above already names this one and counts its lines.
    const heading =
      scope.title && !nav
        ? `<p class="cd-scope-title" data-not-typeset>${escapeHtml(scope.title)}</p>${meta(scope.files)}`
        : "";
    const summary = scope.summary.length
      ? `<div class="cd-scope-summary">${await state.flow(["div", {}, ...scope.summary], state)}</div>`
      : "";
    const tree = scope.files.length
      ? `<nav class="cd-tree" data-not-typeset aria-label="${attr(`Files${scope.title ? ` in ${scope.title}` : ""}`)}">${treeHtml(treeOf(scope.files))}</nav>`
      : "";
    const head = heading || summary ? `<div class="cd-scope-head">${heading}${summary}</div>` : "";
    return `<section class="cd-scope" id="${ids[at]}">${head}<div class="cd-scope-body">${tree}<div class="cd-files">${await each(scope.files, (file) => fileHtml(file, state))}</div></div></section>`;
  });
  return (
    `${styles(state)}<details class="cd-pull"${model.open ? " open" : ""}>${head}` +
    `<div class="cd-pull-body">${nav}${scopes}</div></details>`
  );
};

// A scope only means something inside its `::pull`, which draws it; one outside is reported and left out.
const scope: NodeHandler = async () => "";

/** The HTML renderer for `::diff` and `::pull`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"diff" | "pull" | "scope", NodeHandler> = { diff, pull, scope };
