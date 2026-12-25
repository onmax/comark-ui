import type { ElementNode, Node } from "comark";
import { defineComarkPlugin } from "comark";
import { textContent } from "comark/utils";
import { lapse } from "../../../shared/timeouts.ts";
import { liveKey, resolveLive, ttls, type LiveResult } from "./live.ts";
import { badgeKeys, badgeParams, badgeSvg, readBadge, type BadgeSpec } from "./svg.ts";
import { text, clip } from "../../../shared/text.ts";
import { childrenOf, isElement, isContent } from "../../../shared/nodes.ts";
import { report } from "../../../shared/issues.ts";
import { dataOf, propsOf, type Data } from "../../../shared/props.ts";
import { allowedImages } from "../../../shared/images.ts";

export type BadgeOptions = {
  endpoint?: string;
  /**
   * Live badges fetch their npm or GitHub data while parsing and are drawn into the document, so a page loads no badge.
   * `false` links them to `endpoint` instead, which stays current but costs each reader a request.
   */
  download?: boolean;
};

export type BadgeMeta = {
  /** One readable sentence per problem with a `:badge`. Empty when the document has none. Other plugins add theirs too. */
  issues: string[];
  /** The comark-linter rule of each issue, by its sentence, so the linter reports it under its own code. */
  issueRules: Record<string, string>;
};

type Issue = { rule: `comark/badge/${string}`; message: string };

/** Nuxt UI's colors. */
export const colors = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

export type BadgeColor = (typeof colors)[number];

/** What a `:badge` or `::badge` becomes: its color, `primary` unless it sets a known one, around its content. */
export type BadgeAttributes = { color?: BadgeColor; image?: string; label?: string };

type Live = { node: ElementNode; spec: BadgeSpec };

const svgImage = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

// Keep at most 256 successful results across parses. Pending requests are separate so eviction
// never starts a second request for a badge that's still being fetched, and one that timed out stays there for a short
// while, so the next parse doesn't wait for the same host again.
const cacheLimit = 256;
const fetched = new Map<string, { result: LiveResult; expires: number }>();
const pending = new Map<string, Promise<LiveResult>>();

function fetchLive(spec: BadgeSpec) {
  const key = liveKey(spec);
  const stored = fetched.get(key);
  if (stored && stored.expires > Date.now()) return Promise.resolve(stored.result);
  fetched.delete(key);
  const ongoing = pending.get(key);
  if (ongoing) return ongoing;
  const result = resolveLive(spec).then((value) => {
    if (value.timedOut) lapse(pending, key);
    else pending.delete(key);
    if (!value.unavailable) {
      fetched.set(key, { result: value, expires: Date.now() + ttls[spec.source] * 1000 });
      if (fetched.size > cacheLimit) {
        const oldest = fetched.keys().next().value;
        if (oldest !== undefined) fetched.delete(oldest);
      }
    }
    return value;
  });
  pending.set(key, result);
  return result;
}

const isColor = (value: string): value is BadgeColor => colors.some((color) => color === value);

function badge(
  node: ElementNode,
  number: number,
  data: Data,
  issues: Issue[],
  options: BadgeOptions,
  live: Live[],
) {
  // A block badge's content is a paragraph, which a badge, drawn inline, can't hold.
  const content = childrenOf(node)
    .filter(isContent)
    .flatMap((child) => (isElement(child) && child[0] === "p" ? childrenOf(child) : [child]));
  const words = clip(textContent(["span", {}, ...content]));
  const name = `\`:badge\` ${number}${words ? ` ("${words}")` : ""}`;
  const attrs = propsOf(node, data);
  const image = badgeKeys.some((key) => key !== "color" && Object.hasOwn(attrs, key));
  for (const key of Object.keys(node[1])) {
    const prop = key.replace(/^:/, "");
    if (!badgeKeys.some((key) => key === prop) && prop !== "id" && prop !== "class")
      issues.push({
        rule: "comark/badge/unknown-prop",
        message: `${name}: \`${prop}\` isn't a prop of \`:badge\`, so it's ignored. Use \`color\`.`,
      });
  }
  if (image) {
    const parsed = readBadge({
      ...attrs,
      value: attrs.value ?? textContent(["span", {}, ...content]),
    });
    if (!parsed.ok) {
      issues.push({ rule: "comark/badge/invalid-image", message: `${name}: ${parsed.error}` });
      node.splice(1, node.length - 1, { color: "neutral" }, ...content);
      return;
    }
    const spec = parsed.value;
    let image: string;
    if (spec.source === "static") image = svgImage(badgeSvg(spec));
    else {
      try {
        const endpoint = new URL(options.endpoint ?? "https://comark-ui.onmax.me/badge.svg");
        if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password)
          throw new Error("Invalid endpoint");
        endpoint.search = badgeParams(spec).toString();
        endpoint.hash = "";
        image = endpoint.href;
      } catch {
        issues.push({
          rule: "comark/badge/invalid-image",
          message: `${name}: Set the badge plugin's endpoint to an HTTPS URL without credentials.`,
        });
        node.splice(1, node.length - 1, { color: "neutral" }, ...content);
        return;
      }
    }
    const label =
      spec.source === "static"
        ? `${spec.label ? `${spec.label}: ` : ""}${spec.value}`
        : `${spec.label}: ${spec.package || `${spec.repository} / ${spec.workflow}`}`;
    node.splice(1, node.length - 1, { image, label });
    if (spec.source !== "static") live.push({ node, spec });
    return;
  }
  const written = text(attrs.color);
  let color: BadgeColor = "primary";
  if (isColor(written)) color = written;
  else if (written)
    issues.push({
      rule: "comark/badge/invalid-color",
      message: `${name}: \`color\` is "${clip(written)}", so it shows as primary. Write one of ${colors.join(", ")}.`,
    });
  if (!content.length)
    issues.push({
      rule: "comark/badge/empty-badge",
      message: `${name} is empty. Write its text in brackets: \`:badge[New]\`.`,
    });
  node.splice(1, node.length - 1, { color }, ...content);
}

/**
 * Turns inline `:badge[New]{color="success"}` and Nuxt UI's block `::badge` into badges in one of Nuxt UI's colors.
 * Problems, such as an unknown color, are added to `meta.issues`.
 */
export default defineComarkPlugin<BadgeOptions, BadgeMeta>((options = {}) => ({
  name: "comark-badge",
  async post(state) {
    const { tree } = state;
    const data = dataOf(tree);
    const issues: Issue[] = [];
    const live: Live[] = [];
    const pictures: ElementNode[] = [];
    let count = 0;
    const walk = (nodes: Node[]) => {
      for (const node of nodes) {
        if (!isElement(node)) continue;
        if (node[0] === "badge") {
          badge(node, ++count, data, issues, options, live);
          if (node[1].image) pictures.push(node);
        }
        walk(childrenOf(node));
      }
    };
    walk(tree.nodes);
    // Data that's unavailable keeps the endpoint's image, which the reader's browser may still load.
    if (options.download !== false)
      await Promise.all(
        live.map(async ({ node, spec }) => {
          const result = await fetchLive(spec);
          if (!result.unavailable)
            node[1].image = svgImage(
              badgeSvg({ ...spec, ...result, color: result.color ?? spec.color }),
            );
        }),
      );
    const allowed = await allowedImages(
      state,
      pictures.map((node) => String(node[1].image)),
    );
    for (const node of pictures) {
      const image = allowed.get(String(node[1].image));
      if (image) node[1].image = image;
      else delete node[1].image;
    }
    report(tree.meta, issues);
  },
}));
