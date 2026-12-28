import type { UIMessage } from "ai";
import { hydrate, mount } from "svelte";
import { MessageParts } from "../../src/svelte/index.js";
import Files from "./Files.svelte";
import Part from "./Part.svelte";

const fixtures = { Files, Part };

/** Hydrates a server render of one of the fixtures. */
export const hydrateFixture = (
  fixture: keyof typeof fixtures,
  target: HTMLElement,
  parts: UIMessage["parts"],
) => hydrate(fixtures[fixture], { target, props: { parts } });

/** Mounts a message in the browser alone, as a chat does with one that arrives. */
export const mountParts = (target: HTMLElement, parts: UIMessage["parts"]) =>
  mount(MessageParts, { target, props: { parts } });
