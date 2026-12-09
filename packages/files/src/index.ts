import type { ElementNode, Node, ParserOptions } from "comark";
import { defineComarkPlugin, parseMarkdown } from "comark";
import { textContent } from "comark/utils";
import type { IconData, Icons } from "comark-icon";
import { FILE_ICONS, fileIcon } from "../../../shared/file-icons.ts";
import { childrenOf, isContent, isElement, walk } from "../../../shared/nodes.ts";
import { report, type Issue } from "../../../shared/issues.ts";
import { pathTree, type PathTree } from "../../../shared/path-tree.ts";
import { dataOf, propsOf } from "../../../shared/props.ts";
import { clip, hash, text } from "../../../shared/text.ts";

export type FilesOptions = {
  /**
   * Icons by file name, such as `{ "nuxt.config.ts": "vscode-icons:file-type-nuxt" }`, or by extension, such as
   * `{ ".vue": "logos:vue" }`, on top of the built-in VS Code icons. Each value is an Iconify name or an image URL.
   */
  icons?: Record<string, string>;
  /**
   * Resolves the icons, from `createIcons()` in comark-icon. Pass the one the page's other plugins use, so they share
   * its `collections` and `fetch`. Without it the tree draws a plain file and folder.
   */
  iconResolver?: Icons;
};

export type FilesMeta = {
  /** One readable sentence per problem with a `::files`. Empty when there are none. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type FilesIssue = Issue<`comark/files/${string}`>;

interface FileEntry {
  path: string;
  note?: string;
  markdown: boolean;
  pre: ElementNode;
  prose: Node[];
  front?: string;
  id: string;
  icon?: IconData;
}

const PROPS = ["selected", "title"];
const ICONS = { folder: "vscode-icons:default-folder-opened", file: "vscode-icons:default-file" };
// A document's own output, which a file shown in a panel must not repeat: the styles, the motion runtime, and the
// wrappers and rails drawn around a whole page. This plugin's own name keeps a `::files` in a file plain text.
const DOCUMENT_PLUGINS = new Set([
  "comark-files",
  "comark-ui-typeset",
  "motion",
  "comark-comments",
  "comark-outline",
  "comark-ui-table-layout",
]);
const MARKDOWN_PATH = /\.(?:md|markdown)$/i;
const MARKDOWN_LANGUAGES = new Set(["md", "markdown"]);
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const NOTE = /\s+#\s+(.*)$/;
const LEADING = /^(?:\.?\/)+/;

/**
 * A file is plain Markdown, where `{name}` is text and `:word` is no component, but Comark reads the first as
 * attributes and drops it. Both are escaped outside code.
 */
function plain(markdown: string) {
  let fence: string | undefined;
  return markdown
    .split("\n")
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (marker?.[1]?.[0] === fence[0] && marker[1].length >= fence.length && !marker[2]?.trim())
          fence = undefined;
        return line;
      }
      if (marker) {
        fence = marker[1];
        return line;
      }
      return line
        .split(/(`[^`]*`)/)
        .map((part, at) =>
          at % 2
            ? part
            : part
                .replaceAll("{", "\\{")
                .replace(
                  /(^|[\s(])(:+)(?=[a-z$])/gi,
                  (_, before: string, colons: string) => before + colons.replaceAll(":", "\\:"),
                ),
        )
        .join("");
    })
    .join("\n");
}

// An icon of its own tag, so comark-icon's plugin leaves it alone, or the plain glyph the styles draw.
const iconNode = (icon: IconData | undefined, kind: "file" | "folder"): Node =>
  icon
    ? [
        "files-icon",
        { src: icon.src, ratio: String(icon.ratio), ...(icon.mask && { mask: "true" }) },
      ]
    : ["span", { class: "cfs-glyph", "data-kind": kind }];

function treeNodes(
  folder: PathTree<FileEntry>,
  uid: string,
  selected: FileEntry | undefined,
  folderIcon?: IconData,
): Node[] {
  const folders = folder.folders.map((each): Node => [
    "li",
    {},
    ["span", { class: "cfs-row" }, iconNode(folderIcon, "folder"), each.name],
    ["ul", {}, ...treeNodes(each, uid, selected, folderIcon)],
  ]);
  const files = folder.files.map((file): Node => [
    "li",
    {},
    [
      "a",
      {
        class: "cfs-row",
        href: `#${uid}-${file.id}`,
        "data-file": file.id,
        title: file.path,
        ...(file === selected && { "aria-current": "page" }),
      },
      iconNode(file.icon, "file"),
      ["span", { class: "cfs-name" }, file.path.slice(file.path.lastIndexOf("/") + 1)],
      ...(file.note ? [["span", { class: "cfs-note" }, file.note] as Node] : []),
    ],
  ]);
  return [...folders, ...files];
}

