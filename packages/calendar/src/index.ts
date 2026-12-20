import { defineComarkPlugin, type Node, type ElementNode } from "comark";
import { textContent } from "comark/utils";
import { childrenOf, isContent, isElement, walk } from "../../../shared/nodes.ts";
import { type Issue, report } from "../../../shared/issues.ts";
import { dataOf, propsOf } from "../../../shared/props.ts";
import { clip, text } from "../../../shared/text.ts";

const date = (value: string) =>
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

export type CalendarMeta = { issues: string[]; issueRules: Record<string, string> };

// Streaming reuses finished calendars after their bindings and named slots have been resolved.
const originals = new WeakMap<ElementNode, ElementNode>();

/** Read local civil dates, leaving each event's Markdown in place for the other plugins. */
export default defineComarkPlugin<void, CalendarMeta>(() => ({
  name: "comark-calendar",
  post({ tree }) {
    const data = dataOf(tree);
    const issues: Issue[] = [];
    const ids = new Set<string>();
    const calendars: ElementNode[] = [];
    const prepare = (node: ElementNode, inCalendar = false): ElementNode => {
      const calendar = node[0] === "calendar";
      const source = calendar ? (originals.get(node) ?? node) : node;
      let copy: ElementNode | undefined;
      if (calendar) {
        copy = [...source];
        calendars.push(copy);
        originals.set(copy, source);
      } else if (source[0] === "event") {
        if (inCalendar) copy = [...source];
      } else if (source[1].id) ids.add(text(source[1].id));

      // Copy the path as well, since the previous document still owns the original parent.
      for (let index = 2; index < source.length; index++) {
        const child = source[index];
        if (!isElement(child)) continue;
        const next = prepare(child, calendar);
        if (next === child) continue;
        copy ??= [...source];
        copy[index] = next;
      }
      return copy ?? source;
    };
    walk(tree.nodes, prepare);
    for (const node of calendars) {
      const props = propsOf(node, data);
      const tz = text(props.tz) || "UTC";
      const from = text(props.from);
      const to = text(props.to);
      const invalid = (message: string) =>
        issues.push({ rule: "comark/calendar/invalid-calendar", message });
      let zone = tz;
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
      } catch {
        invalid(`::calendar: replace “${clip(tz)}” with an IANA time zone such as Europe/Madrid.`);
        zone = "UTC";
      }
      const range = (!from || date(from)) && (!to || date(to)) && (!from || !to || from <= to);
      if (!range) invalid("::calendar: write from and to as YYYY-MM-DD, earliest first.");
      node[1] = {
        tz: zone,
        lang: text(props.lang) === "es" ? "es" : "en",
        from: range ? from : "",
        to: range ? to : "",
      };
      const entries = childrenOf(node).filter(isContent);
      if (
        (!entries.length && !(range && from && to)) ||
        entries.some((child) => !isElement(child) || child[0] !== "event")
      )
        invalid(
          "::calendar: put each entry in an ::event block or give an empty calendar both from and to.",
        );
      for (const entry of entries) {
        if (!isElement(entry) || entry[0] !== "event") continue;
        const values = propsOf(entry, data);
        const at = text(values.at);
        const id = text(values.id);
        const body: Node[] = [];
        let summary = "";
        for (const part of childrenOf(entry)) {
          if (!isElement(part) || part[0] !== "template") body.push(part);
          else if (part[1].name === "summary") summary = textContent(part).trim();
          else if (part[1].name === "footer")
            body.push(["div", { class: "ccal-footer" }, ...childrenOf(part)]);
          else body.push(...childrenOf(part));
        }
        const title = text(values.title) || summary;
        const valid =
          date(at.slice(0, 10)) && /^(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(at.slice(10));
        if (!valid || !title)
          issues.push({
            rule: "comark/calendar/invalid-event",
            message: `::event “${clip(title || at)}”: give it a title or #summary and an at date like 2026-12-17 or 2026-12-17T17:23.`,
          });
        const unique = id && !ids.has(id) && !/\s/.test(id);
        if (id && !unique)
          issues.push({
            rule: "comark/calendar/invalid-event",
            message: `::event: replace “${clip(id)}” with a unique id without spaces.`,
          });
        if (unique) ids.add(id);
        entry[1] = {
          id: unique ? id : "",
          at: valid && title ? at : "",
          title: title || at,
          summary,
          status: text(values.status),
        };
        entry.splice(2, entry.length, ...body);
      }
    }
    report(tree.meta, issues);
  },
}));
