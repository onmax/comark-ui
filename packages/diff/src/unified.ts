// Reads `git diff` output, the way it's pasted into a ```diff fence inside `::pull`, into its files and hunks. The
// parse plugin turns each file into a fence of its own language before Shiki runs, so the code keeps its colors.

export type FileStatus = "added" | "deleted" | "renamed" | "modified";

export interface Hunk {
  old: number;
  new: number;
  /** What git prints after the second `@@`, usually the enclosing function. */
  context: string;
  /** One letter per line: `s` unchanged, `d` removed, `a` added; upper case when git says the line ends its file without a newline. */
  kinds: string;
}

export interface UnifiedFile {
  path: string;
  /** The path before a rename. */
  from?: string;
  status: FileStatus;
  binary: boolean;
  hunks: Hunk[];
  /** The code of every hunk in order, without the `+`, `-`, or space git puts before each line. */
  code: string[];
  /** The first line under a `diff --git` that git doesn't print, such as text pasted into the diff. */
  unread?: string;
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;
const SUBMODULE =
  /^Submodule (.+) (?:[\da-f]+\.{2,3}[\da-f]+(?=[: ]|$)|contains (?:untracked|modified) content$)/;
const GIT_PATHS = /^diff --git (?:"(?:[^"\\]|\\.)*"|.+?) ("b\/(?:[^"\\]|\\.)*"|b\/.+)$/;
const ESCAPES = {
  a: "\x07",
  b: "\b",
  t: "\t",
  n: "\n",
  v: "\v",
  f: "\f",
  r: "\r",
  '"': '"',
  "\\": "\\",
} satisfies Record<string, string>;
const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });
function unquote(path: string) {
  if (!path.startsWith('"') || !path.endsWith('"')) return path;
  return path
    .slice(1, -1)
    .replace(
      /(?:\\[0-3][0-7]{2})+|\\([abtnvfr"\\])/g,
      (escape, char: keyof typeof ESCAPES | undefined) =>
        char === undefined
          ? utf8.decode(
              Uint8Array.from(escape.match(/[0-3][0-7]{2}/g)!, (byte) => parseInt(byte, 8)),
            )
          : ESCAPES[char],
    );
}
// Every line git prints between a `diff --git` and its first hunk, or after its last one.
const GIT_HEADER =
  /^(?:index |old mode |new mode |new file mode |deleted file mode |similarity index |dissimilarity index |copy from |copy to |rename from |rename to |--- |\+\+\+ |Binary files |GIT binary patch$)/;

// `a/` and `b/` are git's prefixes; `--no-prefix` and `/dev/null` have none.
const headerPath = (path: string) => unquote(path.replace(/\t.*$/, "")).replace(/^[ab]\//, "");

/**
 * The files of a unified diff. Lines before the first file header and anything it can't read are skipped; the first
 * one under a `diff --git` stays in the file's `unread`, for the linter.
 */
export function readUnified(source: string) {
  const files: UnifiedFile[] = [];
  const submodules = new Set<string>();
  let file: UnifiedFile | undefined;
  let hunk: Hunk | undefined;
  let oldLeft = 0;
  let newLeft = 0;
  let sawOldHeader = false;
  // Whether `diff --git` opened the file, so every line under it is one git prints.
  let git = false;
  // A `GIT binary patch` runs to the next file in lines of base85.
  let binaryPatch = false;
  // The hunk the last line went to, which a `\ No newline at end of file` after it marks.
  let last: Hunk | undefined;
  const open = (path = "") => {
    file = { path, status: "modified", binary: false, hunks: [], code: [] };
    hunk = undefined;
    sawOldHeader = false;
    binaryPatch = false;
    files.push(file);
  };
  const unread = (line: string) => {
    if (file && git && !binaryPatch && line.trim()) file.unread ??= line;
  };
  for (const line of source.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")) {
    const paths = GIT_PATHS.exec(line);
    const previous = last;
    last = undefined;
    if (paths) {
      open(headerPath(paths[1]!));
      git = true;
      continue;
    }
    const submodule = SUBMODULE.exec(line);
    if (submodule) {
      submodules.add(submodule[1]!);
      file = hunk = undefined;
      continue;
    }
    if (line === "\\ No newline at end of file" && previous) {
      previous.kinds = previous.kinds.slice(0, -1) + previous.kinds.slice(-1).toUpperCase();
      continue;
    }
    if (hunk && oldLeft === 0 && newLeft === 0) hunk = undefined;
    // `git format-patch` signs the last file off with `-- ` and git's version.
    if (!hunk && git && line === "-- ") {
      file = undefined;
      continue;
    }
    // A diff that isn't git's starts each file at its `---` line.
    if (!hunk && line.startsWith("--- ") && (!file || sawOldHeader)) {
      open();
      git = false;
    }
    if (!file) continue;
    const header = HUNK.exec(line);
    if (header) {
      hunk = {
        old: Number(header[1]),
        new: Number(header[3]),
        context: header[5]!.trim(),
        kinds: "",
      };
      oldLeft = Number(header[2] ?? 1);
      newLeft = Number(header[4] ?? 1);
      file.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (binaryPatch) continue;
      if (!GIT_HEADER.test(line)) unread(line);
      if (line.startsWith("--- ")) {
        sawOldHeader = true;
        const path = headerPath(line.slice(4));
        if (path === "/dev/null") file.status = "added";
        else file.path ||= path;
      } else if (line.startsWith("+++ ")) {
        const path = headerPath(line.slice(4));
        if (path === "/dev/null") file.status = "deleted";
        else if (file.status !== "renamed" || !file.path) file.path = path;
      } else if (line.startsWith("new file mode")) file.status = "added";
      else if (line.startsWith("deleted file mode")) file.status = "deleted";
      else if (line.startsWith("rename from ")) {
        file.status = "renamed";
        file.from = unquote(line.slice(12));
      } else if (line.startsWith("rename to ")) file.path = unquote(line.slice(10));
      else if (line.startsWith("Binary files ")) file.binary = true;
      else if (line === "GIT binary patch") file.binary = binaryPatch = true;
      continue;
    }
    const sign = line[0];
    if (sign === "+" || sign === "-" || sign === " " || line === "") {
      hunk.kinds += sign === "+" ? "a" : sign === "-" ? "d" : "s";
      file.code.push(line.slice(1));
      if (sign !== "+") oldLeft--;
      if (sign !== "-") newLeft--;
      last = hunk;
    } else {
      // A hunk git cut short; its line counts said more was coming.
      hunk = undefined;
      unread(line);
    }
  }
  return { files: files.filter((each) => each.path), submodules };
}

// Files a review skims rather than reads: their diffs start closed and aren't highlighted.
const GENERATED =
  /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|deno\.lock)$|\.min\.(?:js|css)$|\.map$|(?:^|\/)(?:dist|vendor)\//;

export const isGenerated = (path: string) => GENERATED.test(path);

const LANGUAGES = new Map(
  Object.entries({
    ts: "ts",
    mts: "ts",
    cts: "ts",
    tsx: "tsx",
    js: "js",
    mjs: "js",
    cjs: "js",
    jsx: "jsx",
    vue: "vue",
    svelte: "svelte",
    astro: "astro",
    json: "json",
    jsonc: "jsonc",
    json5: "json5",
    md: "md",
    mdx: "mdx",
    mdc: "mdc",
    css: "css",
    scss: "scss",
    sass: "sass",
    less: "less",
    html: "html",
    xml: "xml",
    svg: "xml",
    yaml: "yaml",
    yml: "yaml",
    toml: "toml",
    sh: "bash",
    bash: "bash",
    zsh: "zsh",
    py: "python",
    rb: "ruby",
    rs: "rust",
    go: "go",
    java: "java",
    kt: "kotlin",
    swift: "swift",
    c: "c",
    h: "c",
    cpp: "cpp",
    cs: "csharp",
    php: "php",
    sql: "sql",
    graphql: "graphql",
    gql: "graphql",
    prisma: "prisma",
    dockerfile: "docker",
  }),
);

/** The language Shiki highlights a file's code in, from its name, or `text` when there's none or it's generated. */
export function languageOf(path: string) {
  if (isGenerated(path)) return "text";
  const name = path.split("/").pop()!.toLowerCase();
  if (name === "dockerfile") return "docker";
  const extension = /\.([^.]+)$/.exec(name)?.[1];
  return (extension && LANGUAGES.get(extension)) || "text";
}
