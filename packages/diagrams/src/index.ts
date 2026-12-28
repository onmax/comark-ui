import type { ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import { sanitizeSvg } from "./sanitize.ts";
import { errorText, text } from "../../../shared/text.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { report } from "../../../shared/issues.ts";
import { keep } from "../../../shared/cache.ts";
import { timedOut, unlessHung } from "../../../shared/timeouts.ts";

export { sanitizeSvg } from "./sanitize.ts";

export interface DiagramsOptions {
  /** The Kroki server that draws the diagrams. Default `https://kroki.io`; set your own to keep diagram sources private. */
  server?: string;
  /** Draw diagrams. `false` leaves every fence as code and sends nothing, for linters and offline checks. Default `true`. */
  draw?: boolean;
}

export type DiagramsMeta = {
  /** One readable sentence per diagram that couldn't be drawn. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type Rule = `comark/diagrams/${string}`;
type Issue = { rule: Rule; message: string };

/**
 * What a diagram fence becomes: the sanitized `svg`, the Kroki diagram `type` it was drawn as, and the fence's
 * `[title]` as its `label`, when it has one.
 */
export type DiagramAttributes = { type?: string; svg?: string; label?: string };

/** The fence languages the plugin draws, and the Kroki diagram type for each. */
export const LANGUAGES: Readonly<Record<string, string>> = {
  plantuml: "plantuml",
  graphviz: "graphviz",
  dot: "graphviz",
  d2: "d2",
  dbml: "dbml",
  goat: "goat",
  svgbob: "svgbob",
};

type Drawn = { svg: string } | { rule: Rule; problem: string };

const textOf = (node: Node): string =>
  !Array.isArray(node) ? node : isElement(node) ? childrenOf(node).map(textOf).join("") : "";

class Refused extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// kroki.io sometimes drops or fails a request it answers the next time, and one failed diagram fails a site's build, so
// each gets a second try. A 4xx is the source's fault and would fail again, and a timeout already took 15 seconds.
async function request(server: string, type: string, source: string): Promise<string> {
  try {
    return await unlessHung(server, () => attempt(server, type, source));
  } catch (error) {
    if (timedOut(error) || (error instanceof Refused && error.status < 500)) throw error;
    return unlessHung(server, () => attempt(server, type, source));
  }
}

async function attempt(server: string, type: string, source: string): Promise<string> {
  const response = await fetch(`${server}/${type}/svg`, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: source,
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.text();
  // Kroki answers a diagram it can't draw with its tool's error, after a status line.
  if (!response.ok)
    throw new Refused(
      body
        .replace(/^Error \d+:\s*/, "")
        .replace(/\s*\(exit code \d+\)\s*$/, "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(" ") || `HTTP ${response.status}`,
      response.status,
    );
  if (!/<svg[\s>]/.test(body)) throw new Error("it answered without an SVG");
  return sized(sanitizeSvg(body));
}

// D2 draws with a `viewBox` alone, which stretches the drawing to the column's width however tall that makes it, so it
// gets the size its `viewBox` gives, as the other tools write it.
function sized(svg: string): string {
  return svg.replace(/<svg\b[^>]*>/, (tag) => {
    if (/\swidth=/.test(tag)) return tag;
    const box = /\sviewBox="[\d.\s-]*?([\d.]+)[\s,]+([\d.]+)"/.exec(tag);
    return box ? tag.replace(/^<svg/, `<svg width="${box[1]}" height="${box[2]}"`) : tag;
  });
}

// Each diagram by server, type, and source, kept across parses and instances, so a site that builds many pages draws
// each once. A failed one isn't kept, so the next parse tries again.
const drawings = new Map<string, Promise<string>>();

async function draw(server: string, type: string, source: string): Promise<Drawn> {
  const key = `${server}\n${type}\n${source}`;
  let pending = drawings.get(key);
  if (!pending) {
    pending = request(server, type, source);
    keep(drawings, key, pending);
  }
  try {
    return { svg: await pending };
  } catch (error) {
    return error instanceof Refused && error.status < 500
      ? {
          rule: "comark/diagrams/draw-failed",
          problem: `Kroki couldn't draw it: ${error.message}. Fix the diagram's source.`,
        }
      : {
          rule: "comark/diagrams/server-unreachable",
          problem:
            error instanceof Refused
              ? `the Kroki server at ${server} returned HTTP ${error.status} (${error.message}). Check \`server\`, or build again.`
              : `couldn't reach the Kroki server at ${server} (${errorText(error)}). Check \`server\`, or build again.`,
        };
  }
}

/**
 * Draws ` ```plantuml `, ` ```graphviz ` or ` ```dot `, ` ```d2 `, ` ```dbml `, and ` ```goat ` or ` ```svgbob ` fences as
 * inline SVG while parsing, through a Kroki server. The fence's source is sent to that server. A fence that can't be
 * drawn stays code, and a sentence about it is added to `meta.issues`.
 */
export default defineComarkPlugin<DiagramsOptions | undefined, DiagramsMeta>((options = {}) => {
  const server = (options.server ?? "https://kroki.io").replace(/\/+$/, "");
  return {
    name: "comark-diagrams",
    async post(state) {
      const { tree } = state;
      const issues: Issue[] = [];
      const found: {
        list: Node[];
        index: number;
        node: ElementNode;
        type: string;
        name: string;
      }[] = [];
      let count = 0;
      let authored = 0;
      const walk = (list: Node[], start: number) => {
        for (let index = start; index < list.length; index++) {
          const node = list[index];
          if (!node || !isElement(node)) continue;
          // The renderers print `svg` as it is, so only the SVG this plugin drew and sanitized may reach them.
          if (node[0] === "diagram") {
            authored++;
            if (!("svg" in node[1])) continue;
            delete node[1].svg;
            issues.push({
              rule: "comark/diagrams/authored-svg",
              message: `\`::diagram\` ${authored} sets \`svg\`, which only comark-diagrams writes, so it's ignored. Draw the diagram from a fence, such as \`\`\`d2.`,
            });
            continue;
          }
          if (node[0] !== "pre") {
            // SAFETY: an element node is [tag, attributes, ...children], so its children start at index 2.
            walk(node as Node[], 2);
            continue;
          }
          count++;
          const language = text(node[1].language).toLowerCase();
          const type = LANGUAGES[language];
          if (type && options.draw !== false)
            found.push({ list, index, node, type, name: `The \`\`\`${language} fence ${count}` });
        }
      };
      walk(tree.nodes, 0);
      const drawn = await Promise.all(
        // Only blank lines go: ASCII art's first line is indented like the rest, and svgbob draws columns as written.
        found.map(({ node, type }) =>
          draw(
            server,
            type,
            textOf(node)
              .replace(/^(?:[ \t]*\n)+/, "")
              .trimEnd(),
          ),
        ),
      );
      for (const [at, { list, index, node, type, name }] of found.entries()) {
        const result = drawn[at];
        if (!result || "problem" in result) {
          issues.push({
            rule: result?.rule ?? "comark/diagrams/draw-failed",
            message: `${name}: ${result?.problem ?? "it wasn't drawn."}`,
          });
          continue;
        }
        const label = text(node[1].filename);
        list[index] = ["diagram", { type, svg: result.svg, ...(label && { label }) }];
      }
      if (!issues.length) return;
      report(tree.meta, issues);
    },
  };
});
