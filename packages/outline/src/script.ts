declare global {
  interface Window {
    __comarkOutline?: { users: number; root: Element; stop: () => void; watch: () => void };
  }
}

/**
 * Places the page's side outline (`.cto-rail`) beside the element its document renders into, marks the heading being
 * read, and returns a function that stops it. Every caller shares one set of listeners, which stop with the last caller.
 * It is self-contained: the HTML renderer inlines its source as a script, so it must not use anything from outside its
 * body.
 *
 * The page talks to it through `--comark-inset-end` on `:root`, the width it covers at the right edge, such as a side
 * panel. When the outline needs a column of its own beside wide blocks, it sets `data-comark-rail` on `<html>`, and the
 * page shrinks `--comark-wide-end` by `--comark-rail-width`, so wide blocks move toward the room before the text.
 */
export function start(): () => void {
  const root = document.documentElement;
  const running = window.__comarkOutline;
  if (running?.root === root) {
    running.users++;
    running.watch();
    return running.stop;
  }
  // `document.open()` swaps the page's elements under the same window, so the old instance watches elements that left.
  if (running) {
    running.users = 1;
    running.stop();
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // The outline keeps 1.5rem from the edge, and 4rem from the text, closing to 2.5rem only when it needs the room. It
  // runs up to 15rem wide and shows from 11rem. Beside wide blocks it keeps a 200px column, the 264px of
  // --comark-rail-width with its gap.
  const EDGE = 24;
  const GAP = 64;
  const CLOSE = 40;
  const WIDTH = 240;
  const RESERVED = 200;
  const NARROWEST = 176;

  // The list keeps the marked link 24px inside its top and 48px inside its bottom, where it fades out, and brings one
  // outside that to a third of the way down.
  const FOLLOW_TOP = 24;
  const FOLLOW_BOTTOM = 48;

  const rail = () => document.querySelector<HTMLElement>(".cto-rail");
  // Only the list scrolls, under the title.
  const list = (nav: HTMLElement) => nav.querySelector<HTMLElement>(":scope > ul");
  // The title folds the list away, and the reader's choice holds on every page of the site. Where storage is off, as in
  // a sandboxed frame, it holds until the page reloads.
  const FOLDED = "comark-outline:folded";
  let folded = false;
  try {
    folded = localStorage.getItem(FOLDED) === "1";
  } catch {
    // Storage is off.
  }
  function fold(nav: HTMLElement) {
    nav.toggleAttribute("data-folded", folded);
    nav.querySelector(":scope > .cto-title")?.setAttribute("aria-expanded", String(!folded));
  }
  const reserve = (on: boolean) => root.toggleAttribute("data-comark-rail", on);
  const length = (value: string) => {
    const number = parseFloat(value) || 0;
    return value.trim().endsWith("rem")
      ? number * parseFloat(getComputedStyle(root).fontSize)
      : number;
  };
  const target = (link: HTMLAnchorElement, scope: Element) => {
    const id = link.getAttribute("href")?.slice(1);
    if (!id) return null;
    try {
      return scope.querySelector<HTMLElement>(`#${CSS.escape(decodeURIComponent(id))}`);
    } catch {
      return null;
    }
  };

  const width = (block: Element) => block.getBoundingClientRect().width;
  // The text's column: the parent without its padding.
  const text = (parent: Element) => {
    const style = getComputedStyle(parent);
    const box = parent.getBoundingClientRect();
    const end = box.right - (parseFloat(style.paddingRight) || 0);
    return { end, width: end - box.left - (parseFloat(style.paddingLeft) || 0) };
  };
  // The parts right inside a block that run past the text, unless the block clips or scrolls them.
  const past = (block: Element, end: number) =>
    getComputedStyle(block).overflowX === "visible"
      ? [...block.children].filter((part) => part.getBoundingClientRect().right > end + 1)
      : [];

  function place(nav: HTMLElement) {
    const parent = nav.parentElement;
    if (!parent) return;
    const inset = length(getComputedStyle(root).getPropertyValue("--comark-inset-end"));
    const room = root.clientWidth - inset - EDGE;
    const beside = (blocks: Element[], widest: number) => {
      const edge = Math.max(
        text(parent).end,
        ...blocks.map((block) => block.getBoundingClientRect().right),
      );
      const space = room - edge;
      const gap = Math.min(GAP, Math.max(CLOSE, space - widest));
      const fits = Math.min(space - gap, widest);
      return fits >= NARROWEST ? { left: edge + gap, width: fits } : null;
    };

    // Measured without the outline's column, so a block that only fits the column while it's kept still counts.
    reserve(false);
    const { end, width: column } = text(parent);
    // A wide block counts, and so does a part right inside a block that runs past the text, such as a carousel's
    // slides running into the room beside it (comark-carousel's --cc-bleed). The outline itself doesn't.
    const wide = [...parent.children].flatMap((child) => {
      if (child === nav) return [];
      if (child.hasAttribute("data-wide")) return width(child) > column + 1 ? [child] : [];
      return past(child, end);
    });
    let spot = beside(wide, WIDTH);
    if (!spot && wide.length) {
      // A block with its own width, such as a diagram, matters more than the outline: keeping the column may narrow a
      // compare, which fills whatever room it gets, but never a diagram.
      const own = wide.filter((block) =>
        getComputedStyle(block).getPropertyValue("--comark-wide-width").trim(),
      );
      const before = own.map(width);
      reserve(true);
      spot = own.every((block, index) => width(block) >= before[index]! - 1)
        ? beside(wide, RESERVED)
        : null;
      if (!spot) reserve(false);
    }
    // Where no column fits, the outline still sits beside the text, and steps aside only while a wide block passes
    // through its band, so one wide table near the end doesn't take it away from the whole document.
    covering = [];
    if (!spot && wide.length) {
      spot = beside([], WIDTH);
      if (spot) covering = wide;
    }
    // Placement can change the visible height or wrap links, even if the current heading stays the same.
    marked = null;
    nav.toggleAttribute("data-fits", !!spot);
    if (spot) {
      nav.style.left = `${spot.left}px`;
      nav.style.width = `${spot.width}px`;
    }
    placed = new Map(
      [...parent.children].map((child) => [
        child,
        child.hasAttribute("data-wide") ? width(child) : 0,
      ]),
    );
  }

  // Whether blocks that arrived since the last placement can move the outline. Placing it lays out the whole page and
  // measures every block, too slow for each paragraph of a streamed document.
  function crowded(nav: HTMLElement, parent: Element) {
    if (!placed.has(nav)) return true;
    const { end } = text(parent);
    const spills = (block: Element | null) =>
      !!block && block !== nav && !block.hasAttribute("data-wide") && past(block, end).length > 0;
    let crowds = false;
    for (const child of parent.children) {
      if (child.hasAttribute("data-wide")) crowds ||= placed.get(child) !== width(child);
      else if (!placed.has(child)) {
        placed.set(child, 0);
        // The block before a new one may have grown since it arrived.
        crowds ||= spills(child) || spills(child.previousElementSibling);
      }
    }
    // More blocks on record than on the page: one left.
    return crowds || placed.size !== parent.childElementCount;
  }

  const top = (section: { heading: HTMLElement }) => section.heading.getBoundingClientRect().top;

  function mark(nav: HTMLElement) {
    const parent = nav.parentElement;
    if (!parent) return;
    const relisted = stale;
    if (stale) {
      stale = false;
      const listed = links.length;
      links = [...nav.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
      // More links can push the marked one out of view.
      if (links.length !== listed) marked = null;
      sections = links.flatMap((link) => {
        const heading = target(link, parent);
        return heading ? [{ link, heading }] : [];
      });
      const tops = sections.map(top);
      ordered = tops.every((value, index) => !index || value >= tops[index - 1]!);
    }
    // A heading counts as read once it passes a little below the outline's top.
    const line = (parseFloat(getComputedStyle(nav).top) || 0) + 40;
    // At the bottom of what scrolls, the last section is the one being read, however short it is.
    const box = scroller?.contains(parent) ? scroller : root;
    const end = box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
    let read = end ? sections.length - 1 : -1;
    if (!end && ordered) {
      // Halves the headings left to measure, since a long page has hundreds.
      for (let after = sections.length; read + 1 < after;) {
        const middle = (read + after) >> 1;
        if (top(sections[middle]!) <= line) read = middle;
        else after = middle;
      }
    } else if (!end) read = sections.findLastIndex((section) => top(section) <= line);
    const link = sections[read]?.link ?? links[0];
    if (relisted || link !== active) {
      for (const other of relisted ? links : [active])
        if (other !== link) other?.removeAttribute("aria-current");
      link?.setAttribute("aria-current", "location");
      active = link;
    }
    if (link && link !== marked && !folded && nav.hasAttribute("data-fits")) {
      marked = link;
      follow(nav, link);
    }
  }

  // Scrolls the list so the marked link stays in view, unless the reader is pointing at the list, which they may be
  // scrolling themselves. Measured on screen, so it works inside a shadow root too.
  function follow(nav: HTMLElement, link: HTMLElement) {
    const scroll = list(nav);
    if (!scroll || scroll.matches(":hover")) return;
    // Stop an earlier follow before testing visibility at its current position.
    scroll.scrollTo({ top: scroll.scrollTop, behavior: "instant" });
    const box = scroll.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top >= box.top + FOLLOW_TOP && item.bottom <= box.bottom - FOLLOW_BOTTOM) return;
    scroll.scrollTo({
      top: scroll.scrollTop + item.top - box.top - box.height / 3,
      behavior: motion.matches ? "auto" : "smooth",
    });
  }

  // Hides the outline while a wide block it can't sit beside overlaps it on screen.
  function clear(nav: HTMLElement) {
    const band = nav.getBoundingClientRect();
    nav.toggleAttribute(
      "data-covered",
      covering.some((block) => {
        const box = block.getBoundingClientRect();
        return (
          box.top < band.bottom &&
          box.bottom > band.top &&
          box.left < band.right &&
          box.right > band.left
        );
      }),
    );
  }

  // Fades the list out at the bottom while more links sit below what shows.
  function fade(nav: HTMLElement) {
    const scroll = list(nav);
    scroll?.toggleAttribute(
      "data-more",
      scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 1,
    );
  }

  // The element whose scroll moved the text last, when the page scrolls it in a container of its own.
  let scroller: Element | null = null;
  // The wide blocks the outline sits over, when it has no column beside them.
  let covering: Element[] = [];
  // The blocks the last placement measured, with the width of each wide one.
  let placed = new Map<Element, number>();
  // The outline's links, and those with a heading on the page, read again once either may have changed.
  let links: HTMLAnchorElement[] = [];
  let sections: { link: HTMLAnchorElement; heading: HTMLElement }[] = [];
  // Whether the headings go down the page in the outline's order. One in a closed `<details>` measures 0.
  let ordered = false;
  let stale = true;
  // The link marked as the one being read.
  let active: HTMLElement | undefined;
  // The link the list last followed.
  let marked: HTMLElement | null = null;
  let frame = 0;
  let placing = false;
  const update = (again: boolean) => {
    placing ||= again;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (placing) watch();
      else {
        const nav = rail();
        if (nav) {
          const relisted = stale;
          clear(nav);
          mark(nav);
          if (relisted) fade(nav);
        }
      }
      placing = false;
    });
  };

  // Wrapping a line moves headings vertically. Dropping and restoring the reserved column
  // would lay out the entire page twice while the reader types.
  let column = 0;
  let viewport = 0;
  const resized = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const width = entry.contentRect.width;
    const nav = rail();
    stale = true;
    update(
      width !== column ||
        root.clientWidth !== viewport ||
        (entry.target.childElementCount !== placed.size && !!nav && crowded(nav, entry.target)),
    );
    column = width;
    viewport = root.clientWidth;
  });
  // A heading or a link can change without resizing the document, such as an id the page rewrites or a
  // `<details>` that opens in a scrolling column.
  const edited = new MutationObserver(() => (stale = true));
  let observed: Element | null = null;
  function watch() {
    const nav = rail();
    const parent = nav?.parentElement ?? null;
    if (parent !== observed) {
      if (observed) resized.unobserve(observed);
      edited.disconnect();
      if (parent) {
        resized.observe(parent);
        edited.observe(parent, {
          childList: true,
          subtree: true,
          attributeFilter: ["id", "href", "open", "hidden"],
        });
      }
      observed = parent;
    }
    if (!nav) return;
    fold(nav);
    stale = true;
    place(nav);
    // Read before the marks change, so the page is laid out once.
    clear(nav);
    mark(nav);
    fade(nav);
  }

  addEventListener("resize", () => update(true), { signal });
  // Captured on the document, so a page that scrolls its text in a container of its own marks the heading too.
  document.addEventListener(
    "scroll",
    (event) => {
      const nav = rail();
      if (nav && event.target === list(nav)) {
        fade(nav);
        return;
      }
      // Only a scroll that moves the document counts, not a code block's or another widget's.
      const parent = nav?.parentElement;
      if (event.target === document) scroller = null;
      else if (event.target instanceof Element && parent && event.target.contains(parent))
        scroller = event.target;
      else return;
      update(false);
    },
    {
      capture: true,
      passive: true,
      signal,
    },
  );
  // The page sets --comark-inset-end with a style or a class on the root, and may slide its column when it does.
  const inset = new MutationObserver(() => update(true));
  inset.observe(root, { attributes: true, attributeFilter: ["style", "class"] });
  document.addEventListener(
    "transitionend",
    (event) => {
      const parent = rail()?.parentElement;
      if (parent && event.target instanceof Element && event.target.contains(parent)) update(true);
    },
    { signal },
  );
  document.addEventListener(
    "click",
    (event) => {
      const title =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(".cto-rail > .cto-title")
          : null;
      const folding = title?.parentElement;
      if (folding) {
        folded = !folded;
        try {
          if (folded) localStorage.setItem(FOLDED, "1");
          else localStorage.removeItem(FOLDED);
        } catch {
          // Storage is off.
        }
        fold(folding);
        marked = null;
        mark(folding);
        fade(folding);
        clear(folding);
        return;
      }
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>(".cto-rail a[href^='#']")
          : null;
      const scope = link?.closest(".cto-rail")?.parentElement;
      const heading = link && scope ? target(link, scope) : null;
      if (!link || !heading || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      heading.scrollIntoView({ behavior: motion.matches ? "auto" : "smooth", block: "start" });
      try {
        history.pushState(history.state, "", link.hash);
      } catch {
        // A sandboxed frame may refuse to change its history; the scroll is what matters.
      }
    },
    { signal },
  );

  const state = {
    users: 1,
    root,
    watch,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      resized.disconnect();
      inset.disconnect();
      edited.disconnect();
      cancelAnimationFrame(frame);
      reserve(false);
      rail()?.removeAttribute("data-fits");
      rail()?.removeAttribute("data-covered");
      delete window.__comarkOutline;
    },
  };
  window.__comarkOutline = state;
  watch();
  return state.stop;
}
