import type { MarkdownProps } from "@comark/svelte";
import type { Component, Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Block, MessagePart, Step } from "comark-chat";

export { read, valueText } from "comark-chat";
export type { Block, MessagePart, Step, StepStatus, ToolValue } from "comark-chat";

type Of<Union, Kind> = Extract<Union, { kind: Kind }>;

type MarkdownOptions = Pick<MarkdownProps, "plugins" | "components" | "options">;

export declare const MessageMarkdown: Component<
  MarkdownOptions & { value?: string; streaming?: boolean }
>;

/**
 * Replaces a part. Its second argument draws the default, so an override that handles only some parts renders it for
 * the rest: `{#snippet file(block, standard)}`. An override that renders nothing hides the part.
 */
type Override<Props> = Snippet<[Props, Snippet]>;

type Overrides = {
  /** Replaces the Markdown of every text and reasoning part, for an app with its own Markdown component. */
  markdown?: Override<{ value: string; streaming: boolean }>;
  /** Replaces any part. A reasoning, tool, or source part stays inside its step of the trace. */
  part?: Override<{ index: number; part: MessagePart }>;
  text?: Override<Of<Block, "text">>;
  reasoning?: Override<Of<Step, "reasoning">>;
  tool?: Override<Of<Step, "tool">>;
  source?: Override<Of<Step, "source">>;
  file?: Override<Of<Block, "file">>;
  step?: Snippet<[Of<Block, "step-start">]>;
  fallback?: Snippet<[Of<Block, "other">]>;
};

type Own = MarkdownOptions &
  Overrides & {
    parts: readonly MessagePart[];
    /** The message is still arriving: the last reasoning reads "Thinking" and text shows a caret. */
    streaming?: boolean;
  };

/** Any other attribute goes on the root element. */
export declare const MessageParts: Component<
  Own & Omit<HTMLAttributes<HTMLDivElement>, keyof Own | "children">
>;
