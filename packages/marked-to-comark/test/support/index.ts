// What the tests compare with: marked's HTML, Comark's tree as HTML, and the normalized diff between them.
import { Marked, type MarkedExtension, type MarkedOptions } from "marked";
import { htmlTags } from "../../../../shared/html-tags.ts";
import {
  createHtmlComparer,
  type Comparison,
  type Difference,
} from "../../../../shared/migration-test/compare.ts";

// Every element HTML defines, plus legacy tags; a name outside it is a component or custom element (`<NavPath … />`).
const STANDARD = new Set([...htmlTags, "center", "font", "big", "tt", "strike"]);

/**
 * A self-closing component or custom element (`<NavPath path="…" />`) as an empty element. A browser ignores the
 * slash and nests what follows, but an unknown element shows its children inline, so the reader sees the same text
 * either way; Comark closes it, as the MDX and Vue sites these pages come from do. Not when its attributes could hide
 * what it holds (`style`, `class`, `hidden`), and never inside raw text such as a `<textarea>` or `<script>`.
 */
const closeSelfClosing = (source: string) => {
  const raw: string[] = [];
  const masked = source.replace(
    /<(textarea|script|style|pre|xmp)\b[\s\S]*?<\/\1\s*>/gi,
    (block) => `\u0000${raw.push(block) - 1}\u0000`,
  );
  return (
    masked
      .replace(
        /<([A-Za-z][\w.:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/>/g,
        (whole, name: string, attributes: string) =>
          STANDARD.has(name.toLowerCase()) || /(?:^|\s)(?:style|class|hidden)\b/i.test(attributes)
            ? whole
            : `<${name}${attributes}></${name}>`,
      )
      // eslint-disable-next-line no-control-regex -- NUL marks a masked raw-text block; HTML can't contain one.
      .replace(/\u0000(\d+)\u0000/g, (_, index: string) => raw[Number(index)]!)
  );
};

const { BENIGN, compare, normalize, comarkHtml } = createHtmlComparer("marked", closeSelfClosing);

/** The HTML marked renders with its defaults, the given options, and extensions, synchronously. */
export function markedHtml(
  markdown: string,
  options: MarkedOptions = {},
  extensions: MarkedExtension[] = [],
): string {
  return new Marked(...extensions).parse(markdown, { ...options, async: false });
}

export * from "../../src/index.ts";
export { BENIGN, comarkHtml, compare, normalize, type Comparison, type Difference };
export type { ComarkSetup } from "../../../../shared/migration-test/serialize.ts";
