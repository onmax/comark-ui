// A package npm ever staged must be staged in every release, or pnpm's trustPolicy: no-downgrade refuses the new version.
import { describe, expect, it } from "vite-plus/test";
import { distTag, release } from "../.github/npm-release.ts";

const direct = { _npmUser: { name: "GitHub Actions" } };
const staged = { _npmUser: { name: "GitHub Actions", approver: { name: "onmax_" } } };

/** comark-zoom was staged once, long ago. comark-ui depends on it and never was. */
function registry() {
  const versions: Record<string, Record<string, object>> = {
    "comark-zoom": { "0.1.0": staged, "0.19.0": direct },
    "comark-ui": { "0.19.0": direct },
  };
  const ran: string[] = [];
  let checks = 0;
  return {
    versions,
    ran,
    view: async (name: string) => versions[name] && { versions: { ...versions[name] } },
    run: (...args: string[]) =>
      void ran.push(args.filter((arg) => !arg.startsWith("--")).join(" ")),
    wait: async () => {
      // A maintainer approves while the publish job waits.
      if (++checks === 2) versions["comark-zoom"]["0.20.0"] = staged;
    },
  };
}
const releases = ["comark-zoom", "comark-ui"].map((name) => ({
  name,
  version: "0.20.0",
  tarball: `${name}.tgz`,
}));

describe("release", () => {
  it("stages only what was staged before, and publishes the rest once that is approved", async () => {
    const npm = registry();
    expect(await release("stage", releases, npm)).toEqual(["comark-zoom@0.20.0"]);
    expect(npm.ran).toEqual(["stage publish comark-zoom.tgz public latest"]);

    npm.ran.length = 0;
    expect(await release("publish", releases, npm)).toEqual(["comark-ui@0.20.0"]);
    expect(npm.versions["comark-zoom"]).toHaveProperty(["0.20.0"]);
    expect(npm.ran).toEqual(["publish comark-ui.tgz public latest"]);
  });

  it("publishes nothing while a staged package is missing or went out without approval", async () => {
    const npm = { ...registry(), wait: async () => {} };
    await expect(release("publish", releases, npm)).rejects.toThrow("comark-zoom@0.20.0");
    npm.versions["comark-zoom"]["0.20.0"] = direct;
    await expect(release("publish", releases, npm)).rejects.toThrow("comark-zoom@0.20.0");
    expect(npm.ran).toEqual([]);
  });

  it("skips versions already on npm, so a rerun picks up where it stopped", async () => {
    const npm = registry();
    npm.versions["comark-zoom"]["0.20.0"] = staged;
    npm.versions["comark-ui"]["0.20.0"] = direct;
    expect(await release("stage", releases, npm)).toEqual([]);
    expect(await release("publish", releases, npm)).toEqual([]);
    expect(npm.ran).toEqual([]);
  });

  it("stops before anything goes out when a name is not on npm", async () => {
    const npm = registry();
    const added = { name: "comark-new", version: "0.20.0", tarball: "comark-new.tgz" };
    await expect(release("stage", [...releases, added], npm)).rejects.toThrow("comark-new");
    expect(npm.ran).toEqual([]);
  });
});

it("tags prereleases as uppt does", () => {
  expect(
    ["1.0.0", "1.0.0+a-b", "1.0.0-beta.2", "1.0.0-0", "1.0.0-rc-x.1", "1.0.0-rc"].map(distTag),
  ).toEqual(["latest", "latest", "beta", "next", "rc-x", "rc"]);
});
