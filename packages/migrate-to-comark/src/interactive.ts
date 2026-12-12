import type { Detection } from "readerly";

/** Whether the wizard may ask: only a person on a terminal, never an agent, CI, a pipe, or a run that already says what to do. */
export function shouldPrompt(
  flags: { yes: boolean; dryRun: boolean; json: boolean },
  detection: Detection,
): boolean {
  return (
    !flags.yes &&
    !flags.dryRun &&
    !flags.json &&
    detection.reader === "terminal" &&
    detection.stdin.isTTY &&
    detection.stdout.isTTY
  );
}
