import { css } from "./styles.ts";

declare global {
  interface Window {
    __comarkCharts?: { users: number; stop: () => void };
  }
}

const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// Lucide's copy, check, chevron-down, image, and table (ISC); the Markdown mark is drawn on the same grid.
const copyIcon = icon(
  '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
);
const doneIcon = icon('<path d="M20 6 9 17l-5-5"/>');
const formats = [
  [
    "image",
    "Image",
    "PNG, for pull requests and chat",
    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  ],
  [
    "table",
    "Table",
    "The data, as cells in a spreadsheet",
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  ],
  [
    "markdown",
    "Markdown",
    "The data, as a table for GitHub",
    '<path d="M4 7v10M4 7l4 5 4-5v10M17 7v10M14 14l3 3 3-3"/>',
  ],
] as const;

/**
 * The bar of a chart: its Copy button, which takes the image, a menu of the other formats, and a status line for
 * screen readers. Every renderer inlines this string.
 */
export function bar(): string {
  const items = formats
    .slice(1)
    .map(
      ([format, name, hint, path]) =>
        `<button type="button" role="menuitem" tabindex="-1" data-chart-copy="${format}">${icon(path)}<span><b>${name}</b><small>${hint}</small></span></button>`,
    )
    .join("");
  const label = "Copy the chart as an image";
  return (
    `<span class="cch-status" role="status"></span><div class="cch-copy">` +
    `<button type="button" class="cch-copy-main" data-chart-copy="image" aria-label="${label}" title="${label}">${copyIcon}${doneIcon}</button>` +
    `<button type="button" class="cch-copy-more" aria-label="More ways to copy" title="More ways to copy" aria-haspopup="menu" aria-expanded="false">${icon('<path d="m6 9 6 6 6-6"/>')}</button>` +
    `<div class="cch-menu" role="menu" aria-label="Copy as" hidden>${items}</div></div>`
  );
}

/**
 * Starts the Copy button and menu of every `.cch` chart on the page, adding `css` unless the page has it, and returns a
 * function that stops them. Every caller shares one set of listeners, which stop with the last caller. The function is
 * self-contained: the HTML renderer inlines its source as a script, so it must not use anything from outside its body.
 */
