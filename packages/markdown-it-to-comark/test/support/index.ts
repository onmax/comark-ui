// What the tests compare with: markdown-it's HTML, Comark's tree as HTML, and the normalized diff between them.
import MarkdownIt from "markdown-it";
import {
  createHtmlComparer,
  type Comparison,
  type Difference,
} from "../../../../shared/migration-test/compare.ts";
import { markdownItPlugin } from "../../src/plugins/bridge.ts";
import { comarkSetup, type SetupOptions } from "../../src/setup.ts";

// A self-closing component, such as a Vue component's `<Badge />` or `<my-widget />`. A browser reads it as open;
// Vue, which compiles these sites' Markdown, and Comark read it as closed. An HTML element (`<div/>`) stays as a
// browser reads it.
const SELF_CLOSING =
  /<([A-Z][\w-]*|[a-z]\w*-[\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/>/g;

const { BENIGN, compare, normalize, comarkHtml } = createHtmlComparer("markdown-it", (source) =>
  source.replace(
    SELF_CLOSING,
    (_, name: string, attributes: string) => `<${name}${attributes}></${name}>`,
  ),
);

export { BENIGN, compare, normalize, type Comparison, type Difference };

/** markdown-it with a preset, options, and plugins, and Comark set up the same way with each plugin bridged. */
export function both(
  options: Omit<SetupOptions, "plugins"> & { plugins?: [unknown, ...unknown[]][] } = {},
) {
  const { plugins = [], preset, enable, disable, ...rest } = options;
  const set = Object.fromEntries(
    (["html", "linkify", "typographer", "breaks"] as const).flatMap((name) =>
      rest[name] === undefined ? [] : [[name, rest[name]]],
    ),
  );
  const md = new MarkdownIt(preset ?? "default", set);
  if (enable?.length) md.enable(enable);
  if (disable?.length) md.disable(disable);
  // SAFETY: each entry is a markdown-it plugin and its options.
  for (const [plugin, ...args] of plugins) md.use(plugin as never, ...(args as []));
  const setup = comarkSetup({
    ...options,
    plugins: plugins.map(([plugin, ...args]) => markdownItPlugin(plugin, ...args)),
  });
  return {
    markdownIt: (markdown: string) => md.render(markdown),
    comark: (markdown: string) => comarkHtml(markdown, setup),
  };
}
