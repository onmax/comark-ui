import { toNativeAttributes } from "comark/utils";
import { iconStyle } from "comark-icon/client";

/**
 * One of your actions as the parse plugin writes it on a code block: an empty `label` shows only the icon, and `title`
 * is the tooltip and the icon-only button's name.
 */
export type ActionButton = {
  id: string;
  label: string;
  title: string;
  icon?: { image: string; ratio: number; mask: boolean };
};

/** What the `comark-code-action` event carries: the action's `id`, the block's code, and its language. */
export type CodeActionDetail = { action: string; code: string; language: string };

declare global {
  interface Window {
    __comarkCode?: { users: number; stop: () => void };
  }
  // The event bubbles from the block, so a listener anywhere above it gets a typed `detail`.
  interface HTMLElementEventMap {
    "comark-code-action": CustomEvent<CodeActionDetail>;
  }
  interface DocumentEventMap {
    "comark-code-action": CustomEvent<CodeActionDetail>;
  }
  interface WindowEventMap {
    "comark-code-action": CustomEvent<CodeActionDetail>;
  }
}

// What the parse plugin writes on a block for the wrapper rather than the `pre`.
const own = new Set(["actions", "frame", "wrap", "lines", "numbers"]);

/** The block's attributes without the ones the parse plugin wrote for the wrapper. */
export const withoutOwn = <T extends Record<string, unknown>>(attributes: T): T =>
  // SAFETY: only keys are dropped, and the callers read the rest as the same record.
  Object.fromEntries(Object.entries(attributes).filter(([key]) => !own.has(key))) as T;

/**
 * Splits a block's attributes into the `.ck` wrapper's, the `pre`'s, and the header's markup, the same in every renderer:
 * the frame, Wrap's starting state, and line numbers go on the wrapper, where the styles and the script read them.
 */
export function parts(attributes: Record<string, unknown>): {
  wrapper: Record<string, string>;
  pre: Record<string, unknown>;
  bar: string;
} {
  return {
    wrapper: {
      class: "ck",
      "data-comark-frame": "",
      ...(attributes.frame === "terminal" && { "data-code-frame": "terminal" }),
      ...(attributes.lines === true && { "data-code-lines": "" }),
      ...(Number(attributes.numbers) > 0 && {
        "data-code-numbers": `${Number(attributes.numbers)}`,
      }),
      ...(attributes.wrap === true && { "data-code-wrap": "" }),
    },
    // Components get the attributes without their node, so an HTML `<pre language>`, which Comark leaves alone, is
    // treated as a fence too, and a fence's `language` and `filename` become `data-language` and `data-filename`.
    pre: toNativeAttributes("pre", ["pre", {}], withoutOwn(attributes)),
    bar: buttons(attributes.actions, attributes),
  };
}

/**
 * Starts the buttons of every `.ck` code block on the page and returns a function that stops them. Every caller shares
 * one set of listeners, which stop with the last caller. The function is self-contained: the HTML renderer inlines its
 * source as a script, so it must not use anything from outside its body.
 */
