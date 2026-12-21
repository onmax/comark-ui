import { writeSync } from "node:fs";
import { parseArgs } from "node:util";
import { errorText } from "./text.ts";

/** Answer help and option errors before loading a migrator's Markdown parsers. */
export function migrationArgs(usage: string, { allowForce = false } = {}) {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        write: { type: "boolean", default: false },
        ...(allowForce ? { force: { type: "boolean", default: false } } : {}),
        json: { type: "boolean", default: false },
        verbose: { type: "boolean", default: false },
        syntax: { type: "string", default: "comark" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    writeSync(process.stderr.fd, `${errorText(error)}\n\n${usage}\n`);
    process.exit(1);
  }
  const { positionals, values } = parsed;
  const [command, ...rest] = positionals;
  if (values.help || command === undefined || command === "help") {
    writeSync(process.stdout.fd, `${usage}\n`);
    process.exit(0);
  }
  if (values.syntax !== "comark" && values.syntax !== "plain") {
    writeSync(
      process.stderr.fd,
      `Invalid --syntax \`${values.syntax}\`: expected \`comark\` or \`plain\`.\n\n${usage}\n`,
    );
    process.exit(1);
  }
  return { command, rest, values };
}
