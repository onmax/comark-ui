import type { UIMessage } from "ai";
import { hydrate } from "svelte";
import Files from "./Files.svelte";
import Part from "./Part.svelte";

const fixtures = { Files, Part };

/** Hydrates a server render of one of the fixtures. */
export const hydrateFixture = (
  fixture: keyof typeof fixtures,
  target: HTMLElement,
  parts: UIMessage["parts"],
) => hydrate(fixtures[fixture], { target, props: { parts } });
