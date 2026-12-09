import { css } from "./styles.ts";

declare global {
  interface Window {
    __comarkFiles?: { users: number; stop: () => void };
  }
}

/**
 * Starts every `.cfs` file browser on the page and returns a function that stops it. Every caller shares one set of
 * listeners, which stop with the last caller. The HTML renderer inlines it, so every other dependency must stay inside
 * its body.
 */
export function start(css: string): () => void {
  const running = window.__comarkFiles;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  // The page may already carry the styles: the HTML renderer inlines them, and apps can import style.css.
  const style = document.querySelector("style[data-comark-files],link[data-comark-files]")
    ? null
    : document.createElement("style");
  if (style) {
    style.setAttribute("data-comark-files", "");
    style.textContent = css;
    document.head.append(style);
  }
  document.documentElement.setAttribute("data-files-ready", "");

  // Only the block's own parts.
  const panelsOf = (root: Element) => [
    ...root.querySelectorAll<HTMLElement>(":scope>.cfs-body>.cfs-main>.cfs-panel"),
  ];
  const linksOf = (root: Element) => [
    ...root.querySelectorAll<HTMLAnchorElement>(":scope>.cfs-body>.cfs-tree a[data-file]"),
  ];

  function select(root: Element, id: string) {
    for (const panel of panelsOf(root)) panel.toggleAttribute("data-inactive", panel.id !== id);
    for (const link of linksOf(root)) {
      if (link.hash === `#${id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    root.querySelector(":scope>.cfs-body>.cfs-main")?.scrollTo({ top: 0 });
  }

  function view(root: Element, name: string) {
    root.setAttribute("data-view", name);
    for (const button of root.querySelectorAll(".cfs-view"))
      button.setAttribute("aria-pressed", String(button.getAttribute("data-view") === name));
  }

  const setup = (node: ParentNode) => {
    const roots = [...node.querySelectorAll(".cfs")];
    if (node instanceof Element && node.matches(".cfs")) roots.unshift(node);
    for (const root of roots) {
      const open = panelsOf(root).find((panel) => !panel.hasAttribute("data-inactive"));
      // A link to a file in the address opens it.
      const linked = panelsOf(root).find((panel) => `#${panel.id}` === location.hash);
      const id = (linked ?? open)?.id;
      if (id) select(root, id);
      view(root, root.getAttribute("data-view") ?? "preview");
    }
  };
  setup(document);
  // The HTML renderer inlines the script after the first block, so the page's later ones arrive after it.
  const added = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) if (node instanceof Element) setup(node);
  });
  added.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element) || event.defaultPrevented) return;
      const link = event.target.closest<HTMLAnchorElement>(".cfs-tree a[data-file]");
      const button = event.target.closest<HTMLElement>(".cfs-view");
      const root = (link ?? button)?.closest(".cfs");
      if (!root) return;
      if (link) {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        select(root, link.hash.slice(1));
      } else if (button) view(root, button.getAttribute("data-view") ?? "preview");
    },
    { signal },
  );

  const state = {
    users: 1,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      added.disconnect();
      style?.remove();
      document.documentElement.removeAttribute("data-files-ready");
      window.__comarkFiles = undefined;
    },
  };
  window.__comarkFiles = state;
  return state.stop;
}

export { css };
