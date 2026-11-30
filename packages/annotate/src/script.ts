declare global {
  interface Window {
    __comarkAnnotate?: {
      users: number;
      stop: () => void;
      /** A fresh PNG of the figure, with its current paint, marks and notes. */
      capture: (figure: HTMLElement) => Promise<Blob>;
    };
  }
}

/**
 * Starts every `.ca-swipe` slider on the page: a drag anywhere on the pair moves the divider, the handle takes arrow
 * keys, and a click that doesn't drag still zooms. The handle is a focusable `role="separator"`, a window splitter, so
 * the motion layer, where the page runs it, bends its line past either edge and springs it back. Also lets a reader copy a screenshot with its
 * marks, by its Copy button, Control or Command+C, or the browser's menu on the image. Returns a function that stops it. The
 * function is self-contained: the HTML renderer inlines its source as a script, so it must not use anything from
 * outside its body.
 */
export function start(): () => void {
  const running = window.__comarkAnnotate;
  if (running) {
    running.users++;
    return running.stop;
  }
  const listeners = new AbortController();
  const signal = listeners.signal;
  const root = document.documentElement;
  root.setAttribute("data-annotate-ready", "");
  const comparisons = "[data-ca-fit-notes]:not(.cz-dialog *)";
  const fitTargets = "[data-ca-fit-notes],.ca-stage,.ca-callout,.ca-callout>div";
  const fitNotes = (compare: HTMLElement) => {
    const { style } = compare;
    const stacked = !compare.hasAttribute("data-ca-notes-fit");
    const minHeight = style.getPropertyValue("min-height");
    const priority = style.getPropertyPriority("min-height");
    const hadStyle = compare.hasAttribute("style");
    if (stacked) style.setProperty("min-height", getComputedStyle(compare).height, "important");

    compare.setAttribute("data-ca-notes-fit", "");
    const fits = [...compare.querySelectorAll<HTMLElement>(".ca-callout")].every((note) => {
      if (getComputedStyle(note).position !== "absolute") return true;
      const stage = note.closest(".ca-stage")!.getBoundingClientRect();
      const box = note.getBoundingClientRect();
      return (
        box.left >= stage.left - 1 &&
        box.right <= stage.right + 1 &&
        box.top >= stage.top - 1 &&
        box.bottom <= stage.bottom + 1 &&
        note.scrollWidth <= note.clientWidth
      );
    });
    compare.toggleAttribute("data-ca-notes-fit", fits);
    if (stacked) {
      style.setProperty("min-height", minHeight, priority);
      if (!hadStyle && !style.length) compare.removeAttribute("style");
    }
  };
  const pendingFits = new Set<Element>();
  let fitFrame = 0;
  const scheduleFit = (compare: Element) => {
    pendingFits.add(compare);
    if (fitFrame) return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      for (const pending of pendingFits) {
        if (pending instanceof HTMLElement && pending.isConnected && pending.matches(comparisons))
          fitNotes(pending);
      }
      pendingFits.clear();
    });
  };
  const sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const compare = target.closest(comparisons);
      if (compare) scheduleFit(compare);
    }
  });
  const visitFitTargets = (node: Node, visit: (target: Element) => void) => {
    if (!(node instanceof Element)) return;
    if (node.matches(fitTargets)) visit(node);
    node.querySelectorAll(fitTargets).forEach(visit);
  };
  const watchFitTarget = (target: Element) => {
    if (target.closest(comparisons)) sizes.observe(target, { box: "border-box" });
  };
  visitFitTargets(root, watchFitTarget);
  const changes = new MutationObserver((records) => {
    for (const { addedNodes, removedNodes, target } of records) {
      for (const node of removedNodes) visitFitTargets(node, (element) => sizes.unobserve(element));
      for (const node of addedNodes) visitFitTargets(node, watchFitTarget);
      const compare = target instanceof Element && target.closest(comparisons);
      if (compare) scheduleFit(compare);
    }
  });
  changes.observe(root, { childList: true, subtree: true });
  document.fonts.addEventListener(
    "loadingdone",
    () => document.querySelectorAll(comparisons).forEach(scheduleFit),
    { signal },
  );
  // A press that moves less than this is a click, which zooms.
  const SLOP = 4;

  type Drag = { swipe: HTMLElement; id: number; x: number; moved: boolean };
  let drag: Drag | null = null;
  // Whether the last press on each slider dragged. A browser may send that press's click late, even after the next
  // press starts, so it's dropped when the click comes rather than on a timer.
  const dragged = new WeakMap<HTMLElement, boolean>();
  const splits = new WeakMap<HTMLElement, number>();

  const swipeOf = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>(".ca-swipe") : null;
  const splitOf = (swipe: HTMLElement) =>
    splits.get(swipe) ??
    Number(swipe.querySelector(".ca-handle")?.getAttribute("aria-valuenow") ?? 50);
  const at = (swipe: HTMLElement, x: number) => {
    const box = swipe.getBoundingClientRect();
    return ((x - box.left) / (box.width || 1)) * 100;
  };

  function set(swipe: HTMLElement, value: number) {
    const split = Math.min(100, Math.max(0, value));
    splits.set(swipe, split);
    swipe.style.setProperty("--ca-split", `${split}%`);
    const handle = swipe.querySelector<HTMLElement>(".ca-handle");
    if (!handle) return split;
    const shown = Math.round(split);
    handle.setAttribute("aria-valuenow", String(shown));
    const labels = [...swipe.querySelectorAll(".ca-side .ca-label")].map(
      (label) => label.textContent,
    );
    if (labels.length === 2)
      handle.setAttribute("aria-valuetext", `${labels[0]} ${shown}%, ${labels[1]} ${100 - shown}%`);
    return split;
  }

  document.addEventListener(
    "pointerdown",
    (event) => {
      const swipe = swipeOf(event.target);
      if (!swipe || !event.isPrimary || event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest("a")) return;
      drag = { swipe, id: event.pointerId, x: event.clientX, moved: false };
    },
    { signal },
  );

  document.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.abs(event.clientX - drag.x) < SLOP) return;
        drag.moved = true;
        drag.swipe.setPointerCapture(drag.id);
        drag.swipe.setAttribute("data-dragging", "");
      }
      set(drag.swipe, at(drag.swipe, event.clientX));
    },
    { signal },
  );

  const release = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { swipe, moved } = drag;
    drag = null;
    dragged.set(swipe, moved && event.type === "pointerup");
    if (moved) swipe.removeAttribute("data-dragging");
  };
  document.addEventListener("pointerup", release, { signal });
  document.addEventListener("pointercancel", release, { signal });

  // Zoom skips a click that's already handled: the one ending a drag, and any on the handle, which is there to drag.
  addEventListener(
    "click",
    (event) => {
      const swipe = swipeOf(event.target);
      if (!swipe) return;
      const handle = event.target instanceof Element && event.target.closest(".ca-handle");
      if (!handle && !dragged.get(swipe)) return;
      dragged.delete(swipe);
      event.preventDefault();
    },
    { capture: true, signal },
  );

  // Firefox drags the image out of the page otherwise.
  document.addEventListener(
    "dragstart",
    (event) => {
      if (swipeOf(event.target)) event.preventDefault();
    },
    { signal },
  );

  const KEYS = new Map<string, (split: number) => number>([
    ["ArrowLeft", (split) => split - 5],
    ["ArrowDown", (split) => split - 5],
    ["ArrowRight", (split) => split + 5],
    ["ArrowUp", (split) => split + 5],
    ["PageDown", (split) => split - 25],
    ["PageUp", (split) => split + 25],
    ["Home", () => 0],
    ["End", () => 100],
  ]);
  document.addEventListener(
    "keydown",
    (event) => {
      const move = KEYS.get(event.key);
      const handle = event.target instanceof Element ? event.target.closest(".ca-handle") : null;
      const swipe = swipeOf(handle);
      if (!move || !swipe) return;
      event.preventDefault();
      set(swipe, move(splitOf(swipe)));
    },
    { signal },
  );

  // Zoom copies the slider without its tab stops; the handle needs its own back to move by key.
  const focusable = () => {
    for (const handle of document.querySelectorAll(".cz-dialog .ca-handle"))
      handle.setAttribute("tabindex", "0");
  };
  document.addEventListener("comark-zoom:open", focusable, { signal });
  document.addEventListener("comark-zoom:change", focusable, { signal });

  // Copying. The marks are HTML and SVG over a plain image, so the browser's own Copy Image leaves them out. The copy
  // paints the screenshot's figure as it rests on the page (image, marks, stamps, arrows, and notes) onto a canvas.
  const copying = "clipboard" in navigator && "ClipboardItem" in window;
  if (copying) root.setAttribute("data-annotate-copy", "");
  const PAD = 16;
  const SKIP = ".ca-copy,.ca-copy-status,.ca-overlay,.ca-hide";
  type Box = [x: number, y: number, width: number, height: number];
  type Paint = (context: CanvasRenderingContext2D, source: HTMLImageElement) => void;
  type Made = { key: string; blob: Blob; url: string };
  const made = new WeakMap<HTMLElement, Made>();
  const making = new WeakMap<HTMLElement, Promise<Made>>();
  const urls = new Set<string>();
  let zoomed: HTMLElement | null = null;
  let zoomCopy: HTMLElement | null = null;

  // A zoomed screenshot is a copy without ids; the page's source behind it is the one to paint.
  const figureOf = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    if (target.closest(".ca-zoom-tools")) return zoomed;
    if (target.closest(".cz-dialog"))
      return zoomed &&
        target.closest(
          zoomed.matches(".ca-side") || zoomed.matches(".ca-swipe")
            ? ".ca-swipe"
            : ".ca-screenshot",
        )
        ? zoomed
        : null;
    return target.closest<HTMLElement>(".ca-screenshot");
  };
  const keyOf = (figure: HTMLElement) => {
    const { width, height } = figure.getBoundingClientRect();
    return `${Math.round(width)}x${Math.round(height)} ${getComputedStyle(figure).color}`;
  };

  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const shown = new Map<string, boolean>();
  const visible = (color: string) => {
    if (!probe || color === "transparent") return false;
    let seen = shown.get(color);
    if (seen === undefined) {
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = color;
      probe.fillRect(0, 0, 1, 1);
      seen = probe.getImageData(0, 0, 1, 1).data[3]! > 0;
      shown.set(color, seen);
    }
    return seen;
  };
  const round = (context: CanvasRenderingContext2D, [x, y, width, height]: Box, radius: number) => {
    context.beginPath();
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    if (!r) {
      context.rect(x, y, width, height);
      return;
    }
    // Keep this compatible with browsers that have Canvas 2D but not roundRect().
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  };

  // An SVG body, such as a chart, takes its colors and fonts from the page's rules, which an SVG drawn as an image
  // doesn't see, so every element of the copy takes the paint it shows on the page.
  const PAINT = ["fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity"];
  const TEXT = ["font-family", "font-size", "font-weight"];
  async function raster(svg: SVGSVGElement) {
    const { width, height } = svg.getBoundingClientRect();
    // SAFETY: a deep clone of an SVGSVGElement is an SVGSVGElement.
    const copy = svg.cloneNode(true) as SVGSVGElement;
    const to = [copy, ...copy.querySelectorAll("*")];
    [svg, ...svg.querySelectorAll("*")].forEach((node, index) => {
      const into = to[index];
      if (!(into instanceof SVGElement)) return;
      const style = getComputedStyle(node);
      const text = node.localName === "text" || node.localName === "tspan";
      for (const prop of text ? [...PAINT, ...TEXT] : PAINT)
        into.style.setProperty(prop, style.getPropertyValue(prop));
    });
    copy.setAttribute("width", String(width));
    copy.setAttribute("height", String(height));
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
    await image.decode();
    return image;
  }

  async function compose(figure: HTMLElement): Promise<Blob> {
    const thumb = figure.closest("[data-comark-zoom-ready] .ca-thumb:not(.cz-dialog *)");
    if (thumb) {
      const staging = document.createElement("div");
      staging.className = "ca ca-export";
      staging.inert = true;
      staging.style.cssText = "position:fixed;left:-10000px;top:0";
      const width = figure.querySelector(".ca-stage")?.getAttribute("data-zoom-width");
      staging.style.width = `${Number(width)}px`;
      // SAFETY: cloning an HTMLElement returns an HTMLElement of the same kind.
      const full = figure.cloneNode(true) as HTMLElement;
      full.removeAttribute("id");
      for (const part of full.querySelectorAll(SKIP)) part.remove();
      for (const part of full.querySelectorAll("[id]")) part.removeAttribute("id");
      for (const part of full.querySelectorAll<HTMLElement>("[data-zoom]")) {
        part.removeAttribute("data-zoom");
        part.style.removeProperty("visibility");
      }
      staging.append(full);
      thumb.after(staging);
      try {
        return await compose(full);
      } finally {
        staging.remove();
      }
    }
    const body = figure.querySelector<SVGSVGElement>(".ca-frame>svg");
    const shown = body ?? figure.querySelector<HTMLImageElement>(".ca-frame>img:not(.ca-overlay)");
    if (!shown) throw new Error("The screenshot has no image.");
    const image = shown instanceof SVGSVGElement ? await raster(shown) : shown;
    image.loading = "eager";
    if (!image.complete || !image.naturalWidth) await image.decode();
    await document.fonts.ready;
    const paint: Paint[] = [];
    // Read with every mark at rest, so a hovered one doesn't come out highlighted. Transitions stay off until the hover
    // state is back, or it would replay.
    figure.setAttribute("data-ca-capture", "still");
    const box = figure.getBoundingClientRect();
    const [left, top] = [box.left - PAD, box.top - PAD];
    const crop =
      figure.style.getPropertyValue("--ca-width") &&
      !figure.closest(".cz-dialog") &&
      shown.closest(".ca-stage")!.getBoundingClientRect().width < box.width - 1;
    let inkLeft = Infinity;
    let inkRight = -Infinity;
    const include = (start: number, width: number) => {
      inkLeft = Math.min(inkLeft, start);
      inkRight = Math.max(inkRight, start + width);
    };
    const place = (rect: DOMRect, spread = 0): Box => {
      const x = rect.left - left;
      include(x - spread, rect.width + 2 * spread);
      return [x, rect.top - top, rect.width, rect.height];
    };
    const fade = (element: Element) => {
      let alpha = 1;
      for (let at: Element | null = element; at && figure.contains(at); at = at.parentElement)
        alpha *= Number(getComputedStyle(at).opacity) || 0;
      return alpha;
    };
    try {
      const walker = document.createTreeWalker(
        figure,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        // An svg paints as a whole, so its paths aren't visited on their own.
        (node) =>
          node instanceof Element &&
          (node.matches(SKIP) || (node instanceof SVGElement && !(node instanceof SVGSVGElement)))
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT,
      );
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Text && node.parentElement) {
          const style = getComputedStyle(node.parentElement);
          const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const { color, letterSpacing } = style;
          const alpha = fade(node.parentElement);
          const range = document.createRange();
          // Word by word, each where the page laid it out, so wrapping and inline code match.
          for (const match of node.data.matchAll(/\S+/g)) {
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const rect = range.getClientRects()[0];
            if (!rect?.width) continue;
            const [x, y, , height] = place(rect);
            paint.push((context) => {
              context.font = font;
              context.letterSpacing = letterSpacing === "normal" ? "0px" : letterSpacing;
              context.fillStyle = color;
              context.globalAlpha = alpha;
              const metrics = context.measureText(match[0]);
              const ascent =
                Number.isFinite(metrics.fontBoundingBoxAscent) && metrics.fontBoundingBoxAscent > 0
                  ? metrics.fontBoundingBoxAscent
                  : Number.isFinite(metrics.actualBoundingBoxAscent) &&
                      metrics.actualBoundingBoxAscent > 0
                    ? metrics.actualBoundingBoxAscent
                    : parseFloat(style.fontSize) || height * 0.8;
              const descent =
                Number.isFinite(metrics.fontBoundingBoxDescent) &&
                metrics.fontBoundingBoxDescent >= 0
                  ? metrics.fontBoundingBoxDescent
                  : Number.isFinite(metrics.actualBoundingBoxDescent) &&
                      metrics.actualBoundingBoxDescent >= 0
                    ? metrics.actualBoundingBoxDescent
                    : Math.max(0, (parseFloat(style.fontSize) || height) - ascent);
              context.fillText(match[0], x, y + (height - ascent - descent) / 2 + ascent);
            });
          }
        } else if (node === shown) {
          const style = getComputedStyle(shown);
          const radius = parseFloat(style.borderTopLeftRadius) || 0;
          const outline = style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth) || 0;
          const inset = -(parseFloat(style.outlineOffset) || 0) - outline / 2;
          const rect = place(
            shown.getBoundingClientRect(),
            outline ? Math.max(0, outline / 2 - inset) : 0,
          );
          const { outlineColor } = style;
          paint.push((context, source) => {
            context.save();
            round(context, rect, radius);
            context.clip();
            context.drawImage(source, ...rect);
            context.restore();
            if (!outline) return;
            const [x, y, width, height] = rect;
            round(
              context,
              [x + inset, y + inset, width - 2 * inset, height - 2 * inset],
              radius - inset,
            );
            context.strokeStyle = outlineColor;
            context.lineWidth = outline;
            context.stroke();
          });
        } else if (node instanceof SVGSVGElement) {
          // Marks stretch their viewBox over the area and keep their strokes the same width, as on the page.
          const view = node.viewBox.baseVal;
          const rect = node.getBoundingClientRect();
          if (!view?.width || !view.height || !rect.width || !rect.height) continue;
          const [x, y, width, height] = place(rect);
          const alpha = fade(node);
          // Let the SVG renderer handle non-scaling strokes. A canvas transform cannot preserve
          // a constant stroke width for arbitrary path directions under non-uniform scaling.
          const paths = [...node.querySelectorAll("path")].map((path) => {
            const style = getComputedStyle(path);
            // SAFETY: a shallow clone of an SVGPathElement is an SVGPathElement.
            const copy = path.cloneNode(false) as SVGPathElement;
            copy.setAttribute("fill", style.fill);
            copy.setAttribute("stroke", style.stroke);
            copy.setAttribute("stroke-width", style.strokeWidth);
            copy.setAttribute("stroke-linecap", style.strokeLinecap);
            copy.setAttribute("stroke-linejoin", style.strokeLinejoin);
            copy.setAttribute("stroke-opacity", style.strokeOpacity);
            copy.setAttribute("fill-opacity", style.fillOpacity);
            copy.setAttribute("vector-effect", style.vectorEffect);
            return copy.outerHTML;
          });
          if (!paths.length) continue;
          // A stretched mark may draw past its viewBox, as a circle's loop does, and the page shows it with
          // `overflow: visible`. An image crops at its viewBox, so the copy grows it to every path and a stroke's
          // width more, and draws it over a rectangle grown to match.
          const aspect = node.getAttribute("preserveAspectRatio") || "xMidYMid meet";
          let [x1, y1, x2, y2] = [view.x, view.y, view.x + view.width, view.y + view.height];
          if (aspect === "none") {
            const [padX, padY] = [(6 * view.width) / rect.width, (6 * view.height) / rect.height];
            for (const path of node.querySelectorAll("path")) {
              const bounds = path.getBBox();
              x1 = Math.min(x1, bounds.x - padX);
              y1 = Math.min(y1, bounds.y - padY);
              x2 = Math.max(x2, bounds.x + bounds.width + padX);
              y2 = Math.max(y2, bounds.y + bounds.height + padY);
            }
          }
          const [scaleX, scaleY] = [width / view.width, height / view.height];
          include(x + (x1 - view.x) * scaleX, (x2 - x1) * scaleX);
          const source = new Image();
          source.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x1} ${y1} ${x2 - x1} ${y2 - y1}" preserveAspectRatio="${aspect}">${paths.join("")}</svg>`,
          )}`;
          await source.decode();
          paint.push((context) => {
            context.globalAlpha = alpha;
            context.drawImage(
              source,
              x + (x1 - view.x) * scaleX,
              y + (y1 - view.y) * scaleY,
              (x2 - x1) * scaleX,
              (y2 - y1) * scaleY,
            );
          });
        } else if (node instanceof HTMLElement) {
          // Stamps, notes, and inline code: a fill, a border, and the ring a stamp draws with a spread shadow.
          const style = getComputedStyle(node);
          const fill = visible(style.backgroundColor) ? style.backgroundColor : "";
          const ring = /(\S+\([^)]*\)|#\w+|[a-z]+) 0px 0px 0px ([\d.]+)px/i.exec(style.boxShadow);
          const border =
            style.borderTopStyle === "none" || !visible(style.borderTopColor)
              ? 0
              : parseFloat(style.borderTopWidth) || 0;
          if (!fill && !(ring && visible(ring[1]!)) && !border) continue;
          const radius = parseFloat(style.borderTopLeftRadius) || 0;
          const { borderTopColor } = style;
          const alpha = fade(node);
          const spread = ring ? Number(ring[2]) : 0;
          for (const rect of node.getClientRects()) {
            const [x, y, width, height] = place(rect, spread);
            paint.push((context) => {
              context.globalAlpha = alpha;
              if (ring) {
                context.fillStyle = ring[1]!;
                round(
                  context,
                  [x - spread, y - spread, width + 2 * spread, height + 2 * spread],
                  radius + spread,
                );
                context.fill();
              }
              if (fill) {
                context.fillStyle = fill;
                round(context, [x, y, width, height], radius);
                context.fill();
              }
              if (!border) return;
              context.strokeStyle = borderTopColor;
              context.lineWidth = border;
              round(
                context,
                [x + border / 2, y + border / 2, width - border, height - border],
                radius,
              );
              context.stroke();
            });
          }
        }
      }
    } finally {
      figure.setAttribute("data-ca-capture", "settle");
      void figure.offsetWidth;
      figure.removeAttribute("data-ca-capture");
    }

    const width = (crop ? inkRight - inkLeft : box.width) + 2 * PAD;
    const height = box.height + 2 * PAD;
    const shot = shown.getBoundingClientRect();
    // As sharp as the screen, or as the image file when it has more pixels than it's shown at. An SVG has no pixels of
    // its own, so it draws at twice its size at least.
    const scale = Math.min(
      3,
      Math.max(devicePixelRatio || 1, body ? 2 : image.naturalWidth / (shot.width || 1)),
      8192 / width,
      8192 / height,
    );
    const background =
      getComputedStyle(figure).getPropertyValue("--_comark-background").trim() || "#fff";
    const render = (source: HTMLImageElement) =>
      new Promise<Blob>((resolve, reject) => {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("No canvas."));
        context.scale(scale, scale);
        context.fillStyle = background;
        context.fillRect(0, 0, width, height);
        if (crop) context.translate(PAD - inkLeft, 0);
        for (const step of paint) {
          context.save();
          step(context, source);
          context.restore();
        }
        // Throws a SecurityError when the image came from another origin without CORS.
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("No image."))),
          "image/png",
        );
      });
    try {
      return await render(image);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "SecurityError") throw error;
      // The page's image has no CORS, which would break it on hosts that don't send the headers, so only the copy asks.
      const open = new Image();
      open.crossOrigin = "anonymous";
      open.src = image.currentSrc || image.src;
      await open.decode().catch(() => {
        throw error;
      });
      return render(open);
    }
  }

  // The copy is made ahead, on hover, so a right-click can find it ready.
  function prepare(figure: HTMLElement) {
    const key = keyOf(figure);
    const ready = made.get(figure);
    if (ready?.key === key) return Promise.resolve(ready);
    const pending = making.get(figure);
    if (pending) return pending;
    const next = compose(figure)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        urls.add(url);
        const old = made.get(figure);
        if (old) {
          URL.revokeObjectURL(old.url);
          urls.delete(old.url);
        }
        const fresh = { key, blob, url };
        made.set(figure, fresh);
        overlayOf(figure.querySelector(".ca-frame")).src = url;
        return fresh;
      })
      .finally(() => making.delete(figure));
    making.set(figure, next);
    return next;
  }

  // An invisible copy over the image that only takes the pointer for a right-click, so the browser's Copy Image, Save
  // Image, and drag-free menu all get the screenshot with its marks. Clicks and hovers still reach the marks.
  function overlayOf(frame: Element | null) {
    let overlay = frame?.querySelector<HTMLImageElement>(":scope>.ca-overlay");
    if (!overlay) {
      overlay = document.createElement("img");
      overlay.className = "ca-overlay";
      overlay.alt = "";
      overlay.draggable = false;
      frame?.append(overlay);
    }
    return overlay;
  }
  let armed: HTMLImageElement | null = null;
  let disarming = 0;
  const disarm = () => {
    clearTimeout(disarming);
    armed?.removeAttribute("data-menu");
    armed = null;
  };

  document.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType !== "mouse") return;
      const figure = figureOf(event.target);
      if (figure) prepare(figure).catch(() => {});
    },
    { signal },
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      disarm();
      if (event.button !== 2 && !(event.button === 0 && event.ctrlKey)) return;
      const target = event.target instanceof Element ? event.target : null;
      const frame = target?.closest(".ca-frame");
      const figure = figureOf(frame ?? null);
      const ready = figure && made.get(figure);
      if (!frame || !ready || target?.closest(SKIP)) return;
      // A copy from before a late layout change still beats the menu on the bare image; the next one gets a fresh copy.
      if (ready.key !== keyOf(figure)) prepare(figure).catch(() => {});
      armed = overlayOf(frame);
      if (armed.getAttribute("src") !== ready.url) armed.src = ready.url;
      armed.setAttribute("data-menu", "");
      disarming = window.setTimeout(disarm, 1500);
    },
    { capture: true, signal },
  );
  document.addEventListener("contextmenu", () => setTimeout(disarm), { signal });

  const say = (frame: Element | null, message: string, state: "done" | "failed") => {
    const button = frame?.querySelector<HTMLElement>(".ca-copy");
    const status = frame?.querySelector(".ca-copy-status");
    if (!button || !status) return;
    button.setAttribute("data-state", state);
    status.textContent = message;
    // SAFETY: comark-motion's runtime sets it, and this package doesn't depend on comark-motion.
    const layer = (window as { __comarkMotion?: { ring: (element: HTMLElement) => void } })
      .__comarkMotion;
    if (state === "done") layer?.ring(button);
    setTimeout(
      () => {
        if (status.textContent !== message) return;
        button.removeAttribute("data-state");
        status.textContent = "";
      },
      state === "done" ? 1500 : 6000,
    );
  };

  function copy(figure: HTMLElement, frame: Element | null) {
    let failed: unknown;
    // The item takes a promise, so the write starts inside the click or key press, as Safari requires.
    const blob = prepare(figure).then(
      (ready) => ready.blob,
      (error: unknown) => {
        failed = error;
        throw error;
      },
    );
    navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(
      () => say(frame, "Copied", "done"),
      (error: unknown) => {
        const reason = failed ?? error;
        const name = reason instanceof DOMException ? reason.name : "";
        say(
          frame,
          failed && name === "SecurityError"
            ? "The image's server doesn't allow copying it (no CORS)."
            : name === "NotAllowedError" || name === "SecurityError"
              ? "This page can't write to the clipboard. Right-click the image and copy it instead."
              : "Couldn't copy the screenshot.",
          "failed",
        );
      },
    );
  }

  document.addEventListener(
    "click",
    (event) => {
      const button = event.target instanceof Element ? event.target.closest(".ca-copy") : null;
      const figure = figureOf(button);
      if (!button || !figure || !copying) return;
      event.preventDefault();
      copy(figure, button.closest(".ca-zoom-tools,.ca-frame"));
    },
    { signal },
  );

  // Control or Command+C copies a focused screenshot, or the zoomed one, unless text is selected.
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key.toLowerCase() !== "c" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey || !copying || !getSelection()?.isCollapsed) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const own = target?.matches(".ca-stage") && !target.closest(".cz-dialog");
      const figure = own
        ? figureOf(target)
        : target?.matches(".cz-dialog")
          ? figureOf(target.querySelector(".ca-screenshot, .ca-swipe"))
          : null;
      if (!target || !figure) return;
      event.preventDefault();
      copy(figure, (own ? figure : target).querySelector(".ca-zoom-tools,.ca-frame"));
    },
    { signal },
  );

  const follow = (event: Event) => {
    // SAFETY: comark-zoom's open and change events carry the item shown, its copy, and the dialog's header.
    const { item, header, content } =
      (event as CustomEvent<{ item?: unknown; header?: HTMLElement; content?: HTMLElement }>)
        .detail ?? {};
    // A carousel swaps the header's tools on every slide; focus stays on whichever of the two the reader was on.
    const active = zoomCopy?.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.closest(".ca-hide") ? ".ca-hide input" : active ? ".ca-copy" : null;
    zoomCopy?.remove();
    zoomCopy = null;
    // A screenshot zooms its stage, inside the source that copy paints. Sliders zoom their pair, so use the first
    // side as the screenshot source for the keyboard copy path.
    zoomed =
      item instanceof HTMLElement
        ? (item.closest<HTMLElement>(".ca-screenshot") ??
          (item.matches(".ca-swipe")
            ? item.querySelector<HTMLElement>(".ca-side-before .ca-stage")
            : null))
        : null;
    // Zoom copies the figure as it was, a moment's "Copied" included; a thumbnail is a button and gets no button inside.
    for (const part of document.querySelectorAll(
      ".cz-thumb :is(.ca-copy,.ca-copy-status,.ca-hide)",
    ))
      part.remove();
    for (const button of document.querySelectorAll(".cz-dialog .ca-copy[data-state]"))
      button.removeAttribute("data-state");
    for (const status of document.querySelectorAll(".cz-dialog .ca-copy-status"))
      status.textContent = "";
    // Zoomed, Hide marks and Copy sit in the header beside Close, clear of the image and its marks.
    if (!zoomed || !header || !content) return;
    const tools = document.createElement("div");
    for (const selector of [".ca-hide", ".ca-copy", ".ca-copy-status"]) {
      const part = content.querySelector(selector);
      if (part) tools.append(part);
    }
    if (!tools.childElementCount) return;
    zoomCopy = tools;
    zoomCopy.className = "ca-zoom-tools";
    header.insertBefore(zoomCopy, header.querySelector(".cz-close"));
    for (const part of content.querySelectorAll(".ca-copy,.ca-copy-status,.ca-hide")) part.remove();
    if (focused) zoomCopy.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
  };
  document.addEventListener("comark-zoom:open", follow, { signal });
  document.addEventListener("comark-zoom:change", follow, { signal });
  document.addEventListener(
    "comark-zoom:close",
    () => {
      zoomed = null;
      zoomCopy = null;
    },
    { signal },
  );

  const state = {
    users: 1,
    // The hover cache only tracks layout and text color; chart paint and content can change independently.
    capture: compose,
    stop: () => {
      if (--state.users > 0) return;
      listeners.abort();
      sizes.disconnect();
      changes.disconnect();
      cancelAnimationFrame(fitFrame);
      pendingFits.clear();
      for (const compare of document.querySelectorAll(comparisons))
        compare.removeAttribute("data-ca-notes-fit");
      zoomCopy?.remove();
      disarm();
      for (const url of urls) URL.revokeObjectURL(url);
      for (const overlay of document.querySelectorAll(".ca-overlay")) overlay.remove();
      root.removeAttribute("data-annotate-copy");
      root.removeAttribute("data-annotate-ready");
      window.__comarkAnnotate = undefined;
    },
  };
  window.__comarkAnnotate = state;
  return state.stop;
}
