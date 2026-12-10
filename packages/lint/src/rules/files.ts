import type { RuleInfo } from "./types.ts";

// comark-files's issues, COMARK5001 on. Its icons are drawn or left plain, so they report nothing.
export default {
  "comark/files/missing-path": {
    code: "COMARK5001",
    title: "Title every code block in `::files` with its path",
  },
  "comark/files/content-outside-fence": {
    code: "COMARK5002",
    title: "Put only code blocks in `::files`",
  },
  "comark/files/duplicate-path": {
    code: "COMARK5003",
    title: "Give each file in a `::files` its own path",
  },
  "comark/files/empty-files": { code: "COMARK5004", title: "Give every `::files` a file" },
  "comark/files/unknown-selected": {
    code: "COMARK5005",
    title: "Select a file `::files` has",
  },
  "comark/files/unknown-prop": {
    code: "COMARK5006",
    title: "Use only the props of `::files`",
  },
} satisfies Record<`comark/files/${string}`, RuleInfo>;
