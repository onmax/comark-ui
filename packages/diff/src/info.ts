import type { ComponentInfo } from "../../../shared/component-info.ts";

/** What an editor shows for `::diff`, `::pull`, and `:::scope`. */
export const componentInfo = {
  diff: {
    kind: "block",
    label: "Code change",
    description: "A file's lines before and after a change, from the two code blocks inside it.",
    props: {
      file: {
        type: "string",
        description: "The file's path. Without it, the name on the first code block.",
      },
      line: {
        type: "number",
        description:
          "The file's line number where both blocks start. Without it, the lines aren't numbered.",
      },
      label: {
        type: "string",
        description: "A heading before the file name, such as Suggested change.",
      },
    },
  },
  pull: {
    kind: "block",
    label: "Pull request",
    description:
      "Every file a change touches, from the git diff inside it, grouped by scope, in one disclosure that starts closed.",
    props: {
      title: {
        type: "string",
        description: "The heading on the closed block. Code changes by default.",
      },
      href: {
        type: "string",
        description: "The pull request's URL, linked beside the counts as its number, such as #42.",
      },
      open: {
        type: "boolean",
        description: "Starts the block open.",
      },
    },
  },
  scope: {
    kind: "block",
    label: "Scope",
    description:
      "Files that serve one intent inside a ::pull: a title, a line on why they change, and their git diff.",
    props: {
      title: {
        type: "string",
        description: "The scope's intent, in four words or fewer.",
      },
    },
  },
} satisfies Record<string, ComponentInfo>;
