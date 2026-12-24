// pnpm's `trustPolicy: no-downgrade` refuses a version when any version published before it carries stronger trust
// evidence, and a staged publish approved with 2FA is the strongest. So a package that was ever staged has to be staged
// in every release, and one that never was keeps publishing directly. npm records who approved a staged version, so the
// registry says which package is which.
//
// `stage` stages the first kind for a maintainer to approve on npmjs.com, and `publish` waits for those approvals, then
// publishes the rest.
//
// Usage: node .github/npm-release.ts <stage|publish> <tarball folder>, with uppt's `files` output in FILES
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";

export type Release = { name: string; version: string; tarball: string };
type Published = { versions: Record<string, { _npmUser?: { approver?: unknown } }> };
type Npm = {
  view: (name: string) => Promise<Published | undefined>;
  run: (...args: string[]) => void;
  wait: () => Promise<unknown>;
};

const approvals = "https://www.npmjs.com/settings/onmax_/staged-packages";
const approvalChecks = 40;

/**
 * uppt's dist-tag for a prerelease: its name, or next for a bare number. A stable version gets none, because npm then
 * applies latest itself and refuses to move it back to an older version.
 */
export function distTag(version: string): string | undefined {
  const prerelease = version.split("+")[0].split("-").slice(1).join("-");
  if (!prerelease) return undefined;
  const name = prerelease.replace(/\.\d+$/, "");
  return /^\d+$/.test(name) ? "next" : name;
}

const approved = (published: Published | undefined, version: string) =>
  Boolean(published?.versions[version]?._npmUser?.approver);

/** Releases must come dependencies first, as uppt packs them, so `latest` never names a sibling npm lacks. */
export async function release(
  mode: "stage" | "publish",
  releases: Release[],
  npm: Npm,
  npmTag = "",
): Promise<string[]> {
  const published = await Promise.all(releases.map(({ name }) => npm.view(name)));
  // npm answers E404 to a publish of a name it has never seen, so fail before anything goes out.
  const unregistered = releases.filter((_, index) => !published[index]).map(({ name }) => name);
  if (unregistered.length) {
    throw new Error(
      `Not on npm yet: ${unregistered.join(", ")}. Publish a 0.0.0 placeholder and add its trusted publisher (release.yaml, environment npm, npm publish allowed) first.`,
    );
  }
  const wasStaged = (_: Release, index: number) =>
    Object.keys(published[index]!.versions).some((version) => approved(published[index], version));
  const isLive = ({ version }: Release, index: number) => version in published[index]!.versions;
  // A rerun after a partial release skips what already went out.
  const pending = releases.filter(
    (item, index) => wasStaged(item, index) === (mode === "stage") && !isLive(item, index),
  );

  // npm keeps a version as it was first published, so neither an approval nor a rerun can repair this one.
  const unstaged = releases.filter(
    (item, index) =>
      wasStaged(item, index) && isLive(item, index) && !approved(published[index], item.version),
  );
  if (unstaged.length) {
    throw new Error(
      `Already on npm without a staged publish: ${unstaged.map(({ name }) => name).join(", ")}. pnpm refuses that version, so release a new one.`,
    );
  }

  if (mode === "publish") {
    let waiting = releases.filter((item, index) => wasStaged(item, index) && !isLive(item, index));
    for (let check = 0; waiting.length; check++) {
      const names = waiting.map(({ name, version }) => `${name}@${version}`).join(", ");
      if (check === approvalChecks) {
        throw new Error(`Not on npm: ${names}. Approve them at ${approvals}, then rerun this job.`);
      }
      console.log(`Waiting for approval at ${approvals}: ${names}`);
      await npm.wait();
      const current = await Promise.all(waiting.map(({ name }) => npm.view(name)));
      waiting = waiting.filter(({ version }, index) => !approved(current[index], version));
    }
  }

  for (const { name, version, tarball } of pending) {
    const command = mode === "stage" ? ["stage", "publish"] : ["publish"];
    const tag = npmTag || distTag(version);
    try {
      npm.run(
        ...command,
        tarball,
        "--provenance",
        "--ignore-scripts",
        "--access",
        "public",
        ...(tag ? ["--tag", tag] : []),
      );
    } catch {
      throw new Error(
        mode === "stage"
          ? `npm refused to stage ${name}@${version}. If this run staged it before, approve what is waiting at ${approvals} and rerun this job. On E401, E403, or E404 otherwise, check its trusted publisher: release.yaml, environment npm-stage, npm stage publish allowed.`
          : `npm refused to publish ${name}@${version}. On E401, E403, or E404, check its trusted publisher: release.yaml, environment npm, npm publish allowed. Then rerun this job.`,
      );
    }
  }
  return pending.map(({ name, version }) => `${name}@${version}`);
}

async function view(name: string) {
  // npm's CDN serves this document up to five minutes old and ignores no-cache. `write=true` goes past it.
  const response = await fetch(`https://registry.npmjs.org/${name}?write=true`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`npm answered ${response.status} for ${name}`);
  // SAFETY: the registry's package document has this shape, and a version without an approver leaves it out.
  return (await response.json()) as Published;
}

async function main([mode, folder]: string[]) {
  if ((mode !== "stage" && mode !== "publish") || !folder) {
    throw new Error("Usage: node .github/npm-release.ts <stage|publish> <tarball folder>");
  }
  // SAFETY: uppt/pack writes FILES as a JSON array of file names, and the pack job checks its length.
  const files = JSON.parse(process.env.FILES ?? "") as string[];
  const releases = files.map((file) => {
    const tarball = join(folder, file);
    const manifest = execFileSync("tar", ["-xOzf", tarball, "package/package.json"], {
      encoding: "utf8",
    });
    // SAFETY: npm refuses a tarball whose manifest lacks either field.
    const { name, version } = JSON.parse(manifest) as { name: string; version: string };
    return { name, version, tarball };
  });
  const done = await release(
    mode,
    releases,
    {
      view,
      run: (...args) => execFileSync("npm", args, { stdio: "inherit" }),
      wait: () => new Promise((resolve) => setTimeout(resolve, 15_000)),
    },
    process.env.NPM_TAG,
  );
  if (mode === "stage" && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      done.length
        ? `### Approve on npm, then approve the publish job\n\nAdd all ${done.length} to one batch at ${approvals}:\n\n${done.map((item) => `- ${item}\n`).join("")}`
        : "Nothing to approve on npm.\n",
    );
  }
}

if (import.meta.main) {
  await main(process.argv.slice(2)).catch((error: unknown) => {
    console.log(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