export function start(css: string): () => void {
  const running = window.__comarkCode;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  // The page may already carry the styles: the HTML renderer inlines them, and an app that imports style.css has them
  // as a `link` or a `style` with a final rule that declares the font `~code~`.
  const style =
    document.querySelector("style[data-comark-code],link[data-comark-code]") ||
    [...(document.fonts ?? [])].some((face) => face.family.includes("~code~"))
      ? null
      : document.createElement("style");
  if (style) {
    style.setAttribute("data-comark-code", "");
    style.textContent = css;
    document.head.append(style);
  }
  document.documentElement.setAttribute("data-code-ready", "");

  const wrapKey = "comark-code-wrap";
  let wrap: boolean | undefined;
  try {
    const saved = localStorage.getItem(wrapKey);
    if (saved !== null) wrap = saved === "true";
  } catch {
    // Storage can be unavailable in embedded documents.
  }
  const observed = new Set<Element>();
  const defaults = new WeakMap<Element, boolean>();
  const headers = new Set<HTMLElement>();
  // Reads every bar before the first write, so the browser lays the page out once and not once per bar.
  const fitFloatingBars = (bars: HTMLElement[]) => {
    const heights = bars.flatMap((bar) => {
      const root = bar.parentElement;
      return root && bar.offsetParent === root
        ? [{ root, height: `${root.clientTop + bar.offsetTop + bar.offsetHeight}px` }]
        : [];
    });
    for (const { root, height } of heights)
      if (root.style.getPropertyValue("--_ck-bar-height") !== height)
        root.style.setProperty("--_ck-bar-height", height);
  };
  // What changed since the last refresh, which leaves every other block alone.
  const dirty = new Set<HTMLElement>();
  const dirtyHeaders = new Set<HTMLElement>();
  const mark = (within: Element | Document) => {
    if (within instanceof HTMLElement && within.matches(".ck")) dirty.add(within);
    for (const root of within.querySelectorAll<HTMLElement>(".ck")) dirty.add(root);
  };
  let frame = 0;
  const refresh = () => {
    frame = 0;
    for (const root of dirty) {
      const header = root.closest<HTMLElement>("[data-code-header]");
      if (header) dirtyHeaders.add(header);
    }
    // The widest of a header's blocks sets its room for controls, so one changed block remeasures them all.
    for (const header of dirtyHeaders) mark(header);
    const blocks = [...dirty].flatMap((root) => {
      if (!root.isConnected) return [];
      const pre = root.querySelector<HTMLElement>(":scope>pre");
      const button = root.querySelector(":scope>.ck-bar>.ck-wrap");
      if (!defaults.has(root)) defaults.set(root, root.hasAttribute("data-code-wrap"));
      return pre && button ? [{ root, pre, button }] : [];
    });
    for (const pre of observed) {
      if (pre.isConnected) continue;
      resize.unobserve(pre);
      observed.delete(pre);
    }
    // Measure without wrapping so the reader can still turn it off after the overflow disappears.
    for (const { root, pre } of blocks) {
      root.removeAttribute("data-code-wrap");
      if (!observed.has(pre)) {
        resize.observe(pre);
        observed.add(pre);
      }
    }
    const overflowing = blocks.map(
      ({ pre }) => pre.clientWidth > 0 && pre.scrollWidth > pre.clientWidth,
    );
    blocks.forEach(({ root, button }, index) => {
      root.toggleAttribute("data-code-overflow", overflowing[index]);
      const enabled = wrap ?? defaults.get(root) ?? false;
      root.toggleAttribute("data-code-wrap", enabled);
      button.setAttribute("aria-pressed", String(enabled));
    });
    const floating: HTMLElement[] = [];
    const controls: { header: HTMLElement; bar: HTMLElement }[] = [];
    for (const { root } of blocks) {
      const header = root.closest<HTMLElement>("[data-code-header]");
      const bar = root.querySelector<HTMLElement>(":scope>.ck-bar");
      if (!bar || (!header && bar.querySelector(":scope>.ck-title"))) continue;
      if (!observed.has(bar)) {
        resize.observe(bar);
        observed.add(bar);
      }
      if (!header) {
        floating.push(bar);
        continue;
      }
      // Keep feedback outside a controls scroller so it can still appear below the header.
      const status = bar.querySelector(":scope>.ck-status");
      if (status) root.append(status);
      controls.push({ header, bar });
    }
    const widths = new Map<HTMLElement, number>();
    for (const { header, bar } of controls) {
      // Hidden steps measure zero; the active step determines the space its controls need.
      const width = Math.ceil(bar.getBoundingClientRect().width);
      widths.set(header, Math.max(widths.get(header) ?? 0, width));
    }
    fitFloatingBars(floating);
    for (const header of headers)
      if (
        !widths.has(header) &&
        (dirtyHeaders.has(header) || !header.matches("html [data-code-header]"))
      ) {
        header.style.removeProperty("--ck-controls");
        headers.delete(header);
      }
    for (const [header, width] of widths) {
      header.style.setProperty("--ck-controls", `${width}px`);
      headers.add(header);
    }
    // With the layer, Copy holds only the icon it shows from the start, so it presses like Wrap.
    if (motion())
      for (const { root } of blocks) {
        const copy = root.querySelector<HTMLElement>(":scope>.ck-bar>.ck-copy");
        if (copy) claim(copy);
      }
    dirty.clear();
    dirtyHeaders.clear();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(refresh);
  };
  const refreshAll = () => {
    mark(document);
    schedule();
  };
  const resize = new ResizeObserver((entries) => {
    for (const { target } of entries) if (target.parentElement) dirty.add(target.parentElement);
    schedule();
  });
  const mutations = new MutationObserver((records) => {
    for (const { type, target, addedNodes, removedNodes } of records) {
      const element = target instanceof Element ? target : target.parentElement;
      const root = element?.closest<HTMLElement>(".ck");
      if (root) {
        dirty.add(root);
        continue;
      }
      if (type === "attributes" && element) mark(element);
      for (const node of addedNodes) if (node instanceof Element) mark(node);
      for (const node of removedNodes) {
        if (!(node instanceof Element) || !(node.matches(".ck") || node.querySelector(".ck")))
          continue;
        // It has nothing left to measure, but the refresh stops observing it.
        mark(node);
        const header = element?.closest<HTMLElement>("[data-code-header]");
        if (header) dirtyHeaders.add(header);
      }
    }
    if (dirty.size) schedule();
  });
  mutations.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["data-inactive"],
  });
  document.fonts.addEventListener("loadingdone", refreshAll, { signal });
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key !== wrapKey && event.key !== null) return;
      wrap = event.newValue === null ? undefined : event.newValue === "true";
      refreshAll();
    },
    { signal },
  );
  refreshAll();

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
    const idle = button.querySelector(":scope>.ck-copy-idle");
    const check = button.querySelector(":scope>.ck-copy-done");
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
        ? event.target.closest<HTMLElement>(".ck>.ck-bar>.ck-copy")
        : null;
    if (button && motion()) claim(button);
  };
  window.addEventListener("pointerdown", pressed, { capture: true, signal });
  window.addEventListener("keydown", pressed, { capture: true, signal });

  const say = (root: Element, message: string, state: "done" | "failed") => {
    const button = root.querySelector<HTMLElement>(":scope>.ck-bar>.ck-copy");
    const status = root.querySelector(":scope>.ck-bar>.ck-status,:scope>.ck-status");
    if (!button || !status) return;
    button.setAttribute("data-state", state);
    status.textContent = message;
    const bar = button.parentElement;
    const floating = bar && !root.closest("[data-code-header]") && !bar.querySelector(".ck-title");
    if (floating) fitFloatingBars([bar]);
    if (state === "done") {
      swap(button, true);
      motion()?.ring(button);
    }
    setTimeout(
      () => {
        if (status.textContent !== message) return;
        button.removeAttribute("data-state");
        status.textContent = "";
        if (floating) fitFloatingBars([bar]);
        swap(button, false);
      },
      state === "done" ? 1500 : 6000,
    );
  };

  // The code as it reads after the change: without the lines marked deleted or the collapsed ranges' summaries.
  const textOf = (code: Element) => {
    // SAFETY: a deep clone of an element is an element of the same kind.
    const copy = code.cloneNode(true) as Element;
    for (const skipped of copy.querySelectorAll(".ck-del,.diff.remove,.ck-fold>summary"))
      skipped.remove();
    return copy.textContent ?? "";
  };

  // Without clipboard access, on a page served over plain http or in a frame that isn't allowed it, the code is
  // selected instead, so the reader's own copy keys take it.
  function copy(root: Element, code: Element) {
    const text = textOf(code);
    const failed = () => {
      // Select the filtered text in a temporary control so the keyboard fallback
      // has the same contents as the Clipboard API path.
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.setAttribute("aria-hidden", "true");
      field.style.position = "fixed";
      field.style.inset = "-9999px auto auto -9999px";
      field.style.opacity = "0";
      (root.closest("dialog:modal") ?? document.body).append(field);
      field.select();
      document.addEventListener("copy", () => field.remove(), { once: true, signal });
      say(root, "Couldn't copy, so the code is selected. Press Ctrl+C or ⌘C.", "failed");
    };
    // SAFETY: `clipboard` is missing outside secure contexts, whatever the DOM types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) failed();
    else clipboard.writeText(text).then(() => say(root, "Copied", "done"), failed);
  }

  document.addEventListener(
    "click",
    (event) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(".ck>.ck-bar>button")
          : null;
      const root = button?.parentElement?.parentElement;
      const pre = root?.querySelector(":scope>pre");
      if (!button || !root || !pre) return;
      const code = pre.querySelector("code") ?? pre;
      if (button.classList.contains("ck-copy")) copy(root, code);
      else if (button.classList.contains("ck-wrap")) {
        wrap = !root.hasAttribute("data-code-wrap");
        try {
          localStorage.setItem(wrapKey, String(wrap));
        } catch {
          // Wrapping still works when the browser refuses to save the preference.
        }
        refreshAll();
      } else {
        const detail: CodeActionDetail = {
          action: button.getAttribute("data-code-action") ?? "",
          code: textOf(code),
          language: pre.getAttribute("data-language") ?? "",
        };
        root.dispatchEvent(new CustomEvent("comark-code-action", { bubbles: true, detail }));
      }
    },
    { signal },
  );

  const state = {
    users: 1,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      for (const element of observed)
        if (element.matches(".ck-bar"))
          element.parentElement?.style.removeProperty("--_ck-bar-height");
      for (const header of headers) header.style.removeProperty("--ck-controls");
      style?.remove();
      document.documentElement.removeAttribute("data-code-ready");
      window.__comarkCode = undefined;
    },
  };
  window.__comarkCode = state;
  return state.stop;
}

