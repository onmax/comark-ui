import type { ComponentInfo } from "../../../shared/component-info.ts";

/** What an editor shows for `::files`. */
export const componentInfo = {
  files: {
    kind: "block",
    label: "Files",
    description:
      "A file browser: the tree of the paths beside the selected file. Its content is fenced code blocks titled with their paths, such as ```md [skills/review/SKILL.md]. Markdown files show as prose with their source one click away.",
    props: {
      title: {
        type: "string",
        description:
          "Optional heading above the browser, shown beside the file count. Name what the reader is browsing.",
      },
      selected: {
        type: "string",
        description:
          "The path of the file to show first, as a code block's title has it. Without it, the first.",
      },
    },
  },
} satisfies Record<string, ComponentInfo>;
