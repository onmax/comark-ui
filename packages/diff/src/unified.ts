// Reads `git diff` output, the way it's pasted into a ```diff fence inside `::pull`, into its files and hunks. The
// parse plugin turns each file into a fence of its own language before Shiki runs, so the code keeps its colors.

export type FileStatus = "added" | "deleted" | "renamed" | "modified";

export interface Hunk {
  old: number;
  new: number;
  /** What git prints after the second `@@`, usually the enclosing function. */
  context: string;
  /** One letter per line: `s` unchanged, `d` removed, `a` added. */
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
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/;
// `a/` and `b/` are git's prefixes; `--no-prefix` and `/dev/null` have none.
const strip = (path: string) => path.replace(/^[ab]\//, "").replace(/\t.*$/, "");
// A path with spaces is quoted, with C escapes for the rest.
const unquote = (path: string) =>
  path.startsWith('"') ? path.slice(1, -1).replace(/\\(["\\])/g, "$1") : path;

/** The files of a unified diff. Lines before the first file header and anything it can't read are skipped. */
export function readUnified(source: string): UnifiedFile[] {
  const files: UnifiedFile[] = [];
  let file: UnifiedFile | undefined;
  let hunk: Hunk | undefined;
  const open = (path = "") => {
    file = { path, status: "modified", binary: false, hunks: [], code: [] };
    hunk = undefined;
    files.push(file);
  };
  for (const line of source.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")) {
    const git = /^diff --git (.+?) ((?:"b\/|b\/).+)$/.exec(line);
    if (git) {
      open(strip(unquote(git[2]!)));
      continue;
    }
    // A diff that isn't git's starts each file at its `---` line.
    if (line.startsWith("--- ") && (!file || hunk)) open();
    if (!file) continue;
    const header = HUNK.exec(line);
    if (header) {
      hunk = {
        old: Number(header[1]),
        new: Number(header[2]),
        context: header[3]!.trim(),
        kinds: "",
      };
      file.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (line.startsWith("--- ")) {
        const path = strip(unquote(line.slice(4)));
        if (path === "/dev/null") file.status = "added";
        else file.path ||= path;
      } else if (line.startsWith("+++ ")) {
        const path = strip(unquote(line.slice(4)));
        if (path === "/dev/null") file.status = "deleted";
        else if (file.status !== "renamed" || !file.path) file.path = path;
      } else if (line.startsWith("new file mode")) file.status = "added";
      else if (line.startsWith("deleted file mode")) file.status = "deleted";
      else if (line.startsWith("rename from ")) {
        file.status = "renamed";
        file.from = unquote(line.slice(12));
      } else if (line.startsWith("rename to ")) file.path = unquote(line.slice(10));
      else if (line.startsWith("Binary files ") || line === "GIT binary patch") file.binary = true;
      continue;
    }
    const sign = line[0];
    if (sign === "\\") continue;
    if (sign === "+" || sign === "-" || sign === " " || line === "") {
      hunk.kinds += sign === "+" ? "a" : sign === "-" ? "d" : "s";
      file.code.push(line.slice(1));
    } else hunk = undefined;
  }
  return files.filter((each) => each.path);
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