function panelNode(file: FileEntry, uid: string, selected: boolean): Node {
  const at = file.path.lastIndexOf("/") + 1;
  const view = (name: string, label: string): Node => [
    "button",
    { type: "button", class: "cfs-view", "data-view": name },
    label,
  ];
  const head: Node = [
    "header",
    { class: "cfs-head", "data-not-typeset": "" },
    [
      "span",
      { class: "cfs-path" },
      ...(at ? [["span", { class: "cfs-dir" }, file.path.slice(0, at)] as Node] : []),
      ["span", { class: "cfs-name" }, file.path.slice(at)],
    ],
    ...(file.note ? [["span", { class: "cfs-note" }, file.note] as Node] : []),
    ...(file.markdown
      ? [
          [
            "span",
            { class: "cfs-views", role: "group", "aria-label": "View" },
            view("preview", "Preview"),
            view("source", "Source"),
          ] as Node,
        ]
      : []),
  ];
  const body: Node[] = file.markdown
    ? [
        ...(file.front
          ? [
              [
                "div",
                { class: "cfs-front", "data-not-typeset": "" },
                ...file.front.split("\n").map((line): Node => ["div", {}, line || " "]),
              ] as Node,
            ]
          : []),
        ["div", { class: "cfs-prose" }, ...file.prose],
        ["div", { class: "cfs-source" }, file.pre],
      ]
    : [["div", { class: "cfs-source" }, file.pre]];
  return [
    "section",
    {
      class: "cfs-panel",
      id: `${uid}-${file.id}`,
      ...(file.markdown && { "data-markdown": "" }),
      ...(selected ? {} : { "data-inactive": "" }),
    },
    head,
    ...body,
  ];
}

const plural = (count: number) => `${count} file${count === 1 ? "" : "s"}`;

