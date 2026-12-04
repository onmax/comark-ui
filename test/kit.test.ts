// Plugins build on the kit in shared/: walk and isContent in nodes.ts, report in issues.ts, once in html.ts, clip in
// text.ts, and dataOf and propsOf in props.ts. An agent that starts a plugin from a sibling package copies that
// package's private helpers along with it, which is how most of these copies began. This fails on a new copy.
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";

const repo = new URL("../", import.meta.url);
const sources = [
  ...readdirSync(new URL("packages/", repo), { recursive: true, encoding: "utf8" })
    .map((path) => `packages/${path}`)
    // The migrators copy modules from one another on purpose, so each installs without the others.
    .filter((path) => /^packages\/[^/]+\/src\/.+\.ts$/.test(path) && !/-to-comark\//.test(path)),
  ...readdirSync(new URL("docs/", repo))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => `docs/${name}`),
];
const lines = sources.flatMap((path) =>
  readFileSync(new URL(path, repo), "utf8")
    .split("\n")
    .map((line, index) => ({ at: `${path}:${index + 1}`, line })),
);
const find = (pattern: RegExp, allowed: string[] = []) =>
  lines
    .filter(({ at, line }) => pattern.test(line) && !allowed.some((path) => at.startsWith(path)))
    .map(({ at, line }) => `${at}  ${line.trim()}`);

it("reports issues with report(), which appends", () => {
  expect(find(/\bmeta\.(issues|issueRules)\s*=(?!=)/)).toEqual([]);
});

it("writes a renderer's styles and scripts once per document with once()", () => {
  expect(find(/\.has\((state\.)?context\)/)).toEqual([]);
});

it("has no copy of a kit helper", () => {
  // The bodies of isElement, childrenOf, and clip, and the Data type, rather than their names: walk and propsOf are
  // common names for other things.
  const copy =
    /Array\.isArray\(\w+\) && \w+\[0\] !== null|\(\[, , \.\.\.\w+\]: ElementNode\)|slice\(0, 39\)\}…|^(export )?type Data\b/;
  // comments quotes a suggested edit with its spaces, since a change of spacing is the edit itself.
  expect(find(copy, ["packages/comments/src/read.ts:"])).toEqual([]);
});

it("casts no more element children than it did", () => {
  // Each cast left is in a walker that writes to its parent by index or awaits each node, which walk() doesn't do.
  // Lower the number when you remove one.
  expect(find(/ as (Ast)?Node\[\]| as Array<(Ast)?Node>/)).toHaveLength(21);
});
