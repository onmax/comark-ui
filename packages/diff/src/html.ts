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

// Lucide's git-pull-request (ISC).
const PULL = `<svg class="cd-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/></svg>`;
// A real element rather than a pseudo-element, so the motion layer can turn it.
const CHEVRON = '<span class="cd-chevron" aria-hidden="true" data-motion-chevron></span>';
const counts = (added: number, removed: number) =>
  `<span class="cd-counts"><span class="cd-added">+${added}</span> <span class="cd-removed">−${removed}</span></span>`;
const STATUS: Record<PullFile["status"], string> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
  modified: "",
};

async function rowHtml(row: PullRow, state: State) {
  if (row.kind === "hunk")
    return `<tr class="cd-hunk"><td class="cd-num" colspan="2"></td><td class="cd-line">@@ -${row.old},${row.oldLines} +${row.new},${row.newLines} @@${row.context ? ` <span>${escapeHtml(row.context)}</span>` : ""}</td></tr>`;
  const number = (value?: number) =>
    `<td class="cd-num"${value === undefined ? "" : ` data-line="${value}"`}></td>`;
  return `<tr class="cd-${row.kind}"${row.old === undefined ? "" : ` data-old="${row.old}"`}${row.new === undefined ? "" : ` data-new="${row.new}"`}>${number(row.old)}${number(row.new)}<td class="cd-line">${await state.flow(["p", {}, ...row.nodes], state)}</td></tr>`;
}

// Each file is a disclosure of its own, open unless it's generated, with its rows in the same table `::diff` draws.
// `data-path` and each row's `data-old` and `data-new` let a host pin a comment to a line.
async function fileHtml(file: PullFile, state: State) {
  const status = STATUS[file.status];
  const head =
    `<summary class="cd-pull-file-head">${CHEVRON}<span class="cd-heading"><span class="cd-path">${file.from ? `${escapeHtml(file.from)} → ` : ""}${escapeHtml(file.path)}</span></span>` +
    `${status ? `<span class="cd-status" data-status="${file.status}">${status}</span>` : ""}${counts(file.added, file.removed)}</summary>`;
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
  return `<details class="cd-pull-file" data-not-typeset id="${file.id}" data-path="${attr(file.path)}"${file.generated ? "" : " open"}>${head}${body}</details>`;
}

// One disclosure, closed unless the block sets `open`, so a long change doesn't push the rest of the document down.
// Inside: the files grouped by scope, each scope with its summary, after a list of every file that links to it.
const pull: NodeHandler = async (node, state) => {
  const model = readPull(node, state.renderData);
  const title = model.title ?? "Code changes";
  const files = `${model.files} ${model.files === 1 ? "file" : "files"}`;
  const head =
    `<summary class="cd-pull-head" data-not-typeset>${PULL}<span class="cd-heading"><span class="cd-label">${escapeHtml(title)}</span><span class="cd-file">${files}</span></span>` +
    `${counts(model.added, model.removed)}${CHEVRON}</summary>`;
  const list = model.scopes
    .flatMap((scope) => scope.files)
    .map(
      (file) =>
        `<li><a href="#${file.id}">${escapeHtml(file.path)}</a>${counts(file.added, file.removed)}</li>`,
    )
    .join("");
  const scopes = await each(model.scopes, async (scope) => {
    const heading = scope.title
      ? `<p class="cd-scope-title" data-not-typeset>${escapeHtml(scope.title)}</p>`
      : "";
    const summary = scope.summary.length
      ? `<div class="cd-scope-summary">${await state.flow(["div", {}, ...scope.summary], state)}</div>`
      : "";
    return `<section class="cd-scope">${heading}${summary}${await each(scope.files, (file) => fileHtml(file, state))}</section>`;
  });
  const link = model.href
    ? `<p class="cd-pull-link" data-not-typeset><a href="${attr(model.href)}">${escapeHtml(model.href.replace(/^https?:\/\/(?:www\.)?/, ""))}</a></p>`
    : "";
  return (
    `${styles(state)}<details class="cd-pull" data-comark-frame${model.open ? " open" : ""}>${head}` +
    `<div class="cd-pull-body">${link}${model.files > 1 ? `<ul class="cd-files" data-not-typeset aria-label="Changed files">${list}</ul>` : ""}${scopes}</div></details>`
  );
};

// A scope only means something inside its `::pull`, which draws it; one outside is reported and left out.
const scope: NodeHandler = async () => "";

/** The HTML renderer for `::diff` and `::pull`. Pass it as `components`; it inlines the styles once per document. */
export const components: Record<"diff" | "pull" | "scope", NodeHandler> = { diff, pull, scope };
