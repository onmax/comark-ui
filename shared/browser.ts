// Bundled by comark-files, for every block that shows a tree of files beside one file at a time.
//
// The shell is a DOM contract, not markup: each block writes its own elements and classes. Its grid carries
// `data-browser` and has two children, a `nav` holding the tree as nested `ul`s and an element holding the panels. A
// file's row in the tree is an `a[data-file]` linking to its panel's id, and each panel is a `[data-panel]` with the
// file's `data-path`, marked `data-inactive` unless it's the one shown. The block's root sets
// `container-type:inline-size`, since the tree moves beside the panels once the root is 42rem wide. A shell with
// `data-browser="page"` scrolls to the new panel when the tree has stuck above the start of the file.
import { scripted } from "./scripted.ts";

declare global {
  interface Window {
    __comarkBrowser?: { users: number; stop: () => void };
  }
}

/**
 * The shell's layout under the block's `root`, with the tree `tree` wide beside the panels: the grid, the tree's
 * lists, the chosen file's row, and, once {@link browse} runs, one panel at a time. The block's own rules draw the rest.
 */
export function browserCss(root: string, tree: string): string {
  const shell = `${root} [data-browser]`;
  const file = `${shell}>nav a[data-file]`;
  return [
    `${shell}{display:grid;grid-template-columns:minmax(0,1fr)}`,
    `@container (min-width:42rem){${shell}{grid-template-columns:minmax(0,${tree}) minmax(0,1fr)}}`,
    `${shell}>nav ul{margin:0;padding:0;list-style:none}`,
    `${shell}>nav ul ul{padding-left:.75rem}`,
    `${shell}>nav li{margin:0;padding:0}`,
    `${file}:hover{background:var(--_comark-accent)}`,
    `${file}:focus-visible{outline:2px solid var(--_comark-ring);outline-offset:-2px}`,
    `${file}[aria-current=page]{background:var(--_comark-accent);font-weight:600}`,
    scripted("data-browser-ready", root, [
      "& [data-browser]>*>[data-panel][data-inactive]{display:none}",
    ]),
  ].join("");
}

/**
 * Shows one panel at a time in every `[data-browser]` on the page, the one its tree's link chose, the address names, or
 * a host revealed with a `comark:reveal` event, and marks that link `aria-current`. Each change of the file shown
 * dispatches `comark:select` on the browser, with the panel's `path` and `id`. Returns a function that stops it. Every
 * caller shares one set of listeners, which stop with the last caller. The HTML renderers inline it, so every other
 * dependency must stay inside its body.
 */
export function browse(): () => void {
  const running = window.__comarkBrowser;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  document.documentElement.setAttribute("data-browser-ready", "");

  // Only the browser's own parts, so a browser inside a panel keeps its own.
  const panelsOf = (root: Element) => [
    ...root.querySelectorAll<HTMLElement>(":scope>*>[data-panel]"),
  ];
  const linksOf = (root: Element) => [
    ...root.querySelectorAll<HTMLAnchorElement>(":scope>nav a[data-file]"),
  ];

  // Shows the panel `id` and, when that changes the file shown, tells the host which one it is.
  function select(root: Element, id: string) {
    const panels = panelsOf(root);
    const shown = panels.find((panel) => !panel.hasAttribute("data-inactive"));
    for (const panel of panels) panel.toggleAttribute("data-inactive", panel.id !== id);
    for (const link of linksOf(root)) {
      if (link.hash === `#${id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    panels[0]?.parentElement?.scrollTo({ top: 0 });
    const panel = panels.find((candidate) => candidate.id === id);
    if (panel && panel !== shown)
      root.dispatchEvent(
        new CustomEvent("comark:select", {
          bubbles: true,
          detail: { path: panel.getAttribute("data-path"), id },
        }),
      );
    return panel;
  }

  function reveal(panel: Element, root: Element): boolean {
    if (!panel.hasAttribute("data-inactive") || panel.parentElement?.parentElement !== root)
      return false;
    select(root, panel.id);
    return true;
  }

  const addressed = () => {
    try {
      return document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch {
      return null;
    }
  };

  const setup = (node: ParentNode) => {
    const roots = [...node.querySelectorAll("[data-browser]")];
    if (node instanceof Element && node.matches("[data-browser]")) roots.unshift(node);
    for (const root of roots) {
      const panels = panelsOf(root);
      const open = panels.find((panel) => !panel.hasAttribute("data-inactive"));
      // A link in the address to a file, or to anything in one, opens it.
      const target = addressed();
      const linked = target && panels.find((panel) => panel.contains(target));
      const id = (linked ?? open)?.id;
      if (id) select(root, id);
    }
  };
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
      const link = event.target.closest<HTMLAnchorElement>("[data-browser]>nav a[data-file]");
      const root = link?.closest("[data-browser]");
      if (!link || !root) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      const scrolledTree =
        root.getAttribute("data-browser") === "page" &&
        link.getAttribute("aria-current") !== "page" &&
        (root.querySelector(":scope > nav")?.getBoundingClientRect().top ?? -Infinity) >
          root.getBoundingClientRect().top;
      const panel = select(root, link.hash.slice(1));
      if (panel && (panel instanceof HTMLDetailsElement || scrolledTree))
        panel.scrollIntoView({ block: "start" });
    },
    { signal: listeners.signal },
  );
  // A host opens the file that holds an element by dispatching a bubbling `comark:reveal` from it.
  document.addEventListener(
    "comark:reveal",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const root = event.target.closest("[data-browser]");
      const panel = event.target.closest("[data-panel]");
      if (!root || !panel || panel.parentElement?.parentElement !== root) return;
      if (panel instanceof HTMLDetailsElement) {
        for (
          let disclosure: HTMLDetailsElement | null = panel;
          disclosure;
          disclosure = disclosure.parentElement?.closest("details") ?? null
        ) {
          disclosure.open = true;
        }
      }
      reveal(panel, root);
    },
    { signal: listeners.signal },
  );
  window.addEventListener(
    "hashchange",
    () => {
      const target = addressed();
      if (!target) return;
      const panels: Element[] = [];
      for (
        let panel = target.closest("[data-panel]");
        panel;
        panel = panel.parentElement?.closest("[data-panel]") ?? null
      ) {
        panels.push(panel);
      }
      let opened = false;
      for (const panel of panels.reverse()) {
        const root = panel.closest("[data-browser]");
        if (root && reveal(panel, root)) opened = true;
      }
      if (opened) target.scrollIntoView();
    },
    { signal: listeners.signal },
  );

  const state = {
    users: 1,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      added.disconnect();
      document.documentElement.removeAttribute("data-browser-ready");
      window.__comarkBrowser = undefined;
    },
  };
  window.__comarkBrowser = state;
  setup(document);
  return state.stop;
}
