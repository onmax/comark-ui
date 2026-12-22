import type { MarkdownDocument } from "comark";
import type { Component } from "svelte";

/**
 * The components of `comark-ui/svelte`, for a document parsed elsewhere, where each block's package loads on first
 * use. A page downloads only the blocks it renders. A block shows nothing until its package has loaded, which on the
 * server is never, so `await preload(value)` before a server render and before hydrating it.
 */
// oxlint-disable-next-line no-explicit-any -- the type `@comark/svelte` takes for its components.
export declare const components: Record<string, Component<any>>;

/** Loads the packages of the blocks `value` uses, so the next render draws them at once. */
export declare const preload: (value: Pick<MarkdownDocument, "nodes">) => Promise<void>;
