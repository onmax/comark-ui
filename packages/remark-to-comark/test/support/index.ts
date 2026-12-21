// What the tests compare with: remark's HTML, Comark's tree as HTML, and the normalized diff between them.
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified, type PluggableList } from "unified";
import {
  createHtmlComparer,
  type Comparison,
  type Difference,
} from "../../../../shared/migration-test/compare.ts";

const { BENIGN, compare, normalize, comarkHtml } = createHtmlComparer("remark");

export interface RemarkSetup {
  remarkPlugins?: PluggableList;
  rehypePlugins?: PluggableList;
}

/** The HTML a remark site renders: GFM and frontmatter, raw HTML passed through, plus the site's own plugins. */
export async function remarkHtml(
  markdown: string,
  setup: RemarkSetup = {},
  path?: string,
): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkFrontmatter, ["yaml", "toml"])
    .use(setup.remarkPlugins ?? [])
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(setup.rehypePlugins ?? [])
    .use(rehypeStringify)
    // Plugins that resolve relative files read the path from the VFile.
    .process(path ? { value: markdown, path } : markdown);
  return String(file);
}

export * from "../../src/index.ts";
export { footnotes, gfmLinks, htmlWhitespace, tightLists } from "../../src/plugins/gfm.ts";
export { frontmatter } from "../../../../shared/migration-frontmatter.ts";
export { BENIGN, comarkHtml, compare, normalize, type Comparison, type Difference };
