// The plugins an example renders with, shared by docs/build.ts and the component gallery's editor, so an example
// edited in the browser renders as its page does.
import { defineComarkPlugin } from "comark";
import type { IconOptions } from "comark-icon";
import { walk } from "../shared/nodes.ts";
import { browserPlugins } from "./plugins.ts";

// The pages measure `:time` from one moment, in English and UTC, so their examples read the same wherever the site is built. The playground
// uses the clock.
export const timeNow = { now: "2026-11-04T12:00:00Z", timeZone: "UTC", locale: "en" };

// `#123` on the site links to this repository's issues. The site styles its own text in style.css, so its pages leave
// typeset off; the playground keeps it, to show what a document gets.
export const sitePlugins = (
  typeset = false,
  { download = true, icon }: { download?: boolean; icon?: IconOptions } = {},
) =>
  browserPlugins(
    {
      "comark-github": { references: { repo: "onmax/comark-ui" } },
      "comark-time": timeNow,
    },
    { download, icon, typeset },
  );

// Shiki's core, grammars, and themes are half a megabyte, so the gallery's editor downloads them with the first example
// that shows code. The name is the one comark-code looks for.
const shiki = defineComarkPlugin(() => ({
  name: "shiki",
  async post(state) {
    let code = false;
    walk(state.tree.nodes, ([tag, attrs]) => {
      code ||= tag === "pre" || (tag === "code" && Boolean(attrs.lang ?? attrs.language));
    });
    if (code) await (await import("./example-shiki.ts")).default.post?.(state);
  },
}));

// Shiki goes before comark-code, which marks the lines Shiki drew. Keep this tied to the plugin name so adding a
// renderer-only plugin after code doesn't change the ordering required by code's line-marker validation.
const highlighted = <Plugin extends { name?: string }>(list: Plugin[]) => {
  const code = list.findIndex((plugin) => plugin.name === "comark-code");
  if (code < 0) return list;
  return [...list.slice(0, code), shiki(), ...list.slice(code)];
};

// comark-chips would take the `@user` that comark-github's references draw, and the links comark-links marks, so
// those packages' examples show plain links.
const withoutFor = (slug: string) => (["github", "links"].includes(slug) ? ["comark-chips"] : []);

/**
 * The plugins an example of `group` renders with, from the ones `create` makes. Groups that leave out the same plugins
 * share one list, since Comark caches a parser per list.
 */
export const pluginsByGroup = <Plugin extends { name: string }>(create: () => Plugin[]) => {
  const lists = new Map<string, ReturnType<typeof highlighted<Plugin>>>();
  return (group: string) => {
    const without = withoutFor(group);
    const key = without.join();
    const list =
      lists.get(key) ?? highlighted(create().filter((plugin) => !without.includes(plugin.name)));
    lists.set(key, list);
    return list;
  };
};
