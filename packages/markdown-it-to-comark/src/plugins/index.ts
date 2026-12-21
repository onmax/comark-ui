export { markdownItPlugin, precedence } from "./bridge.ts";
export { markdownItOptions, type MarkdownItOptions, type Preset } from "./options.ts";
export {
  closeInlineHtml,
  htmlBlocks,
  htmlEntities,
  htmlParagraphs,
  htmlWhitespace,
  imageAlt,
  tightLists,
} from "./html.ts";
export { markdownItFrontmatter as frontmatter } from "../../../../shared/migration-frontmatter.ts";
