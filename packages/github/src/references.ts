import type { Node } from "comark";
import { defineComarkPlugin } from "comark";
import { type GitHubMeta, report } from "./meta.ts";
import { isElement } from "../../../shared/nodes.ts";
import { text } from "../../../shared/text.ts";

export interface ReferencesOptions {
  /** The repository a bare `#123` points into, as `owner/name`. Without it, `#123` stays text. */
  repo?: string;
}

// Text that is already a link, or is code, keeps its characters. comark-chips turns a link into a `chip`, which draws
// as a link, so a reference in its label would put a link inside a link.
const SKIP = new Set(["a", "chip", "code", "pre", "script", "style"]);
const REPO = /^[a-z\d-]+\/[\w.-]+$/i;
// `owner/name#123`, `#123`, or `@user`, not inside a word, a path, or an email address. A name followed by a slash
// is an npm scope such as `@comark/html`, so it isn't a mention.
const REFERENCE =
  /(?<![\w/.@#-])(?:([a-z\d-]+\/[\w.-]+)?#(\d+)|@([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}))(?![\w/-])/gi;

// The nodes that take the text's place, or nothing when it has no reference.
function link(text: string, repo: string | undefined): Node[] | undefined {
  if (!text.includes("@") && !text.includes("#")) return undefined;
  const nodes: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(REFERENCE)) {
    const [whole, owner, number, user] = match;
    const target = owner ?? repo;
    const href = user
      ? `https://github.com/${user}`
      : target && `https://github.com/${target}/issues/${number}`;
    if (!href) continue;
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(["a", { href }, whole]);
    last = match.index + whole.length;
  }
  if (!last) return undefined;
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function walk(nodes: Node[], start: number, repo: string | undefined) {
  for (let index = nodes.length - 1; index >= start; index--) {
    const node = nodes[index]!;
    if (!Array.isArray(node)) {
      const linked = link(node, repo);
      if (linked) nodes.splice(index, 1, ...linked);
      continue;
    }
    // `references="false"` keeps everything in an element as written, such as a comark-social post's handles.
    if (!isElement(node) || SKIP.has(node[0]) || text(node[1].references) === "false") continue;
    // SAFETY: an element node is [tag, attributes, ...children], so its children start at index 2.
    walk(node as Node[], 2, repo);
  }
}

/**
 * GitHub's references as links: `@user` to the profile, and `#123` or `owner/name#123` to the issue or pull request.
 * Text in links and code stays as written.
 */
export const references = /* @__PURE__ */ defineComarkPlugin<ReferencesOptions, GitHubMeta>(
  (options) => ({
    name: "comark-github-references",
    post(state) {
      const { tree } = state;
      const repo = options?.repo;
      const valid = repo === undefined || REPO.test(repo);
      if (!valid)
        report(tree.meta, [
          {
            rule: "comark/github/invalid-repo",
            message: `references: \`repo\` must be owner/name, such as "onmax/comark-ui", not "${repo}"; until then #123 stays text.`,
          },
        ]);
      walk(tree.nodes, 0, valid ? repo : undefined);
    },
  }),
);
