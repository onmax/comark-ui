import type { UIMessage } from "ai";
import { render as ssr } from "svelte/server";
import { MessageParts } from "../../src/svelte/index.js";
import Files from "./Files.svelte";
import Part from "./Part.svelte";

const fixtures = { Files, Part };

export type Fixture = keyof typeof fixtures;

export const render = (parts: UIMessage["parts"], fixture?: Fixture) =>
  (fixture ? ssr(fixtures[fixture], { props: { parts } }) : ssr(MessageParts, { props: { parts } }))
    .body;
