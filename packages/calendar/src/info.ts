import type { ComponentInfo } from "../../../shared/component-info.ts";

export const componentInfo = {
  calendar: {
    kind: "block",
    label: "Weekly calendar",
    description: "Seven days of events and a reading pane.",
    props: {
      from: { type: "string", description: "First day to include, YYYY-MM-DD." },
      to: { type: "string", description: "Last day to include, YYYY-MM-DD." },
      tz: {
        type: "string",
        default: "UTC",
        description: "IANA time zone for the dates and times as written.",
      },
      lang: {
        type: "string",
        default: "en",
        description: "Use es for Spanish controls and dates.",
      },
    },
  },
  event: {
    kind: "block",
    label: "Event",
    description: "One card in a calendar. Put the full Markdown in its body.",
    props: {
      id: { type: "string", description: "Unique anchor for a link to this event." },
      at: { type: "string", description: "Local YYYY-MM-DD, optionally followed by THH:mm." },
      title: { type: "string", description: "The heading. Defaults to the summary." },
      status: { type: "string", description: "A short label such as Scheduled or Idea." },
    },
    slots: {
      summary: "Plain text for the card instead of the title.",
      footer: "Markdown under the detail, such as a poll.",
    },
  },
} satisfies Record<string, ComponentInfo>;
