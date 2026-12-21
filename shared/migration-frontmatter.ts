import type { ComarkPlugin } from "comark";
import { parseFrontmatter } from "comark/plugins/frontmatter";

// `---` YAML (possibly empty), a fence with a language such as Eleventy's `---js`, or `+++` TOML.
const BLOCK =
  /^(?:---([a-z]*)[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---|\+\+\+[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?\+\+\+)[ \t]*(?:\r?\n|$)/;

export const frontmatter = (): ComarkPlugin => frontmatterPlugin(false);
export const markdownItFrontmatter = (): ComarkPlugin => frontmatterPlugin(true);

/** Drop unreadable YAML with an issue so the rest of the document can still render. */
const frontmatterPlugin = (keepBomWithoutBlock: boolean): ComarkPlugin => ({
  name: "frontmatter",
  pre(state) {
    // All three parsers look past a byte order mark. Only markdown-it keeps it as text without a block.
    const markdown =
      state.markdown.charCodeAt(0) === 0xfeff ? state.markdown.slice(1) : state.markdown;
    const block = BLOCK.exec(markdown);
    if (block || !keepBomWithoutBlock) state.markdown = markdown;
    if (!block) return;
    // Only YAML is parsed. TOML and language fences are dropped.
    if (state.markdown.startsWith("---") && !block[1] && block[2]?.trim()) {
      try {
        const { content, data, frontmatterText } = parseFrontmatter(state.markdown);
        state.markdown = content;
        state.frontmatter = data;
        state.frontmatterText = frontmatterText;
        return;
      } catch (error) {
        state.frontmatterIssue = `The frontmatter isn't valid YAML (${error instanceof Error ? error.message.split("\n")[0] : String(error)}), so it was dropped; quote the value that holds the colon or brace.`;
      }
    }
    state.frontmatterText = block[2] ?? block[3] ?? "";
    state.markdown = state.markdown.slice(block[0].length);
  },
  post(state) {
    const issue: string | undefined = state.frontmatterIssue;
    if (!issue) return;
    const issues: string[] = (state.tree.meta.issues ??= []);
    issues.push(issue);
    state.tree.meta.issueRules = {
      ...state.tree.meta.issueRules,
      [issue]: "comark/invalid-frontmatter",
    };
  },
});
