import type { NodeHandler } from "comark";
import { attr, inlineScript, once } from "../../../shared/html.ts";
import { script } from "./script.ts";
import { css } from "./styles.ts";

export { default, type CalendarMeta } from "./index.ts";
export const scripts = [inlineScript(`(${script.toString()})()`)];
const runtime = once(`<style data-comark-calendar>${css}</style><script>${scripts[0]}</script>`);

const calendar: NodeHandler = async (node, state) => {
  const [, { tz, lang, from, to }] = node;
  return `<div class="ccal" data-comark-frame data-wide lang="${attr(lang)}" data-tz="${attr(tz)}" data-from="${attr(from)}" data-to="${attr(to)}"><div class="ccal-layout"><div class="ccal-pane">${await state.flow(node, state)}</div></div><comark-calendar-end hidden></comark-calendar-end></div>${runtime(state)}`;
};

const event: NodeHandler = async (node, state) => {
  const [, { at, id, title, status, summary }] = node;
  const body = await state.flow(node, state);
  const name = `<strong class="ccal-name">${attr(title)}</strong>`;
  if (!at) return name + body;
  const badge = status ? `<span class="ccal-status">${attr(status)}</span>` : "";
  return `<section class="ccal-event"${id ? ` id="${attr(id)}"` : ""} data-at="${attr(at)}" data-summary="${attr(summary)}"><div class="ccal-heading">${name}${badge}</div><time datetime="${attr(at)}">${attr(at).replace("T", " ")}</time>${body}</section>`;
};

export const components: Record<"calendar" | "event", NodeHandler> = { calendar, event };
