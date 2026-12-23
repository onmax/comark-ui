#!/usr/bin/env node
import { existsSync } from "node:fs";
import { glob } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import pkg from "../package.json" with { type: "json" };
import type { Config, Diagnostic } from "./index.ts";
import { errorText } from "../../../shared/text.ts";

const USAGE = `Usage: comark-lint <file or glob>... [--format text|json] [--config comark-lint.config.ts] [--check-urls]
       comark-lint --version

Checks Comark documents with every comark-ui package installed. Exits with 1 if there are problems.
Without --config, it loads comark-lint.config.ts (or .mts, .mjs, .js, or a lint-comark.config file)
from the working directory when there is one.
--check-urls also requests every external URL and reports dead ones.
The command is also installed as lint-comark.`;

function args() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        format: { type: "string", default: "text" },
        config: { type: "string", short: "c" },
        "check-urls": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    // Node's message goes on to explain `--`, which a mistyped option doesn't need.
    console.error(`comark-lint: ${errorText(error).replace(/\.(?: .*)?$/s, "")}.`);
    console.error(USAGE);
    process.exit(2);
  }
}
const { positionals, values } = args();

if (values.version) {
  console.log(pkg.version);
  process.exit(0);
}
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (values.format !== "text" && values.format !== "json") {
  console.error(
    `comark-lint: invalid --format \`${values.format}\`, expected text or json.\n\n${USAGE}`,
  );
  process.exit(2);
}
if (!positionals.length) {
  console.error(`comark-lint: expected at least one file or glob.\n\n${USAGE}`);
  process.exit(2);
}

let failed = false;
const fail = (message: string) => {
  console.error(`comark-lint: ${message}`);
  failed = true;
};

const configFile =
  values.config ??
  ["comark-lint", "lint-comark"]
    .flatMap((name) => ["ts", "mts", "mjs", "js"].map((extension) => `${name}.config.${extension}`))
    .find((file) => existsSync(file));
let config: Config = {};
if (configFile) {
  try {
    // SAFETY: a config module's default export is the object defineConfig returns.
    const module = (await import(pathToFileURL(resolve(configFile)).href)) as {
      default?: Config;
    };
    config = module.default ?? {};
  } catch (error) {
    fail(`can't load ${configFile}: ${errorText(error)}`);
    process.exit(2);
  }
}

const files = new Set<string>();
for (const input of positionals) {
  if (!/[*?[\]{}]/.test(input)) {
    files.add(input);
    continue;
  }
  const matches: string[] = [];
  for await (const match of glob(input, {
    exclude: (path) => /(?:^|[/\\])(?:node_modules|dist)$/.test(path),
  }))
    matches.push(match);
  if (!matches.length) fail(`${input} matches no files`);
  for (const match of matches.sort()) files.add(match);
}

const results: (Omit<Diagnostic, "cause"> & { file: string })[] = [];
if (files.size) {
  const { lintFiles, resolveConfig } = await import("./index.ts");
  const options = await resolveConfig(config);
  if (values["check-urls"]) options.links = { ...options.links, urls: options.links?.urls || true };
  for (const { file, text, diagnostics } of await lintFiles([...files], options)) {
    if (text === undefined) fail(`can't read ${file}`);
    // Exceptions can contain cycles; the CLI keeps its results serializable.
    for (const { rule, severity, line, column, message, fix } of diagnostics)
      results.push({ file, rule, severity, line, column, message, fix });
  }
}

if (values.format === "json") console.log(JSON.stringify(results, null, 2));
else {
  for (const { file, line, column, rule, message, fix } of results)
    console.log(`${file}:${line}:${column ?? 1} ${rule} ${message} ${fix}`);
  if (!results.length && !failed) console.log("No problems.");
  // A name that is no typo of a known one may be a block the host draws itself, which only the config can tell.
  const unknown = new Set(
    results.flatMap(({ rule, message, fix }) =>
      rule === "comark/unknown-component" && !fix.startsWith("Did you mean")
        ? (/^`:+([\w-]+)`/.exec(message)?.slice(1) ?? [])
        : [],
    ),
  );
  if (unknown.size) {
    const names = [...unknown].map((name) => `"${name}"`).join(", ");
    console.log(
      configFile
        ? `\nIf your renderer draws ${names} itself, add ${unknown.size === 1 ? "it" : "them"} to components in ${configFile}.`
        : `\nIf your renderer draws ${names} itself, name ${unknown.size === 1 ? "it" : "them"} in comark-lint.config.mjs:\n  export default { components: [${names}] }`,
    );
  }
}
process.exit(failed ? 2 : results.length ? 1 : 0);