async function build(
  node: ElementNode,
  number: number,
  prefix: string,
  options: FilesOptions,
  fileIcons: Record<string, string>,
  parser: ParserOptions,
  state: { tree: Parameters<typeof dataOf>[0] },
  issues: FilesIssue[],
) {
  const name = `\`::files\` ${number}`;
  const props = propsOf(node, dataOf(state.tree));
  for (const key of Object.keys(node[1])) {
    const prop = key.replace(/^:/, "");
    if (!PROPS.includes(prop) && prop !== "id" && prop !== "class")
      issues.push({
        rule: "comark/files/unknown-prop",
        message: `${name}: \`${prop}\` isn't a prop of \`::files\`, so it's ignored. Use \`selected\` or \`title\`.`,
      });
  }
  const entries: FileEntry[] = [];
  for (const child of childrenOf(node).filter(isContent)) {
    if (!isElement(child) || child[0] !== "pre") {
      const what = isElement(child)
        ? `the \`${child[0]}\` block`
        : `the text "${clip(child as string)}"`;
      issues.push({
        rule: "comark/files/content-outside-fence",
        message: `${name}: only code blocks go inside. Move ${what} out, or put it in a file's fence.`,
      });
      continue;
    }
    const title = text(child[1].filename);
    // A note rides in the brackets after the path, or after them as the block's meta: ```md [a.md] # the note.
    const note = (
      NOTE.exec(title)?.[1] ?? /^#\s*(.*)$/.exec(text(child[1].meta).trim())?.[1]
    )?.trim();
    const path = title.replace(NOTE, "").replace(LEADING, "");
    if (!path) {
      issues.push({
        rule: "comark/files/missing-path",
        message: `${name}, block ${entries.length + 1}: a code block needs its path. Put it in brackets after the language: \`\`\`md [skills/review/SKILL.md].`,
      });
      continue;
    }
    if (entries.some((each) => each.path === path)) {
      issues.push({
        rule: "comark/files/duplicate-path",
        message: `${name}: two code blocks are titled "${clip(path)}". Paths must differ, so each file has its own place in the tree.`,
      });
      continue;
    }
    // The panel's head names the file, so the code block's own title bar doesn't repeat it.
    delete child[1].filename;
    if (text(child[1].meta).trim().startsWith("#")) delete child[1].meta;
    const markdown =
      MARKDOWN_LANGUAGES.has(text(child[1].language).toLowerCase()) || MARKDOWN_PATH.test(path);
    const entry: FileEntry = {
      path,
      ...(note && { note }),
      markdown,
      pre: child,
      prose: [],
      id: `file-${entries.length + 1}`,
    };
    if (markdown) {
      const source = textContent(child);
      const head = FRONTMATTER.exec(source);
      entry.front = head?.[1]?.trim() || undefined;
      entry.prose = (
        await parseMarkdown(plain(head ? source.slice(head[0].length) : source), parser)
      ).nodes;
    }
    entries.push(entry);
  }
  // A block whose files all had problems has reported them already.
  if (!entries.length && !childrenOf(node).some(isContent))
    issues.push({
      rule: "comark/files/empty-files",
      message: `${name} has no files. Put fenced code blocks inside it, each titled with its path, or remove it.`,
    });
  const wanted = text(props.selected).replace(LEADING, "");
  let selected: FileEntry | undefined = entries[0];
  if (wanted) {
    selected = entries.find((each) => each.path === wanted);
    if (!selected) {
      selected = entries[0];
      issues.push({
        rule: "comark/files/unknown-selected",
        message: `${name}: \`selected\` is "${clip(wanted)}", which is none of the files. Use one of their paths: ${entries.map((each) => `\`${clip(each.path)}\``).join(", ")}.`,
      });
    }
  }
  let folderIcon: IconData | undefined;
  if (options.iconResolver && entries.length) {
    const keys = entries.map(
      (each) => fileIcon(each.path.slice(each.path.lastIndexOf("/") + 1), fileIcons) ?? ICONS.file,
    );
    const resolved = await options.iconResolver.resolve([...keys, ICONS.folder]);
    // An icon that doesn't load leaves the plain glyph: the document has nothing to fix.
    for (const [at, entry] of entries.entries()) {
      const icon = resolved.get(keys[at]!);
      if (icon && "src" in icon) entry.icon = icon;
    }
    const folder = resolved.get(ICONS.folder);
    if (folder && "src" in folder) folderIcon = folder;
  }
  const uid = `${prefix}-${number}`;
  const title = text(props.title);
  node[1] = { uid, count: String(entries.length), ...(title && { title }) };
  node.splice(2, node.length - 2);
  if (!entries.length) return;
  if (title)
    node.push([
      "header",
      { class: "cfs-title", "data-not-typeset": "" },
      ["span", { class: "cfs-heading" }, title],
      ["span", { class: "cfs-count" }, plural(entries.length)],
    ]);
  node.push([
    "div",
    { class: "cfs-body" },
    [
      "nav",
      { class: "cfs-tree", "data-not-typeset": "", "aria-label": "Files" },
      [
        "ul",
        {},
        ...treeNodes(
          pathTree(entries, (each) => each.path),
          uid,
          selected,
          folderIcon,
        ),
      ],
    ],
    [
      "div",
      { class: "cfs-main" },
      ...entries.map((entry) => panelNode(entry, uid, entry === selected)),
    ],
  ]);
}

/**
 * Turns `::files` around code blocks titled with their paths into a file browser: the tree of the paths beside the
 * selected file. A Markdown file shows as prose, parsed with the page's own plugins, with its source one click away; any
 * other file is highlighted code. Without a script every file shows in turn and the tree jumps to each. Problems, such
 * as a code block with no path, are added to `meta.issues`.
 */
export default defineComarkPlugin<FilesOptions, FilesMeta>((options = {}) => {
  const fileIcons = options.iconResolver
    ? {
        ...FILE_ICONS,
        ...Object.fromEntries(
          Object.entries(options.icons ?? {}).map(([key, icon]) => [key.toLowerCase(), icon]),
        ),
      }
    : {};
  return {
    name: "comark-files",
    async post(state) {
      const blocks: ElementNode[] = [];
      walk(state.tree.nodes, (node) => {
        if (node[0] !== "files") return;
        blocks.push(node);
        return false;
      });
      if (!blocks.length) return;
      const parser: ParserOptions = {
        ...state.options,
        plugins: (state.options.plugins ?? []).filter(
          (plugin) => !DOCUMENT_PLUGINS.has(plugin.name),
        ),
      };
      const prefix = `cfs-${hash(state.markdown)}`;
      const issues: FilesIssue[] = [];
      for (const [at, node] of blocks.entries())
        await build(node, at + 1, prefix, options, fileIcons, parser, state, issues);
      report(state.tree.meta, issues);
    },
  };
});
