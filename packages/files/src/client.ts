import { browse } from "../../../shared/browser.ts";
import { css } from "./styles.ts";

declare global {
  interface Window {
    __comarkFiles?: { users: number; stop: () => void };
  }
}

/**
 * Starts every `.cfs` file browser on the page, the shared shell's one file at a time and the files' Preview and Source
 * switch, and returns a function that stops them.
 */
export function start(css: string): () => void {
  const shell = browse();
  const stop = views(css);
  return () => {
    stop();
    shell();
  };
}

/**
 * Starts the Preview and Source switch and measures sticky headers for fragment navigation. Every caller
 * shares one set of listeners, which stop with the last caller. The HTML renderer inlines it, so every other dependency
 * must stay inside its body.
 */
export function views(css: string): () => void {
  const running = window.__comarkFiles;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  // The page may already carry the styles: the HTML renderer inlines them, and an app that imports style.css has them
  // as a `link` or a `style` with a final rule that declares the font `~files~`.
  const style =
    document.querySelector("style[data-comark-files],link[data-comark-files]") ||
    [...(document.fonts ?? [])].some((face) => face.family.includes("~files~"))
      ? null
      : document.createElement("style");
  if (style) {
    style.setAttribute("data-comark-files", "");
    style.textContent = css;
    document.head.append(style);
  }
  document.documentElement.setAttribute("data-files-ready", "");

  function view(root: Element, name: string) {
    root.setAttribute("data-view", name);
    for (const button of root.querySelectorAll(".cfs-view"))
      button.setAttribute("aria-pressed", String(button.getAttribute("data-view") === name));
  }

  function measure(head: HTMLElement) {
    head.parentElement?.style.setProperty("--_cfs-head-height", `${head.offsetHeight}px`);
  }

  const headers = new ResizeObserver((entries) => {
    for (const { target } of entries) if (target instanceof HTMLElement) measure(target);
  });
  const headsIn = (node: ParentNode) => {
    const heads = [...node.querySelectorAll<HTMLElement>(".cfs-panel > .cfs-head")];
    if (node instanceof HTMLElement && node.matches(".cfs-head")) heads.unshift(node);
    return heads;
  };
  const setup = (node: ParentNode) => {
    const roots = [...node.querySelectorAll(".cfs")];
    if (node instanceof Element && node.matches(".cfs")) roots.unshift(node);
    for (const root of roots) view(root, root.getAttribute("data-view") ?? "preview");
    for (const head of headsIn(node)) {
      measure(head);
      headers.observe(head, { box: "border-box" });
    }
  };
  setup(document);
  // The HTML renderer inlines the script after the first block, so the page's later ones arrive after it.
  const added = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.removedNodes)
        if (node instanceof Element && !node.isConnected)
          for (const head of headsIn(node)) headers.unobserve(head);
    for (const record of records)
      for (const node of record.addedNodes) if (node instanceof Element) setup(node);
  });
  added.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener(
    "comark:select",
    (event) => {
      if (!(event.target instanceof Element) || !event.target.matches(".cfs-body")) return;
      const head = event.target.querySelector<HTMLElement>(
        ":scope > .cfs-main > .cfs-panel:not([data-inactive]) > .cfs-head",
      );
      if (head) measure(head);
    },
    { capture: true, signal },
  );

  document.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element) || event.defaultPrevented) return;
      const button = event.target.closest<HTMLElement>(".cfs-view");
      const root = button?.closest(".cfs");
      if (button && root) view(root, button.getAttribute("data-view") ?? "preview");
    },
    { signal },
  );

  const state = {
    users: 1,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      added.disconnect();
      headers.disconnect();
      style?.remove();
      document.documentElement.removeAttribute("data-files-ready");
      window.__comarkFiles = undefined;
    },
  };
  window.__comarkFiles = state;
  return state.stop;
}

export { css };
