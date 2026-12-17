import type { RuleInfo } from "./types.ts";

export default {
  "comark/blocks/invalid-prop": {
    code: "COMARK5201",
    title: "Use a value the block accepts",
  },
  "comark/blocks/unknown-prop": {
    code: "COMARK5202",
    title: "Use only settings the block declares",
  },
  "comark/blocks/unexpected-child": {
    code: "COMARK5203",
    title: "Use a child component the parent accepts",
  },
  "comark/blocks/missing-child": { code: "COMARK5204", title: "Add the required child component" },
  "comark/blocks/missing-slot": {
    code: "COMARK5205",
    title: "Supply the Markdown a required slot needs",
  },
  "comark/blocks/duplicate-slot": { code: "COMARK5206", title: "Fill each slot once" },
} satisfies Record<`comark/blocks/${string}`, RuleInfo>;
