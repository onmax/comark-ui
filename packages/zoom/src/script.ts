/** What `comark-zoom:open` and `comark-zoom:change` carry, so a host can add its own UI to the zoomed view. */
export interface ZoomDetail {
  /** A modal `<dialog>` in the top layer, so the page behind it is inert. Add UI inside it, not elsewhere on the page. */
  dialog: HTMLDialogElement;
  header: HTMLElement;
  /** A layer over the zoomed content, sized to it. Draw pins or outlines here. */
  layer: HTMLElement;
  footer: HTMLElement;
  /** The zoomed copy of the item. Copies of its `data-zoom-context` ancestors sit around it. */
  content: HTMLElement;
  /** The column beside the zoomed content that holds a copy of the item's `data-zoom-aside`, or null when it has none. */
  aside: HTMLElement | null;
  /** The item on the page that is shown. */
  item: HTMLElement;
  index: number;
  items: HTMLElement[];
  /** The copy in the zoomed view of an element of the item or its aside, or null when it isn't one of them. */
  copyOf: (node: Element) => Element | null;
  /** The original element on the page for a copy in the zoomed view, or null when it isn't one of them. */
  originalOf: (node: Element) => Element | null;
  /**
   * How much the zoomed copy, and `layer` with it, is scaled. It changes when the window resizes or a larger image
   * loads, so read it when drawing rather than keeping it. Divide a size by it to draw at the same size on screen.
   */
  readonly scale: number;
}

declare global {
  interface Window {
    __comarkZoom?: { users: number; stop: () => void };
  }
  interface ComarkZoomEventMap {
    "comark-zoom:open": CustomEvent<ZoomDetail>;
    "comark-zoom:change": CustomEvent<ZoomDetail>;
    "comark-zoom:close": CustomEvent<{ item: HTMLElement }>;
  }
  // The events bubble, so `document` and `window` hear them too.
  interface GlobalEventHandlersEventMap extends ComarkZoomEventMap {}
}

/**
 * The zoom script behind `start()`, which passes it the bundled styles. It is self-contained: the HTML renderer inlines
 * its source as a script, so it must not use anything from outside its body.
 */