export function start(css: string): () => void {
  const running = window.__comarkCharts;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  if (css && !document.querySelector("style[data-comark-charts]")) {
    const style = document.createElement("style");
    style.setAttribute("data-comark-charts", "");
    style.textContent = css;
    document.head.append(style);
  }
  document.documentElement.setAttribute("data-charts-ready", "");

  const cells = (table: HTMLTableElement) =>
    [...table.rows].map((row) => [...row.cells].map((cell) => (cell.textContent ?? "").trim()));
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

  // The page's rules swap Flint's inks for the theme's colors and fonts, and an SVG drawn as an image sees none of
  // them, so every element of the copy takes the paint it shows on the page. Drawn at twice its size or the screen's.
  const PAINT = ["fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity"];
  const TEXT = ["font-family", "font-size", "font-weight"];
  async function png(figure: Element): Promise<Blob> {
    const pad = 16;
    // The title and description, word by word where the page laid them out, so the copy wraps as the chart does.
    const words: { text: string; rect: DOMRect; font: string; color: string }[] = [];
    const range = document.createRange();
    const tops: number[] = [];
    for (const line of figure.querySelectorAll(":scope>figcaption,:scope>.cch-description")) {
      const style = getComputedStyle(line);
      if (!line.getClientRects().length) continue;
      tops.push(line.getBoundingClientRect().top);
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      for (const node of line.childNodes) {
        if (!(node instanceof Text)) continue;
        for (const match of node.data.matchAll(/\S+/g)) {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const rects = range.getClientRects();
          if (rects.length <= 1) {
            const rect = rects[0];
            if (rect?.width) words.push({ text: match[0], rect, font, color: style.color });
            continue;
          }
          // CJK text and long identifiers can wrap without spaces. Keep each line together for shaping.
          let start = match.index;
          let top = rects[0]!.top;
          const addLine = (end: number) => {
            range.setStart(node, start);
            range.setEnd(node, end);
            const rect = range.getBoundingClientRect();
            if (rect.width)
              words.push({ text: node.data.slice(start, end), rect, font, color: style.color });
          };
          for (const { index, segment } of new Intl.Segmenter().segment(match[0])) {
            const offset = match.index + index;
            range.setStart(node, offset);
            range.setEnd(node, offset + segment.length);
            const next = range.getBoundingClientRect();
            if (next.top === top) continue;
            addLine(offset);
            start = offset;
            top = next.top;
          }
          addLine(match.index + match[0].length);
        }
      }
    }
    // A chart with marks is a comark-annotate screenshot of its SVG, whose copy paints the marks and notes too, on its
    // own background with the same padding around it.
    const marked = figure.querySelector<HTMLElement>(".cch-marked .ca-screenshot");
    const svg = figure.querySelector<SVGSVGElement>(".cch-plot>svg");
    const shown = marked ?? svg;
    if (!shown) throw new Error("no chart");
    const box = shown.getBoundingClientRect();
    let image: HTMLImageElement | ImageBitmap;
    let scale = Math.max(2, devicePixelRatio);
    let background = getComputedStyle(figure).backgroundColor;
    if (marked) {
      const capture = window.__comarkAnnotate?.capture;
      if (!capture) throw new Error("no marks");
      if (!words.length) return capture(marked);
      image = await createImageBitmap(await capture(marked));
      scale = image.width / (box.width + 2 * pad);
      background =
        getComputedStyle(marked).getPropertyValue("--_comark-background").trim() || "#fff";
    } else {
      const copy = shown.cloneNode(true);
      if (!(copy instanceof SVGSVGElement)) throw new Error("no chart");
      const from = [shown, ...shown.querySelectorAll("*")];
      const to = [copy, ...copy.querySelectorAll("*")];
      from.forEach((node, index) => {
        const into = to[index];
        if (!(into instanceof SVGElement)) return;
        const style = getComputedStyle(node);
        const props =
          node.localName === "text" || node.localName === "tspan" ? [...PAINT, ...TEXT] : PAINT;
        for (const prop of props) into.style.setProperty(prop, style.getPropertyValue(prop));
      });
      copy.setAttribute("width", String(box.width));
      copy.setAttribute("height", String(box.height));
      image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
      await image.decode();
    }
    const left = Math.min(box.left, ...words.map((word) => word.rect.left));
    const top = Math.min(box.top, ...tops);
    const width = Math.max(box.right, ...words.map((word) => word.rect.right)) - left + 2 * pad;
    const height = box.bottom - top + 2 * pad;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.scale(scale, scale);
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    const [x, y] = [box.left - left, box.top - top];
    if (marked) context.drawImage(image, x, y, box.width + 2 * pad, box.height + 2 * pad);
    else context.drawImage(image, x + pad, y + pad, box.width, box.height);
    for (const { text, rect, font, color } of words) {
      context.font = font;
      context.fillStyle = color;
      const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
        context.measureText(text);
      context.fillText(
        text,
        rect.left - left + pad,
        rect.top - top + pad + (rect.height - ascent - descent) / 2 + ascent,
      );
    }
    return new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/png"),
    );
  }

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
        ? event.target.closest<HTMLElement>(".cch .cch-copy-main")
        : null;
    if (button && motion()) claim(button);
  };
  window.addEventListener("pointerdown", pressed, { capture: true, signal: listeners.signal });
  window.addEventListener("keydown", pressed, { capture: true, signal: listeners.signal });

  const clearing = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  function copy(figure: Element, format: string) {
    const status = figure.querySelector(".cch-status");
    const main = figure.querySelector<HTMLElement>(".cch-copy-main");
    const table = figure.querySelector<HTMLTableElement>(".cch-data table");
    if (!status) return;
    const say = (message: string, state: string) => {
      status.textContent = message;
      main?.setAttribute("data-state", state);
      if (main && state === "done") {
        swap(main, true);
        const control = main.parentElement;
        if (control) motion()?.ring(control);
      }
      // A newer message restarts the wait, so an earlier copy's timer can't clear it early.
      clearTimeout(clearing.get(status));
      clearing.set(
        status,
        setTimeout(() => {
          status.textContent = "";
          main?.removeAttribute("data-state");
          if (main) swap(main, false);
        }, 1500),
      );
    };
    // SAFETY: `clipboard` is missing outside secure contexts, whatever the DOM types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    const items = "ClipboardItem" in window;
    if (!clipboard || (format === "image" && !items) || (format !== "image" && !table))
      return say("Couldn't copy here", "failed");
    const rows = table ? cells(table) : [];
    // Safari only lets a click write what it hands over before awaiting, so the image goes up as a promise of one.
    // A table goes up as HTML too, which spreadsheets and editors paste as cells; the tab-separated text is for the
    // rest, and for browsers that can only write text.
    const written =
      format === "image"
        ? clipboard.write([new ClipboardItem({ "image/png": png(figure) })])
        : format === "table" && items
          ? clipboard.write([
              new ClipboardItem({
                "text/html": new Blob([html(rows)], { type: "text/html" }),
                "text/plain": new Blob([tsv(rows)], { type: "text/plain" }),
              }),
            ])
          : clipboard.writeText(format === "markdown" ? markdown(rows) : tsv(rows));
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
    for (const more of document.querySelectorAll<HTMLElement>(".cch-copy-more[aria-expanded=true]"))
      if (more !== except) close(more);
  };

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const more = target?.closest<HTMLElement>(".cch .cch-copy-more");
      closeAll(more ?? undefined);
      if (more) return more.getAttribute("aria-expanded") === "true" ? close(more) : open(more);
      const button = target?.closest<HTMLElement>(".cch [data-chart-copy]");
      const figure = button?.closest(".cch");
      if (!button || !figure) return;
      copy(figure, button.getAttribute("data-chart-copy") ?? "image");
      const owner = button.closest(".cch-menu")?.previousElementSibling;
      if (owner instanceof HTMLElement) owner.focus();
    },
    { signal: listeners.signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.matches(".cch-copy-more") && event.key === "ArrowDown") {
        event.preventDefault();
        return open(target);
      }
      const menu = target?.closest<HTMLElement>(".cch-menu");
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
      document.documentElement.removeAttribute("data-charts-ready");
      delete window.__comarkCharts;
    },
  };
  window.__comarkCharts = handle;
  return handle.stop;
}

export { css };
