import type { PresetOptions } from "comark-ui/html/plugins";
import type { LintOptions } from "./index.ts";

/** Every option but `file`, which names one document. */
export type Config = Omit<LintOptions, "file">;

/** Types a `comark-lint.config.ts`. Its plugins and components are added to the installed comark-ui packages. */
export const defineConfig = (config: Config): Config => config;

type Plugin = NonNullable<LintOptions["plugins"]>[number];
type PackageLoader = readonly [
  name: string,
  load: () => Promise<{
    default: () => Plugin | readonly Plugin[];
    components: Record<string, unknown>;
    blocks?: readonly string[];
  }>,
  blocks: readonly string[],
];

// The options the entries below give their own plugins: nothing drawn or downloaded, and files read from disk.
const presetOptions = {
  cast: {},
  charts: { draw: false },
  chips: { download: false },
  badge: { download: false },
  diagrams: { draw: false },
  mermaid: false,
  github: { references: false, html: false },
  links: { external: false },
  table: {},
  tests: {},
  bundle: {},
} satisfies PresetOptions;

// comark-ui brings every package below as its own dependency. Loading it first avoids 48 redundant imports and
// duplicate plugins when the preset is installed. The preset names its own components and blocks. Its plugins entry
// leaves out the renderers, styles, and scripts, which linting never reads and which take most of a cold start.
const presetPackage: PackageLoader = [
  "comark-ui/html/plugins",
  () =>
    import("comark-ui/html/plugins").then(
      ({ plugins, names }) => ({
        default: () => plugins(presetOptions),
        components: {},
        blocks: names(presetOptions),
      }),
      async (error) => {
        // A comark-ui from before this entry.
        if (error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;
        const preset = (await import("comark-ui/html")).default(presetOptions);
        return { ...preset, default: () => preset.plugins };
      },
    ),
  [],
];

const pelePackage: PackageLoader = [
  "comark-pele",
  // Pele renders SVG directly; it has no lint components to discover.
  () => import("comark-pele").then((module) => ({ ...module, components: {} })),
  [],
];

// Each one is an optional peer dependency, so a project that installs individual packages lints with exactly the
// plugins it renders with. The names after a loader are blocks its renderer has no component for: comark-tabs turns
// `::code-group` into tabs while parsing, and renders each `:::tabs-item` inside `::tabs`, and comark-github turns
// `::note` into a callout.
const packages: readonly PackageLoader[] = [
  ["comark-annotate/html", () => import("comark-annotate/html"), []],
  ["comark-calendar/html", () => import("comark-calendar/html"), []],
  ["comark-carousel/html", () => import("comark-carousel/html"), []],
  ["comark-cast/html", () => import("comark-cast/html"), []],
  ["comark-code/html", () => import("comark-code/html"), []],
  ["comark-code-notes/html", () => import("comark-code-notes/html"), []],
  [
    "comark-charts/html",
    // Linting reads no drawings, so it loads no Vega.
    () =>
      import("comark-charts/html").then((module) => ({
        ...module,
        default: () => module.default({ draw: false }),
      })),
    [],
  ],
  ["comark-embed/html", () => import("comark-embed/html"), []],
  [
    "comark-footnotes",
    () => import("comark-footnotes").then((module) => ({ ...module, components: {} })),
    [],
  ],
  [
    "comark-github/html",
    // Of its plugins only callouts make blocks; references and raw HTML have nothing to lint.
    () => import("comark-github/html").then((module) => ({ ...module, default: module.callouts })),
    ["note", "tip", "important", "warning", "caution", "callout"],
  ],
  [
    "comark-chips/html",
    // Linting reads no images, so it downloads none.
    () =>
      import("comark-chips/html").then((module) => ({
        ...module,
        default: () => module.default({ download: false }),
      })),
    [],
  ],
  ["comark-cjk", () => import("comark-cjk").then((module) => ({ ...module, components: {} })), []],
  pelePackage,
  [
    "comark-diagrams/html",
    // Linting reads no drawings, so it sends no diagram to Kroki.
    () =>
      import("comark-diagrams/html").then((module) => ({
        ...module,
        default: () => module.default({ draw: false }),
      })),
    [],
  ],
  [
    "comark-critic",
    () => import("comark-critic").then((module) => ({ ...module, components: {} })),
    [],
  ],
  ["comark-colors/html", () => import("comark-colors/html"), []],
  ["comark-comments/html", () => import("comark-comments/html"), []],
  // Syntax plugins have no components, and are loaded so their syntax isn't read as something else.
  [
    "comark-deflist",
    () => import("comark-deflist").then((module) => ({ ...module, components: {} })),
    [],
  ],
  [
    "comark-figure",
    () => import("comark-figure").then((module) => ({ ...module, components: {} })),
    [],
  ],
  ["comark-diff/html", () => import("comark-diff/html"), []],
  ["comark-icon/html", () => import("comark-icon/html"), []],
  [
    "comark-keys",
    () => import("comark-keys").then((module) => ({ ...module, components: {} })),
    [],
  ],
  ["comark-sources/html", () => import("comark-sources/html"), []],
  ["comark-properties/html", () => import("comark-properties/html"), []],
  [
    "comark-links/html",
    // Neither of its plugins makes blocks, so either one will do.
    () => import("comark-links/html").then((module) => ({ ...module, default: module.anchors })),
    [],
  ],
  ["comark-magic-move/html", () => import("comark-magic-move/html"), []],
  ["comark-mark/html", () => import("comark-mark/html"), []],
  ["comark-mathml/html", () => import("comark-mathml/html"), []],
  ["comark-media/html", () => import("comark-media/html"), []],
  ["comark-metrics/html", () => import("comark-metrics/html"), ["stats"]],
  ["comark-steps/html", () => import("comark-steps/html"), []],
  [
    "comark-table/html",
    // `::table` shares its name with Markdown tables, which no component draws.
    () => import("comark-table/html"),
    ["table"],
  ],
  ["comark-cards/html", () => import("comark-cards/html"), []],
  [
    "comark-badge/html",
    // Linting draws no badges, so it fetches no npm or GitHub data.
    () =>
      import("comark-badge/html").then((module) => ({
        ...module,
        default: () => module.default({ download: false }),
      })),
    [],
  ],
  ["comark-qr/html", () => import("comark-qr/html"), []],
  ["comark-quiz/html", () => import("comark-quiz/html"), []],
  ["comark-fields/html", () => import("comark-fields/html"), []],
  [
    "comark-details/html",
    () => import("comark-details/html"),
    ["details", "accordion-item", "collapsible"],
  ],
  [
    "comark-reading-time",
    // It writes only `meta`, so it has no components and nothing to lint, but it runs as the host's would.
    () => import("comark-reading-time").then((module) => ({ ...module, components: {} })),
    [],
  ],
  ["comark-file-tree/html", () => import("comark-file-tree/html"), []],
  ["comark-files/html", () => import("comark-files/html"), []],
  ["comark-tabs/html", () => import("comark-tabs/html"), ["code-group", "tabs-item"]],
  ["comark-tests/html", () => import("comark-tests/html"), []],
  ["comark-git-graph/html", () => import("comark-git-graph/html"), []],
  ["comark-bundle/html", () => import("comark-bundle/html"), []],
  ["comark-social/html", () => import("comark-social/html"), ["message"]],
  ["comark-time/html", () => import("comark-time/html"), ["time"]],
  [
    "comark-xref",
    // It draws with plain elements, so it has no components; `:ref` is replaced while parsing.
    () => import("comark-xref").then((module) => ({ ...module, components: {} })),
    ["ref"],
  ],
  ["comark-outline/html", () => import("comark-outline/html"), []],
  ["comark-zoom/html", () => import("comark-zoom/html"), []],
  ["comark-motion/html", () => import("comark-motion/html"), []],
];

const missing = (error: unknown, name: string) =>
  error instanceof Error &&
  "code" in error &&
  error.code === "ERR_MODULE_NOT_FOUND" &&
  error.message.match(/Cannot find package '([^']+)'/)?.[1] ===
    name.match(/^(@[^/]+\/)?[^/]+/)?.[0];

async function tryLoad([name, load, blocks]: PackageLoader) {
  try {
    return { module: await load(), blocks };
  } catch (error) {
    if (missing(error, name)) return undefined;
    throw error;
  }
}

/** The parse plugins and components of every comark-ui package installed, plus `config`'s, and its other options. */
export async function resolveConfig(
  config: Config = {},
): Promise<Config & Required<Pick<LintOptions, "plugins" | "components">>> {
  const preset = await tryLoad(presetPackage);
  const loaded = preset
    ? [preset, await tryLoad(pelePackage)]
    : await Promise.all(packages.map(tryLoad));
  const found = loaded.filter((entry) => entry !== undefined);
  const extra = config.components ?? [];
  return {
    ...config,
    plugins: [
      ...found.flatMap(({ module }) => {
        const result = module.default();
        return Array.isArray(result) ? result : [result];
      }),
      ...(config.plugins ?? []),
    ],
    components: [
      ...found.flatMap(({ module, blocks }) => [
        ...Object.keys(module.components),
        ...(module.blocks ?? []),
        ...blocks,
      ]),
      ...(Array.isArray(extra) ? extra : Object.keys(extra)),
    ],
  };
}
