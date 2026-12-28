import { copyBar } from "../../../shared/copy-bar.ts";
declare global {
  interface Window {
    __comarkTable?: { users: number; stop: () => void };
  }
}

export function bar(): string {
  return copyBar("ctb", "data-table-copy", "table", "Copy table", [
    ["markdown", "Markdown", "A table that renders on GitHub"],
    ["csv", "CSV", "Comma-separated text"],
  ]);
}

/**
 * Starts the copy buttons and sortable headers of every `.ctb` table on the page and returns a function that stops
 * them. Every caller shares one set of listeners, which stop with the last caller. The function is self-contained: the
 * HTML renderer inlines its source as a script, so it must not use anything from outside its body.
 */
export function start(css: string): () => void {
  const running = window.__comarkTable;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  // The page may already carry the styles: the HTML renderer inlines them, and an app that imports style.css has them
  // as a `link` or a `style` with a final rule that declares the font `~table~`.
  if (
    !document.querySelector("style[data-comark-table],link[data-comark-table]") &&
    ![...(document.fonts ?? [])].some((face) => face.family.includes("~table~"))
  ) {
    const style = document.createElement("style");
    style.setAttribute("data-comark-table", "");
    style.textContent = css;
    document.head.append(style);
  }
  document.documentElement.setAttribute("data-table-ready", "");

  const cells = (table: HTMLTableElement) =>
    [...table.rows].map((row) => [...row.cells].map((cell) => (cell.textContent ?? "").trim()));
  const csv = (rows: string[][]) =>
    rows
      .map((row) =>
        row
          .map((cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell))
          .join(","),
      )
      .join("\n");
  const tsv = (rows: string[][]) =>
    rows.map((row) => row.map((cell) => cell.replace(/[\t\n]+/g, " ")).join("\t")).join("\n");
  const markdown = ([header = [], ...body]: string[][]) =>
    [header, header.map(() => "---"), ...body]
      .map(
        (row) =>
          `| ${row.map((cell) => cell.replaceAll("|", "\\|").replaceAll("\n", " ")).join(" | ")} |`,
      )
      .join("\n");
  const escape = (cell: string) =>
    cell.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  // Tags are built from their names, so this script's source, inlined in the page, holds no table markup of its own.
  const el = (tag: string, inner: string) => `<${tag}>${inner}</${tag}>`;
  const tr = (line: string[], tag: string) =>
    el("tr", line.map((cell) => el(tag, escape(cell))).join(""));
  const html = ([header = [], ...body]: string[][]) =>
    el(
      "table",
      el("thead", tr(header, "th")) + el("tbody", body.map((line) => tr(line, "td")).join("")),
    );
  const named = (format: string) =>
    format === "csv" ? "CSV" : format === "markdown" ? "Markdown" : format;

  // SAFETY: comark-motion's runtime sets it, and this package doesn't depend on comark-motion.
  const motion = () =>
    (
      window as {
        __comarkMotion?: {
          ring: (element: HTMLElement) => void;
          swapIcon: (container: HTMLElement, icon: Element) => void;
        };
      }
    ).__comarkMotion;
  // Without the motion layer the styles swap the icons at once by `data-state`. With it, the button holds only the
  // icon it shows, and the layer blurs the old one out as the new one comes in.
  const claimed = new WeakSet<HTMLElement>();
  const claim = (button: HTMLElement) => {
    const saved = button.nextElementSibling;
    if (saved instanceof HTMLTemplateElement && saved.hasAttribute("data-copy-icons")) {
      if (!claimed.has(button)) {
        const idle = saved.content.firstElementChild;
        if (!idle) return;
        button.replaceChildren(idle.cloneNode(true));
        claimed.add(button);
      }
      return saved.content;
    }
    const idle = button.querySelector(":scope>svg:first-child");
    const check = button.querySelector(":scope>svg+svg");
    if (!idle || !check) return undefined;
    const template = document.createElement("template");
    template.setAttribute("data-copy-icons", "");
    template.content.append(idle.cloneNode(true), check);
    button.after(template);
    claimed.add(button);
    button.setAttribute("data-icon-swap", "");
    return template.content;
  };
  const swap = (button: HTMLElement, done: boolean) => {
    const layer = motion();
    const icon = layer && claim(button)?.children[done ? 1 : 0]?.cloneNode(true);
    if (layer && icon instanceof Element) layer.swapIcon(button, icon);
  };
  // The layer squashes the icon of an icon-only control, so the button gives up its hidden icon before the layer's
  // listener on the document sees the press: a listener on the window hears it first.
  const pressed = (event: Event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(".ctb>.ctb-bar .ctb-copy-main")
        : null;
    if (button && motion()) claim(button);
  };
  window.addEventListener("pointerdown", pressed, { capture: true, signal: listeners.signal });
  window.addEventListener("keydown", pressed, { capture: true, signal: listeners.signal });

  function copy(root: Element, format: string) {
    const table = root.querySelector("table");
    const status = root.querySelector(".ctb-status");
    const main = root.querySelector<HTMLElement>(".ctb-copy-main");
    if (!table || !status) return;
    const rows = cells(table);
    const say = (message: string, state: string) => {
      status.textContent = message;
      main?.setAttribute("data-state", state);
      if (main && state === "done") {
        swap(main, true);
        const control = main.parentElement;
        if (control) motion()?.ring(control);
      }
      setTimeout(() => {
        if (status.textContent !== message) return;
        status.textContent = "";
        main?.removeAttribute("data-state");
        if (main) swap(main, false);
      }, 1500);
    };
    // SAFETY: `clipboard` is missing outside secure contexts, whatever the DOM types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) return say("Couldn't copy here", "failed");
    const text = format === "csv" ? csv(rows) : format === "markdown" ? markdown(rows) : tsv(rows);
    // A table goes up as HTML too, which spreadsheets and editors paste as cells; the tab-separated text is for the
    // rest, and for browsers that can only write text.
    const written =
      format === "table" && "ClipboardItem" in window
        ? clipboard.write([
            new ClipboardItem({
              "text/html": new Blob([html(rows)], { type: "text/html" }),
              "text/plain": new Blob([text], { type: "text/plain" }),
            }),
          ])
        : clipboard.writeText(text);
    written.then(
      () => say(`Copied as ${named(format)}`, "done"),
      () => say("Couldn't copy here", "failed"),
    );
  }

  // The menu of formats. It closes on a choice, Escape, Tab, or a click anywhere else, and arrows move through it.
  function close(more: HTMLElement, focus = false) {
    const menu = more.nextElementSibling;
    if (!(menu instanceof HTMLElement) || menu.hidden) return;
    menu.hidden = true;
    more.setAttribute("aria-expanded", "false");
    if (focus) more.focus();
  }
  function open(more: HTMLElement) {
    const menu = more.nextElementSibling;
    if (!(menu instanceof HTMLElement)) return;
    menu.hidden = false;
    more.setAttribute("aria-expanded", "true");
    menu.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }
  const closeAll = (except?: Element) => {
    for (const more of document.querySelectorAll<HTMLElement>(".ctb-copy-more[aria-expanded=true]"))
      if (more !== except) close(more);
  };

  // Numbers sort as numbers, with their commas and units, and everything else as words, so "10" follows "9".
  const words = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const number = (cell: string) =>
    /^[+-]?(?:\d[\d,]*(?:\.\d+)?|\.\d+)/.test(cell)
      ? Number.parseFloat(cell.replaceAll(",", ""))
      : Number.NaN;
  function sort(header: HTMLTableCellElement) {
    const table = header.closest("table");
    const body = table?.tBodies[0];
    if (!table || !body) return;
    const ascending = header.getAttribute("aria-sort") !== "ascending";
    for (const other of table.querySelectorAll("th[aria-sort]")) other.removeAttribute("aria-sort");
    header.setAttribute("aria-sort", ascending ? "ascending" : "descending");
    const column = header.cellIndex;
    // Each cell is read once, not at every comparison.
    const rows = Array.from(body.rows, (row) => {
      const cell = (row.cells[column]?.textContent ?? "").trim();
      return { row, cell, value: number(cell) };
    });
    rows.sort((a, b) => {
      const order =
        Number.isNaN(a.value) || Number.isNaN(b.value)
          ? words.compare(a.cell, b.cell)
          : a.value - b.value;
      return ascending ? order : -order;
    });
    // A fragment takes any number of rows, where `append(...rows)` runs out of arguments on a very long table.
    const sorted = document.createDocumentFragment();
    for (const { row } of rows) sorted.append(row);
    body.append(sorted);
  }

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const more = target?.closest<HTMLElement>(".ctb>.ctb-bar .ctb-copy-more");
      closeAll(more ?? undefined);
      if (more) return more.getAttribute("aria-expanded") === "true" ? close(more) : open(more);
      const button = target?.closest<HTMLElement>(".ctb>.ctb-bar [data-table-copy]");
      const root = button?.closest(".ctb");
      if (button && root) {
        copy(root, button.getAttribute("data-table-copy") ?? "table");
        const owner = button.closest(".ctb-menu")?.previousElementSibling;
        if (owner instanceof HTMLElement) owner.focus();
        return;
      }
      const header = target?.closest(".ctb-sort")?.closest("th");
      if (header) sort(header);
    },
    { signal: listeners.signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.matches(".ctb-copy-more") && event.key === "ArrowDown") {
        event.preventDefault();
        return open(target);
      }
      const menu = target?.closest<HTMLElement>(".ctb-menu");
      const more = menu?.previousElementSibling;
      if (!target || !menu || !(more instanceof HTMLElement)) return;
      const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const at = items.indexOf(target);
      const { key } = event;
      const step =
        key === "ArrowDown"
          ? at + 1
          : key === "ArrowUp"
            ? at - 1
            : key === "Home"
              ? 0
              : key === "End"
                ? items.length - 1
                : undefined;
      if (step !== undefined) {
        event.preventDefault();
        items[(step + items.length) % items.length]?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        close(more, true);
      } else if (event.key === "Tab") close(more);
    },
    { signal: listeners.signal },
  );

  const handle = {
    users: 1,
    stop: () => {
      if (--handle.users > 0) return;
      listeners.abort();
      document.documentElement.removeAttribute("data-table-ready");
      delete window.__comarkTable;
    },
  };
  window.__comarkTable = handle;
  return handle.stop;
}

export { css } from "./styles.ts";
