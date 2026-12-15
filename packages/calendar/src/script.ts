// The renderer inlines this function. Only the week strip changes. Each detail stays in the document once.
export function script() {
  const day = 86400000;
  const monday = (n: number) => n - ((new Date(n).getUTCDay() + 6) % 7) * day;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, part: string, text = "") => {
    const el = document.createElement(tag);
    el.className = "ccal-" + part;
    el.textContent = text;
    return el;
  };
  function button(label: string, caption: string, click: () => void) {
    const el = make("button", "button", caption);
    el.type = "button";
    el.ariaLabel = label;
    el.onclick = click;
    return el;
  }
  const states = new Map([
    ["published", "success"],
    ["publicado", "success"],
    ["scheduled", "info"],
    ["programado", "info"],
    ["por aprobar", "warning"],
    ["pending", "warning"],
    ["idea", "idea"],
  ]);
  function dot(status: string) {
    const el = make("span", "dot");
    el.dataset.tone = states.get(status.toLowerCase()) ?? "neutral";
    return el;
  }
  // The parser can connect the calendar before the browser assigns :target.
  function fragment() {
    const id = location.hash.slice(1);
    if (!id) return null;
    try {
      return document.getElementById(decodeURIComponent(id));
    } catch {
      return document.getElementById(id);
    }
  }
  function setup(root: HTMLElement) {
    const layout = root.querySelector<HTMLElement>(":scope > .ccal-layout")!;
    const es = root.lang === "es";
    const tz = root.dataset.tz!;
    const city = tz.split("/").pop()!.replaceAll("_", " ");
    const today = Date.parse(new Date().toLocaleDateString("sv-SE", { timeZone: tz }));
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(root.lang, { ...options, timeZone: "UTC" });
    const dates = format({ day: "numeric", month: "short", year: "numeric" });
    const weekday = format({ weekday: "short" });
    const long = format({ weekday: "long", day: "numeric", month: "short" });
    const items = [...layout.querySelectorAll<HTMLElement>(":scope > .ccal-pane > .ccal-event")]
      .map((panel) => {
        const at = panel.dataset.at!;
        const date = Date.parse(at.slice(0, 10));
        const time = at.slice(11) || (es ? "Sin hora" : "No time");
        const heading = panel.querySelector(".ccal-heading")!;
        const title = heading.querySelector(".ccal-name")!.textContent;
        const badge = heading.querySelector(".ccal-status");
        const status = badge?.textContent ?? "";
        badge?.prepend(dot(status));
        const label = long.format(date) + " · " + time + " · " + city;
        panel.querySelector("time")!.textContent = label;
        const summary = panel.dataset.summary || title;
        const card = button([summary, label, status].filter(Boolean).join(", "), "", () =>
          select(date, panel),
        );
        card.className = "ccal-card";
        const stamp = make("span", "stamp", time);
        if (status) stamp.prepend(dot(status));
        card.append(stamp, make("span", "title", summary));
        const pictures = make("span", "pictures");
        for (const image of panel.querySelectorAll<HTMLImageElement>('img[alt]:not([alt=""])')) {
          const thumb = make("img", "thumb");
          thumb.alt = "";
          thumb.src = image.src;
          pictures.append(thumb);
          if (pictures.childElementCount === 2) break;
        }
        if (pictures.childElementCount) card.append(pictures);
        return { panel, card, status, date, order: at.slice(11) || "24:00" };
      })
      .sort((a, b) => a.date - b.date || a.order.localeCompare(b.order));
    const start = root.dataset.from ? Date.parse(root.dataset.from) : items[0]?.date;
    const end = root.dataset.to ? Date.parse(root.dataset.to) : items.at(-1)?.date;
    if (start === undefined || end === undefined) return;
    const first = monday(Math.min(start, items[0]?.date ?? start));
    const last = monday(Math.max(end, items.at(-1)?.date ?? end));
    let week = Number.NaN;
    let active = -1;
    const bar = make("div", "bar");
    const range = make("strong", "range");
    const count = make("span", "count");
    const info = make("div", "info");
    info.ariaLive = "polite";
    info.append(range, count);
    const previous = button(es ? "Semana anterior" : "Previous week", "‹", () =>
      show(week - 7 * day),
    );
    const next = button(es ? "Semana siguiente" : "Next week", "›", () => show(week + 7 * day));
    const todayLabel = es ? "Hoy" : "Today";
    const now = button(todayLabel, todayLabel, () =>
      select(today, items.find((item) => item.date === today)?.panel),
    );
    now.disabled = monday(today) < first || monday(today) > last;
    bar.append(info, previous, now, next);
    now.classList.add("ccal-today");
    const board = make("div", "board");
    const grid = make("div", "grid");
    const legend = make("div", "legend");
    board.append(grid, legend);
    const controls = make("div", "controls");
    const move = (delta: number) => {
      const item = items[active + delta]!;
      select(item.date, item.panel);
    };
    const back = button(es ? "Evento anterior" : "Previous event", "‹", () => move(-1));
    const forward = button(es ? "Evento siguiente" : "Next event", "›", () => move(1));
    controls.append(back, forward);
    const announce = make("span", "announce");
    announce.ariaLive = "polite";
    controls.append(announce);
    layout.before(bar);
    layout.prepend(board);
    layout.querySelector(".ccal-pane")!.prepend(controls);

    function draw() {
      range.textContent = dates.formatRange(week, week + 6 * day);
      previous.disabled = week <= first;
      next.disabled = week >= last;
      grid.replaceChildren();
      legend.replaceChildren();
      const statuses = new Set<string>();
      let total = 0;
      for (let i = 0; i < 7; i++) {
        const date = week + i * day;
        const entries = items.filter((item) => item.date === date);
        const column = make("div", "day");
        const empty = es ? "Libre" : "Free";
        const header = button(long.format(date) + ", " + (entries.length || empty), "", () =>
          select(date, entries[0]?.panel),
        );
        header.className = "ccal-date";
        header.append(make("span", "weekday", weekday.format(date)));
        if (entries.length > 1) header.append(make("span", "number", String(entries.length)));
        header.append(make("span", "daynum", String(new Date(date).getUTCDate())));
        if (date === today) header.setAttribute("aria-current", "date");
        const dots = make("span", "dots");
        const stack = make("div", "stack");
        for (const { card, status } of entries) {
          if (status) statuses.add(status);
          if (dots.childElementCount < 3) dots.append(dot(status));
          stack.append(card);
        }
        total += entries.length;
        if (!entries.length) stack.append(make("span", "empty", empty));
        header.append(dots);
        column.append(header, stack);
        grid.append(column);
      }
      count.textContent =
        city +
        " · " +
        total +
        (es ? (total === 1 ? " evento" : " eventos") : total === 1 ? " event" : " events");
      for (const status of statuses) {
        const label = make("span", "key", status);
        label.prepend(dot(status));
        legend.append(label);
      }
    }
    function select(date: number, panel?: HTMLElement) {
      const focused = document.activeElement;
      if (week !== monday(date)) {
        week = monday(date);
        draw();
      }
      for (const [i, column] of [...grid.children].entries()) {
        column.querySelector("button")!.ariaPressed = String(week + i * day === date);
      }
      active = items.findIndex((item) => item.panel === panel);
      controls.hidden = !panel;
      back.disabled = active <= 0;
      forward.disabled = active >= items.length - 1;
      for (const item of items) {
        item.panel.hidden = item.panel !== panel;
        item.card.ariaPressed = String(item.panel === panel);
      }
      const card = items[active]?.card;
      if (focused instanceof HTMLButtonElement && focused.disabled && root.contains(focused)) {
        if (focused === previous) next.focus({ preventScroll: true });
        if (focused === next) previous.focus({ preventScroll: true });
        if (focused === back) forward.focus({ preventScroll: true });
        if (focused === forward) back.focus({ preventScroll: true });
      }
      announce.textContent = card?.ariaLabel ?? "";
      if (card) {
        const stack = card.parentElement!;
        const offset = card.getBoundingClientRect().top - stack.getBoundingClientRect().top;
        if (offset < 0 || offset + card.offsetHeight > stack.clientHeight)
          stack.scrollTop += offset - 8;
      }
      root.dispatchEvent(
        new CustomEvent("comark:select", { bubbles: true, detail: { id: panel?.id } }),
      );
    }
    function show(date: number) {
      const start = monday(date);
      const item =
        items.find((entry) => entry.date === date) ??
        items.find((entry) => entry.date >= start && entry.date < start + 7 * day);
      select(item?.date ?? date, item?.panel);
    }
    function reveal(target: EventTarget | null) {
      const item = target instanceof Element && items.find((entry) => entry.panel.contains(target));
      if (item) select(item.date, item.panel);
      return !!item;
    }
    root.addEventListener("comark:reveal", (event) => reveal(event.target));
    if (!reveal(fragment())) show(monday(today) >= first && monday(today) <= last ? today : first);
  }
  if (customElements.get("comark-calendar-end")) return;
  customElements.define(
    "comark-calendar-end",
    class extends HTMLElement {
      connectedCallback() {
        const root = this.parentElement;
        if (root?.matches(".ccal") && !root.querySelector(":scope > .ccal-bar")) setup(root);
      }
    },
  );
  window.addEventListener("hashchange", () => {
    const target = fragment();
    if (!target?.closest(".ccal-event")) return;
    target.dispatchEvent(new CustomEvent("comark:reveal", { bubbles: true }));
    target.scrollIntoView();
  });
}