/**
 * Calls `callback` with the block's code and language whenever a button of the action `id` is clicked, on any code
 * block of the page, and returns a function that stops it. The parse plugin's `actions` put the buttons there.
 */
export function onCodeAction(id: string, callback: (detail: CodeActionDetail) => void): () => void {
  const listener = (event: CustomEvent<CodeActionDetail>) => {
    if (event.detail.action === id) callback(event.detail);
  };
  document.addEventListener("comark-code-action", listener);
  return () => document.removeEventListener("comark-code-action", listener);
}

const escape = (value: string) =>
  value.replace(
    /[&<>"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char,
  );

const icon = (name: string, path: string) =>
  `<svg class="ck-${name}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;

function action({ id, label, title, icon: image }: ActionButton) {
  if (!image?.image) label ||= title;
  const style = image?.image
    ? Object.entries(iconStyle(image.image, image.ratio))
        .map(([property, value]) => `${property}:${value}`)
        .join(";")
    : "";
  const named = label
    ? title === label
      ? ""
      : ` title="${escape(title)}"`
    : ` aria-label="${escape(title)}" title="${escape(title)}"`;
  return (
    `<button type="button" class="ck-action" data-code-action="${escape(id)}"${named}>` +
    (image?.image
      ? `<span class="ci"${image.mask ? " data-mask" : ""} aria-hidden="true" style="${escape(style)}"></span>`
      : "") +
    `${escape(label)}</button>`
  );
}

/**
 * The inside of a block's buttons, the same in every renderer: the block's title, your actions, Wrap and Copy, then the
 * status line that says whether the copy worked. The title gives the block a header; without one the buttons float
 * over the code. The buttons stay hidden until the script starts, since nothing works without it.
 */
export function buttons(actions: unknown, attributes: Record<string, unknown> = {}): string {
  // SAFETY: Comark writes a fence's filename as a string.
  const title = `${(attributes.filename || "") as string}`;
  const wrap = attributes.wrap === true;
  // SAFETY: the parse plugin is the only writer of `actions`, always as `ActionButton`s.
  const own = (Array.isArray(actions) ? (actions as ActionButton[]) : []).map(action);
  return (
    (title ? `<span class="ck-title">${escape(title)}</span>` : "") +
    own.join("") +
    `<button type="button" class="ck-wrap" aria-label="Wrap lines" aria-pressed="${wrap}" title="Wrap lines">` +
    icon(
      "wrap-icon",
      '<path d="m16 16-3 3 3 3"/><path d="M3 12h14.5a1 1 0 0 1 0 7H13"/><path d="M3 19h6"/><path d="M3 5h18"/>',
    ) +
    `</button><button type="button" class="ck-copy" aria-label="Copy code" title="Copy">` +
    icon(
      "copy-idle",
      '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    ) +
    icon("copy-done", '<path d="M20 6 9 17l-5-5"/>') +
    `</button><span class="ck-status" role="status"></span>`
  );
}

export { css } from "./styles.ts";