export function script(css: string): () => void {
  const running = window.__comarkZoom;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  const signal = listeners.signal;

  // The page may already carry the styles: the HTML renderer inlines them, and an app that imports style.css has them
  // as a `link` or a `style` with a final rule that declares the font `~zoom~`.
  const style =
    document.querySelector("style[data-comark-zoom],link[data-comark-zoom]") ||
    [...(document.fonts ?? [])].some((face) => face.family.includes("~zoom~"))
      ? null
      : document.createElement("style");
  if (style) {
    style.setAttribute("data-comark-zoom", "");
    style.textContent = css;
    document.head.append(style);
  }

  const SELECTOR = "[data-zoom]";
  const INTERACTIVE = "a,button,input,textarea,select,summary,label,video,audio";
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const optedOut = (item: HTMLElement) => Boolean(item.closest('[data-motion="none"]'));
  const easing = "cubic-bezier(.22,1,.36,1)";

  type Mapping = {
    copies: WeakMap<Element, Element>;
    originals: WeakMap<Element, Element>;
  };

  type Box = { left: number; top: number; width: number; height: number };
  type Travel = { done: Promise<boolean>; stop: () => void };
  // comark-motion's runtime, looked up at each change since its script may come later in the page. Without it the view
  // opens and closes at once.
  // SAFETY: comark-motion's runtime sets it, and this package doesn't depend on comark-motion.
  const layer = () =>
    (
      window as {
        __comarkMotion?: {
          travel: (element: HTMLElement, options: { from?: Box; to?: Box }) => Travel;
        };
      }
    ).__comarkMotion;

  type View = {
    dialog: HTMLDialogElement;
    header: HTMLElement;
    title: HTMLElement;
    link: HTMLAnchorElement;
    count: HTMLElement;
    place: HTMLElement;
    stage: HTMLElement;
    aside: HTMLElement;
    footer: HTMLElement;
    frame: HTMLElement;
    content: HTMLElement | null;
    mapping: Mapping;
    items: HTMLElement[];
    index: number;
    scale: number;
    returnFocus: Element | null;
    pushed: boolean;
    closing: boolean;
    pressed: EventTarget | null;
    moving: Travel | null;
  };
  let view: View | null = null;
  let restoration: ScrollRestoration | null = null;
  let restoring: (() => void) | null = null;

  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    attrs: Record<string, string> = {},
  ) => {
    const node = document.createElement(tag);
    node.className = className;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };

  // A zoomable item inside another one zooms with it.
  function outermost(node: HTMLElement) {
    let item = node;
    for (
      let up = item.parentElement?.closest<HTMLElement>(SELECTOR);
      up;
      up = up.parentElement?.closest<HTMLElement>(SELECTOR)
    )
      item = up;
    return item;
  }

  // An item inside another one zooms with it, so only the outer one is a tab stop. Renderers can't know: a slide and
  // the screenshot inside it come from different plugins. A tabindex="0" goes even when the author set it, since Enter
  // there opens the outer item and the stop would be a dead one. Any other tabindex is the author's and stays.
  function settle(root: Element) {
    const nodes = [...root.querySelectorAll(`${SELECTOR}[tabindex="0"]`)];
    if (root.matches(`${SELECTOR}[tabindex="0"]`)) nodes.push(root);
    for (const node of nodes)
      if (node.parentElement?.closest(SELECTOR)) node.removeAttribute("tabindex");
  }

  // Hidden items, such as those in a closed tab, have no size to zoom from.
  function zoomable(node: HTMLElement) {
    const { width, height } = node.getBoundingClientRect();
    return outermost(node) === node && !node.closest(".cz-dialog") && (width > 0 || height > 0);
  }

  // A named group spans the page. A gallery (a carousel, a comparison) groups the zoomable items inside it.
  function groupOf(item: HTMLElement): HTMLElement[] {
    const group = item.getAttribute("data-zoom-group");
    const gallery = item.closest("[data-zoom-gallery]");
    const nodes = group
      ? document.querySelectorAll<HTMLElement>(`[data-zoom-group="${CSS.escape(group)}"]`)
      : gallery?.querySelectorAll<HTMLElement>(SELECTOR);
    if (!nodes) return [item];
    return [...nodes].filter((node) => node === item || zoomable(node));
  }

  // A figure is a group, or an item on its own, so the page's figures are the zoomable items in document order with
  // each group counted at its first item.
  function figures() {
    const seen = new Set<string | Element>();
    return [...document.querySelectorAll<HTMLElement>(SELECTOR)].filter((node) => {
      if (!zoomable(node)) return false;
      const group = node.getAttribute("data-zoom-group");
      const gallery = node.closest("[data-zoom-gallery]");
      const own = group || gallery;
      const first = !own || !seen.has(own);
      // An item with a group of its own, or in a gallery inside another, still counts as the outer gallery's first.
      if (group) seen.add(group);
      for (let up = gallery; up; up = up.parentElement?.closest("[data-zoom-gallery]") ?? null)
        seen.add(up);
      return first;
    });
  }

  function titleOf(item: HTMLElement) {
    return (
      item.getAttribute("data-zoom-title") ||
      item.getAttribute("alt") ||
      item.querySelector("img")?.getAttribute("alt") ||
      // A slide's label is its position, which the counter already shows.
      (item.getAttribute("aria-roledescription") === "slide"
        ? ""
        : item.getAttribute("aria-label")) ||
      ""
    );
  }

  // `data-zoom-href` is the page an item shows, which the zoomed view links to. Only a web address becomes a link.
  function linkOf(item: HTMLElement) {
    const href = item.getAttribute("data-zoom-href");
    if (!href) return null;
    try {
      const url = new URL(href, document.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url : null;
    } catch {
      return null;
    }
  }

  // A copy that can't open another zoom, steal focus, or repeat an id from the page. An SVG finds its clip paths and
  // gradients by id, so its ids are renamed rather than dropped: the original's sit in an item hidden while zoomed,
  // and a hidden clip path clips everything away.
  let copies = 0;
  function strip(node: HTMLElement) {
    const parts = [node, ...node.querySelectorAll("*")];
    const svg = parts.filter((part) => part instanceof SVGElement);
    const withIds = svg.filter((part) => part.id);
    if (withIds.length) {
      let suffix: string;
      do {
        suffix = `-cz${++copies}`;
      } while (withIds.some((part) => document.getElementById(part.id + suffix)));
      const renamed = new Map<string, string>();
      for (const part of withIds) {
        renamed.set(part.id, part.id + suffix);
        part.id += suffix;
      }
      for (const part of svg)
        for (const attribute of part.attributes) {
          const { name, value } = attribute;
          if (name === "id") continue;
          if (name === "href" || name === "xlink:href") {
            const id = value.startsWith("#") && renamed.get(value.slice(1));
            if (id) attribute.value = `#${id}`;
          } else {
            const updated = value.replace(
              /url\(\s*(?:(["'])#([^"')]+)\1|#([^"')\s]+))\s*\)/g,
              (match, quote: string = "", quotedId: string, bareId: string) => {
                const id = renamed.get(quotedId ?? bareId);
                return id ? `url(${quote}#${id}${quote})` : match;
              },
            );
            if (updated !== value) attribute.value = updated;
          }
        }
    }
    for (const part of parts) {
      for (const name of [
        ...(part instanceof SVGElement ? [] : ["id"]),
        "data-zoom",
        "data-zoom-group",
        "data-zoom-context",
        "data-zoom-thumb",
        "data-zoom-width",
        "data-zoom-href",
        "tabindex",
        "aria-haspopup",
      ])
        part.removeAttribute(name);
    }
    node.style.visibility = "";
    node.style.margin = "0";
    node.style.removeProperty("--cz-ratio");
    return node;
  }

  // The text styles that set a copy's size. Without the page's it would take the dialog's, reflow to another height,
  // and jump when the original takes its place at the end of the closing animation. Color stays the dialog's, which
  // matches its backdrop.
  const INHERITED = [
    "font-family",
    "font-size",
    "font-style",
    "font-weight",
    "letter-spacing",
    "text-align",
  ];

  // The browser reports line-height in pixels, whether the page set a ratio, which text of another size inside the
  // item scales by, or a length, which it keeps. Text at twice the size tells them apart.
  function lineHeight(parent: HTMLElement, page: CSSStyleDeclaration) {
    const size = parseFloat(page.fontSize);
    if (page.lineHeight === "normal" || !size) return page.lineHeight;
    // Important inline styles win over any rule of the host's, so the probe can't be restyled or take up room.
    const probe = el("span", "");
    probe.style.cssText = `all:initial!important;position:absolute!important;visibility:hidden!important;font-size:${size * 2}px!important;line-height:inherit!important`;
    parent.append(probe);
    const scaled = getComputedStyle(probe).lineHeight !== page.lineHeight;
    probe.remove();
    return scaled ? String(parseFloat(page.lineHeight) / size) : page.lineHeight;
  }

  // `data-zoom-context` names the ancestors whose classes and styles the item needs, such as the figure that carries a
  // screenshot's layout and the wrapper that carries its colors. Every ancestor that matches is copied, outermost first.
  function contexts(item: HTMLElement) {
    const selector = item.getAttribute("data-zoom-context");
    const found: HTMLElement[] = [];
    if (selector)
      for (let up = item.parentElement; up; up = up.parentElement)
        if (up.matches(selector)) found.unshift(up);
    return found;
  }

  // The copy goes inside empty copies of the item's contexts. `node` is the item, or its aside, which needs them too.
  // `lines` keeps each parent's line height for a caller that copies many items.
  function copy(
    item: HTMLElement,
    into: HTMLElement,
    node: HTMLElement = item,
    mapping?: Mapping,
    lines = new Map<HTMLElement, string>(),
  ) {
    // SAFETY: a deep clone of an HTMLElement is an HTMLElement of the same kind.
    const clone = strip(node.cloneNode(true) as HTMLElement);
    if (mapping) {
      mapping.copies.set(node, clone);
      mapping.originals.set(clone, node);
      const elements = clone.querySelectorAll("*");
      node.querySelectorAll("*").forEach((original, index) => {
        const element = elements[index]!;
        mapping.copies.set(original, element);
        mapping.originals.set(element, original);
      });
    }
    const around = contexts(item);
    const parent = (around[0] ?? item).parentElement;
    if (parent) {
      const page = getComputedStyle(parent);
      for (const name of INHERITED) into.style.setProperty(name, page.getPropertyValue(name));
      const line = lines.get(parent) ?? lineHeight(parent, page);
      lines.set(parent, line);
      into.style.lineHeight = line;
    }
    let inner = into;
    for (const context of around) {
      // SAFETY: a shallow clone of an HTMLElement is an HTMLElement of the same kind.
      const shell = strip(context.cloneNode(false) as HTMLElement);
      shell.style.color = "inherit";
      inner.append(shell);
      inner = shell;
    }
    inner.append(clone);
    return clone;
  }

  // `data-zoom-aside` names an element the zoomed view shows beside the item at its own size, such as a screenshot's
  // notes. It's the first match that neither holds the item nor sits in it, in its innermost context or else its parent.
  function asideOf(item: HTMLElement) {
    const selector = item.getAttribute("data-zoom-aside");
    const scope = contexts(item).at(-1) ?? item.parentElement;
    if (!selector || !scope) return null;
    return (
      [...scope.querySelectorAll<HTMLElement>(selector)].find(
        (node) => !item.contains(node) && !node.contains(item),
      ) ?? null
    );
  }

  function measure(item: HTMLElement) {
    const rect = item.getBoundingClientRect();
    return { width: rect.width || 1, height: rect.height || 1, rect };
  }

  function detail(current: View): ZoomDetail {
    const { copies, originals } = current.mapping;
    return {
      dialog: current.dialog,
      header: current.header,
      footer: current.footer,
      layer: current.frame.querySelector<HTMLElement>(".cz-layer")!,
      content: current.content!,
      aside: current.aside.firstElementChild ? current.aside : null,
      item: current.items[current.index]!,
      index: current.index,
      items: current.items,
      copyOf: (node) => {
        const clone = copies.get(node);
        return clone && current.dialog.contains(clone) ? clone : null;
      },
      originalOf: (node) => (current.dialog.contains(node) ? (originals.get(node) ?? null) : null),
      get scale() {
        return current.scale;
      },
    };
  }

  // Parts of a copy can sit outside its box, such as a screenshot's notes in the margin beside it, so the view fits
  // and centers all of them. A part counts only as far as an ancestor that clips it lets it show. The box is in the
  // copy's own pixels, measured against the frame at whatever scale it is drawn.
  function drawn(frame: HTMLElement) {
    const box = frame.getBoundingClientRect();
    const ratio = box.width / (frame.offsetWidth || 1) || 1;
    let [left, top, right, bottom] = [0, 0, frame.offsetWidth, frame.offsetHeight];
    const visit = (node: Element) => {
      const summary =
        node instanceof HTMLDetailsElement && !node.open
          ? node.querySelector(":scope > summary")
          : undefined;
      const children = summary === undefined ? node.children : summary ? [summary] : [];
      for (const part of children) {
        if (part.classList.contains("cz-layer")) continue;
        const style = getComputedStyle(part);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = part.getBoundingClientRect();
        if (rect.width && rect.height) {
          left = Math.min(left, (rect.left - box.left) / ratio);
          top = Math.min(top, (rect.top - box.top) / ratio);
          right = Math.max(right, (rect.right - box.left) / ratio);
          bottom = Math.max(bottom, (rect.bottom - box.top) / ratio);
        }
        const clips =
          part instanceof SVGElement ||
          style.overflowX !== "visible" ||
          style.overflowY !== "visible" ||
          style.clipPath !== "none";
        if (!clips) visit(part);
      }
    };
    visit(frame);
    return { left, top, right, bottom };
  }

  // The zoomed copy keeps the item's width on the page and scales to fill the stage, so text stays sharp. Its height is
  // its own, which grows when an image in it loads after the page's. An image stops at its natural size, past which it
  // would blur. A copy that would have to shrink well below its size on the page to fit the stage's height fills the
  // stage's width instead and scrolls, since a zoom that makes it much smaller reads as zooming out. One only a little
  // taller than the stage shrinks a little and shows whole: doubling it to the stage's width would crop most of it.
  function place(current: View) {
    // Save the reading position relative to the displayed width, so a responsive page width can change too.
    const scroll = current.stage.scrollTop;
    const position =
      (scroll - (parseFloat(current.frame.style.marginBlockStart) || 0)) /
      (parseFloat(current.frame.style.width) * current.scale || 1);
    const item = current.items[current.index]!;
    const box = current.stage.getBoundingClientRect();
    // `data-zoom-width` is the width an item drawn small on the page opens at, such as a thumbnail of a figure whose
    // marks and text would grow many times over with it. It never opens wider than the stage.
    const wide = Number(item.getAttribute("data-zoom-width"));
    const width = wide > 0 ? Math.min(wide, box.width * 0.92) : measure(item).width;
    current.frame.style.width = `${width}px`;
    current.frame.style.marginBlock = "";
    const height = current.frame.offsetHeight || 1;
    // A group's arrows sit over the sides of the stage, so the item fits between them.
    const next = current.dialog.querySelector(".cz-next");
    const arrows = next ? 2 * (box.right - next.getBoundingClientRect().left + 8) : 0;
    // An image grows no larger than its file. While a data-zoom-src file loads, the page's image may stretch, since
    // the larger file will take its place.
    const image = current.content;
    const large = image?.getAttribute("data-zoom-src");
    // The copy of a loaded image has no size until the browser decodes it again, so the page's image answers for it.
    const picture = item instanceof HTMLImageElement && image instanceof HTMLImageElement;
    const file =
      picture && (!large || image.getAttribute("src") === large)
        ? image.naturalWidth || (large ? 0 : item.naturalWidth)
        : 0;
    const thumbnail = picture && item.hasAttribute("data-zoom-thumb");
    // An image the page stretched past its file keeps that size. A thumbnail is the size of its box, not of its file,
    // so it never grows past the file.
    const natural = file ? (thumbnail ? file / width : Math.max(1, file / width)) : 4;
    const ink = drawn(current.frame);
    const across = Math.min(box.width * 0.92, box.width - arrows) / (ink.right - ink.left);
    const down = (box.height * 0.92) / (ink.bottom - ink.top);
    // A thumbnail fits and scrolls as its file would at full size, so a long screenshot opens as wide as it would
    // from the page's column, rather than whole and too small to read.
    const unit = thumbnail && file ? natural : 1;
    const tall = down / unit < Math.min(1, across / unit) * 0.85;
    // Anything but an image stops at four times its size on the page. An image stops only at its file's size, so a
    // thumbnail opens as large as a full-width image would.
    const most = file ? natural : Math.min(natural, 4);
    const scale = Math.max(0.1, Math.min(across, tall ? Infinity : down, most));
    current.scale = scale;
    // An image can grow many times over, such as a thumbnail or a gallery's cell, and its corners would grow with it.
    if (picture) image.style.setProperty("--_cz-image-scale", String(scale));
    current.stage.toggleAttribute("data-scroll", tall);
    // The stage centers the item's box; the shift centers what is drawn.
    const x = (width / 2 - (ink.left + ink.right) / 2) * scale;
    const y = (height / 2 - (ink.top + ink.bottom) / 2) * scale;
    // The copy grows down from its top, and its margins give the stage's scroll the height it takes once scaled.
    const gap = box.height * 0.04;
    const above = gap - ink.top * scale;
    if (tall) {
      current.frame.style.marginBlock = `${above}px ${ink.bottom * scale - height + gap}px`;
    }
    current.frame.style.transform = `translate(${x}px,${tall ? 0 : y}px) scale(${scale})`;
    current.stage.scrollTop = tall && scroll > 0 ? position * width * scale + above : 0;
  }

  // Whether an image of a copy is still shown, so a load that finishes after a close or a move changes nothing.
  const showing = (current: View, image: HTMLImageElement) =>
    view === current && !current.closing && current.frame.contains(image);

  // The page's image stays in the copy until the larger file has loaded, so the zoom never grows an empty box.
  function enlarge(current: View, image: HTMLImageElement) {
    const large = image.getAttribute("data-zoom-src");
    if (!large) return;
    const preload = new Image();
    preload.addEventListener("load", () => {
      if (!showing(current, image)) return;
      // A srcset, or a picture's sources, would win over src.
      for (const source of image.closest("picture")?.querySelectorAll("source") ?? [])
        source.remove();
      image.removeAttribute("srcset");
      image.removeAttribute("sizes");
      image.src = large;
    });
    preload.src = large;
  }

  // The box the frame takes, at scale 1, when its copy lies over the item. It aims at the copy's center rather than the
  // frame's, since margins inside the copy can sit in the frame but outside the item on the page. Where the copy sits
  // in the frame is read as a fraction of the frame, which a travel under way scales and moves alike, so the box is the
  // same whenever it is read.
  function over(current: View, item: HTMLElement): Box {
    const frame = current.frame.getBoundingClientRect();
    const copy = current.frame.firstElementChild!.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    const style = getComputedStyle(current.frame);
    const width = parseFloat(style.width) || 1;
    const height = parseFloat(style.height) || 1;
    const x = (copy.left + copy.width / 2 - frame.left) / (frame.width || 1);
    const y = (copy.top + copy.height / 2 - frame.top) / (frame.height || 1);
    // An item with `data-zoom-width` is smaller on the page than its copy, which shrinks to lie over it.
    const fit = item.hasAttribute("data-zoom-width") ? target.width / width : 1;
    return {
      left: target.left + target.width / 2 - x * width * fit,
      top: target.top + target.height / 2 - y * height * fit,
      width: width * fit,
      height: height * fit,
    };
  }

  function render(current: View) {
    const item = current.items[current.index]!;
    if (optedOut(item)) current.dialog.setAttribute("data-motion", "none");
    else current.dialog.removeAttribute("data-motion");
    current.frame.replaceChildren();
    current.stage.scrollTop = 0;
    current.mapping = { copies: new WeakMap(), originals: new WeakMap() };
    current.content = copy(item, current.frame, item, current.mapping);
    current.frame.append(el("div", "cz-layer"));
    // Set before place() measures the stage, which the aside's column narrows.
    const aside = asideOf(item);
    current.aside.replaceChildren();
    current.dialog.toggleAttribute("data-aside", Boolean(aside));
    if (aside) copy(item, current.aside, aside, current.mapping);
    for (const image of current.frame.querySelectorAll("img")) {
      image.loading = "eager";
      image.addEventListener("load", () => showing(current, image) && place(current));
      enlarge(current, image);
    }
    current.title.textContent = titleOf(item);
    const caption = item.hasAttribute("data-zoom-caption");
    current.title.toggleAttribute("data-zoom-caption", caption);
    if (caption) current.title.tabIndex = 0;
    else current.title.removeAttribute("tabindex");
    current.title.scrollTop = 0;
    const href = linkOf(item);
    current.link.hidden = !href;
    if (href) {
      current.link.href = href.href;
      current.link.firstElementChild!.textContent =
        href.origin === location.origin ? href.pathname : href.host;
    } else current.link.removeAttribute("href");
    current.count.textContent =
      current.items.length > 1 ? `${current.index + 1} / ${current.items.length}` : "";
    const all = figures();
    const at = all.indexOf(current.items[0]!);
    current.place.textContent =
      all.length > 1 && at >= 0 ? `Figure ${at + 1} of ${all.length}` : "";
    current.dialog.setAttribute("aria-label", titleOf(item) || "Zoomed view");
    for (const [index, thumb] of [...current.footer.querySelectorAll(".cz-thumb")].entries())
      thumb.setAttribute("aria-current", String(index === current.index));
    place(current);
  }

  // Runs once the dialog is on the page, so each thumbnail has its size to fit a copy into.
  function thumbs(current: View) {
    current.footer.querySelector(".cz-strip")?.remove();
    if (current.items.length < 2) return;
    const strip = el("div", "cz-strip", { role: "group", "aria-label": "Items" });
    current.footer.append(strip);
    const buttons = current.items.map((item, index) => {
      const thumb = el("button", "cz-thumb", {
        type: "button",
        "aria-label": titleOf(item) || `Item ${index + 1}`,
      });
      thumb.addEventListener("click", () => go(index));
      return thumb;
    });
    strip.append(...buttons);
    // Every size is read before any copy goes in, so the browser lays the page out once rather than once per item.
    const sizes = current.items.map((item, index) => {
      const { width, height } = measure(item);
      const thumb = buttons[index]!;
      return { width, scale: Math.min(thumb.clientWidth / width, thumb.clientHeight / height) };
    });
    const lines = new Map<HTMLElement, string>();
    const copied = current.items.map((item, index) => {
      const { width, scale } = sizes[index]!;
      const inner = el("div", "");
      inner.style.width = `${width}px`;
      inner.style.transform = `scale(${scale})`;
      copy(item, inner, item, undefined, lines);
      return inner;
    });
    for (const [index, inner] of copied.entries()) buttons[index]!.append(inner);
  }

  function arrows(current: View) {
    for (const button of current.dialog.querySelectorAll(".cz-nav")) button.remove();
    if (current.items.length < 2) return;
    for (const [name, step, label] of [
      ["cz-prev", -1, "Previous"],
      ["cz-next", 1, "Next"],
    ] as const) {
      const button = el("button", `cz-nav ${name}`, { type: "button", "aria-label": label });
      // Lucide's chevrons, as in comark-carousel.
      button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${step < 0 ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"}"/></svg>`;
      button.addEventListener("click", () => go(current.index + step));
      // Beside the stage, over its cell, so they stay put while a tall item scrolls.
      current.aside.before(button);
    }
  }

  // Up and Down read the page: a tall item scrolls first, then the view moves to the previous or next figure, at its
  // first item, so a page of comparisons reads before and after in order. The page scrolls underneath, so closing
  // flies back to the figure shown. The ends don't wrap, so the last figure reads as the end of the page.
  function walk(step: 1 | -1) {
    const current = view;
    if (!current || current.closing || current.stage.hasAttribute("data-flying")) return;
    const { stage } = current;
    const room =
      step > 0 ? stage.scrollHeight - stage.clientHeight - stage.scrollTop : stage.scrollTop;
    if (stage.hasAttribute("data-scroll") && room > 1) {
      stage.scrollBy({
        top: step * stage.clientHeight * 0.25,
        behavior: motion.matches || optedOut(current.items[current.index]!) ? "instant" : "smooth",
      });
      return;
    }
    const all = figures();
    const at = all.indexOf(current.items[0]!);
    if (at < 0) return;
    const next = all[at + step];
    if (!next) return;
    for (const item of current.items) item.style.visibility = "";
    current.items = groupOf(next);
    current.index = 0;
    const item = current.items[0]!;
    item.style.visibility = "hidden";
    item.scrollIntoView({ block: "center", behavior: "instant" });
    current.returnFocus = item;
    arrows(current);
    thumbs(current);
    render(current);
    const motions = optedOut(item) ? undefined : layer();
    current.moving?.stop();
    if (motions) {
      const { left, top, width, height } = current.frame.getBoundingClientRect();
      current.moving = motions.travel(current.frame, {
        from: { left, top: top + step * 24, width, height },
      });
      if (!motion.matches)
        current.frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing });
    }
    item.dispatchEvent(
      new CustomEvent("comark-zoom:change", { bubbles: true, detail: detail(current) }),
    );
  }

  function go(index: number) {
    if (!view || view.closing) return;
    view.items[view.index]!.style.visibility = "";
    view.index = (index + view.items.length) % view.items.length;
    view.items[view.index]!.style.visibility = "hidden";
    render(view);
    view.items[view.index]!.dispatchEvent(
      new CustomEvent("comark-zoom:change", { bubbles: true, detail: detail(view) }),
    );
  }

  // Locking scroll hides the page's scrollbar, which would widen the page and shift it sideways. Keep its space
  // reserved while the zoom is open, and touch nothing when the page has no classic scrollbar.
  const root = document.documentElement;
  let unlocked: { overflow: string; gutter: string; padding: string } | null = null;

  function lock() {
    // A smooth scroll still under way would carry on once the zoom closes and move the item away from the copy that
    // is flying back to it. Stop it where it is.
    scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
    const scrollbar = innerWidth - root.clientWidth;
    unlocked = {
      overflow: root.style.overflow,
      gutter: root.style.scrollbarGutter,
      padding: root.style.paddingRight,
    };
    // Reserve the space with padding before hiding overflow. Applying `scrollbar-gutter` at this point can itself
    // trigger a layout shift in Chromium, while padding preserves the existing content width deterministically.
    if (scrollbar > 0)
      root.style.paddingRight = `${parseFloat(getComputedStyle(root).paddingRight) + scrollbar}px`;
    root.style.overflow = "hidden";
  }

  function unlock() {
    if (!unlocked) return;
    root.style.overflow = unlocked.overflow;
    root.style.scrollbarGutter = unlocked.gutter;
    root.style.paddingRight = unlocked.padding;
    unlocked = null;
  }

  function restore(later = false) {
    const saved = restoration;
    restoration = null;
    if (!saved) return;
    const put = () => {
      history.scrollRestoration = saved;
      restoring = null;
    };
    if (!later) return put();
    // The browser restores scroll after popstate, so put the setting back once it has skipped that. A zoom that opens
    // first puts it back itself, so it doesn't save "manual" as the page's setting.
    restoring = put;
    setTimeout(() => restoring === put && put());
  }

  function open(item: HTMLElement) {
    if (view) return;
    const items = groupOf(item);
    // A modal dialog keeps focus in itself, makes the page inert, and closes on Escape.
    const dialog = el("dialog", "cz-dialog", { tabindex: "-1" });
    const header = el("div", "cz-header");
    const title = el("span", "cz-title");
    const link = el("a", "cz-link", { target: "_blank", rel: "noopener noreferrer" });
    // Lucide's external-link.
    link.innerHTML = `<span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`;
    const count = el("span", "cz-count");
    const place = el("span", "cz-place");
    const close = el("button", "cz-close", { type: "button", "aria-label": "Close" });
    close.textContent = "✕";
    header.append(title, count, link, place, close);
    const stage = el("div", "cz-stage");
    const frame = el("div", "cz-item");
    stage.append(frame);
    const aside = el("div", "cz-aside");
    const footer = el("div", "cz-footer");
    const backdrop = el("div", "cz-backdrop");
    dialog.append(backdrop, header, stage, aside, footer);
    const current: View = {
      dialog,
      header,
      title,
      link,
      count,
      place,
      stage,
      aside,
      footer,
      frame,
      content: null,
      mapping: { copies: new WeakMap(), originals: new WeakMap() },
      items,
      index: Math.max(0, items.indexOf(item)),
      scale: 1,
      returnFocus: document.activeElement,
      pushed: false,
      closing: false,
      pressed: null,
      moving: null,
    };
    arrows(current);
    view = current;
    document.body.append(dialog);
    dialog.showModal();
    thumbs(current);
    lock();
    render(current);
    close.addEventListener("click", () => void shut());
    // A click around the content closes it. A drag that starts on the content and ends outside does not.
    dialog.addEventListener("pointerdown", (event) => (current.pressed = event.target));
    dialog.addEventListener("click", (event) => {
      const around = event.target === stage || event.target === backdrop;
      if (around && current.pressed === event.target) void shut();
    });
    // Escape asks to close, and the close animates. A browser that won't let the request be refused, as Chrome does
    // after a second Escape with no click or key between, has already closed the dialog by then; it still animates,
    // since its styles keep it shown until shut() removes it.
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (view === current) void shut();
    });
    // The close event comes a task later, when another zoom may already be open.
    dialog.addEventListener("close", () => view === current && void shut());
    // showModal() focuses the close button, and Chromium ignores `autofocus` on the dialog itself. Arrow keys and
    // Escape work from the dialog, and a ring on the close button would read as a choice the reader didn't make.
    dialog.focus({ preventScroll: true });

    // Back closes the zoom, like a photo viewer. A frame with an opaque origin can't push history; Escape still works.
    // Going back would also restore the scroll position saved when the zoom opened, and the page may have moved since,
    // when the click landed during a smooth scroll; the page stays where it is instead.
    // The setting belongs to each history entry, so it goes on the page's entry before the zoom's is pushed.
    try {
      restoring?.();
      restoration = history.scrollRestoration;
      history.scrollRestoration = "manual";
      history.pushState({ ...history.state, comarkZoom: true }, "");
      current.pushed = true;
    } catch {
      if (restoration) history.scrollRestoration = restoration;
      restoration = null;
    }

    const shown = items[current.index]!;
    const motions = optedOut(shown) ? undefined : layer();
    if (motions) {
      fly(current);
      const opening = motions.travel(frame, { from: over(current, shown) });
      current.moving = opening;
      void opening.done.then(() => {
        if (current.closing) return;
        stage.removeAttribute("data-flying");
        frame.style.left = "";
        frame.style.top = "";
      });
      if (!motion.matches)
        for (const part of [backdrop, header, aside, footer])
          part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    }
    shown.style.visibility = "hidden";
    shown.dispatchEvent(
      new CustomEvent("comark-zoom:open", { bubbles: true, detail: detail(current) }),
    );
  }

  // The stage clips a zoomed copy to its own cell, which ends at the header, the footer, and an aside's column. On its
  // way between the page and the stage the copy crosses them, so the stage lets it out and draws it above them. A stage
  // that stops clipping loses its scroll position and its scrollbar, so the copy is moved back to where it was.
  function fly(current: View) {
    // An interrupted opening already has the compensation that closing must preserve.
    if (current.stage.hasAttribute("data-flying")) return;
    const before = current.frame.getBoundingClientRect();
    current.stage.setAttribute("data-flying", "");
    const after = current.frame.getBoundingClientRect();
    // An offset, since the travel writes `translate`.
    current.frame.style.left = `${before.left - after.left}px`;
    current.frame.style.top = `${before.top - after.top}px`;
  }

  // Closing from the page goes back in history, so the zoom's entry goes away. stop() doesn't: with its listeners gone,
  // that late popstate could close a zoom opened after it. The entry stays, and a later Back does nothing.
  async function shut(from: "page" | "history" | "stop" = "page") {
    const current = view;
    if (!current || current.closing) return;
    current.closing = true;
    if (from === "page" && current.pushed && history.state?.comarkZoom) history.back();
    else if (from !== "history") restore();
    const item = current.items[current.index]!;
    const motions = optedOut(item) ? undefined : layer();
    if (motions) {
      // A close can come while the opening still travels. The travel back starts from where the frame is, with its
      // speed, and ends on the item.
      fly(current);
      const to = item.getBoundingClientRect();
      const fades = motion.matches
        ? []
        : [
            ...current.dialog.querySelectorAll<HTMLElement>(
              ".cz-backdrop,.cz-header,.cz-aside,.cz-footer,.cz-nav",
            ),
          ].map((part) =>
            part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }),
          );
      if (to.bottom > 0 && to.top < innerHeight)
        await motions.travel(current.frame, { to: over(current, item) }).done;
      else {
        current.moving?.stop();
        if (!motion.matches)
          fades.push(
            current.frame.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 200,
              easing,
              fill: "forwards",
            }),
          );
        await Promise.all(fades.map((animation) => animation.finished.catch(() => {})));
      }
    }
    for (const node of current.items) node.style.visibility = "";
    // Removed rather than closed: close() would focus the element focused before it opened, scrolling to it, while
    // Up and Down may have moved on to another figure.
    current.dialog.remove();
    unlock();
    view = null;
    if (current.returnFocus instanceof HTMLElement)
      current.returnFocus.focus({ preventScroll: true });
    item.dispatchEvent(new CustomEvent("comark-zoom:close", { bubbles: true, detail: { item } }));
  }

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const found = target?.closest<HTMLElement>(SELECTOR);
      const item = found && outermost(found);
      if (!item || item.closest(".cz-dialog") || event.defaultPrevented) return;
      // Links and controls inside a zoomable block keep working.
      const control = target?.closest(INTERACTIVE);
      if (control && control !== item && item.contains(control)) return;
      if (!getSelection()?.isCollapsed) return;
      event.preventDefault();
      open(item);
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (!view) {
        const item =
          event.target instanceof HTMLElement && event.target.matches(SELECTOR)
            ? outermost(event.target)
            : null;
        if (item && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          open(item);
        }
        return;
      }
      // A control in the copy, such as the divider of a comparison, keeps its own arrow keys.
      const own =
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest(
            "[role=slider],[role=separator],input,textarea,select,[contenteditable]",
          ));
      if (own && event.key.startsWith("Arrow")) return;
      if (
        event.target === view.title &&
        view.title.scrollHeight > view.title.clientHeight &&
        (event.key === "ArrowUp" || event.key === "ArrowDown")
      )
        return;
      if (event.key === "ArrowLeft" && view.items.length > 1) go(view.index - 1);
      else if (event.key === "ArrowRight" && view.items.length > 1) go(view.index + 1);
      else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        walk(event.key === "ArrowUp" ? -1 : 1);
      }
    },
    { signal },
  );

  addEventListener(
    "popstate",
    () => {
      restore(true);
      void shut("history");
    },
    { signal },
  );
  addEventListener("resize", () => view && place(view), { signal });

  // Items keep coming after the script starts: the rest of the page after the HTML renderer's inline script, and
  // whatever an app renders later.
  settle(document.documentElement);
  const added = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) if (node instanceof Element) settle(node);
  });
  added.observe(document.documentElement, { childList: true, subtree: true });

  const state = {
    users: 1,
    stop: () => {
      if (--state.users > 0) return;
      added.disconnect();
      listeners.abort();
      document.documentElement.removeAttribute("data-comark-zoom-ready");
      style?.remove();
      void shut("stop");
      window.__comarkZoom = undefined;
    },
  };
  window.__comarkZoom = state;
  document.documentElement.setAttribute("data-comark-zoom-ready", "");
  return state.stop;
}
