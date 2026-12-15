import type { RuleInfo } from "./types.ts";

export default {
  "comark/calendar/invalid-calendar": {
    code: "COMARK5101",
    title: "Give a calendar a valid date range, time zone and event list",
    severity: "error",
  },
  "comark/calendar/invalid-event": {
    code: "COMARK5102",
    title: "Give each event a local date, title and distinct anchor",
    severity: "error",
  },
} satisfies Record<`comark/calendar/${string}`, RuleInfo>;
