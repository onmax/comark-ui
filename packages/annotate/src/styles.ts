import { dark, theme } from "comark-zoom/theme";
import { caveat } from "./font.ts";

// Hovering, focusing, or linking to a mark or its note sets `--ca-on` on both, so each lights up the other without a script.
// The zoomed view holds the screenshot and its notes in separate copies, so the dialog links those two, and only those:
// its thumbnails are copies too.
const zoomed = ":is(.cz-item,.cz-aside)";
const thumb = "[data-comark-zoom-ready] .ca-thumb:not(.cz-dialog *)";
const fitNotes = "[data-ca-fit-notes]:not(:where(.cz-dialog *))";
const stacked = (scope: string) =>
  `${scope} .ca-stage{padding:0!important}${scope} .ca-arrow{display:none}${scope} .ca-stage .ca-callout{position:static;display:flex;gap:.6rem;align-items:baseline;width:auto;max-width:none;margin-top:.5rem;padding-left:0;text-align:left;transform:none;overflow-wrap:anywhere}${scope} .ca-callout>div{min-width:0}${scope} .ca-letter{display:inline-grid}${scope} .ca-none{outline:1.5px dashed var(--ca-color);outline-offset:3px;border-radius:calc(var(--_comark-radius) - 7px)}`;
const linked = Array.from({ length: 40 }, (_, index) => {
  const n = `[data-n="${index + 1}"]`;
  return (
    `.ca:has(${n}:is(:hover,:focus-visible,:target)) ${n}{--ca-on:1}` +
    `.cz-dialog:has(${zoomed} ${n}:is(:hover,:focus-visible)) ${zoomed} ${n}{--ca-on:1}`
  );
});

export const css = `@layer comark{${[
  // Notes and labels sit on hand-drawn marks, so they're handwritten too. No handwriting font ships with every system, so it comes inlined.
  `@font-face{font-family:comark-caveat;src:url(data:font/woff2;base64,${caveat}) format("woff2");font-display:block}`,
  // Surfaces, borders, and radii follow the shared `--comark-*` tokens; the mark colors stay their own.
  theme(".ca", "status", "shadow"),
  // One meaning per color: violet points something out (the default), red flags a problem, amber a warning, green a
  // fix, blue is a second voice beside the default, and gray anything neutral. Violet reads on a white page and on a
  // dark screenshot alike (4.2:1 and 4.1:1), so marks need no halo where they cross one.
  // Strokes, arrows, and notes use the color, which lightens in dark mode. Stamps use a deeper solid shade in both themes,
  // so their number stays white (5:1 or better); only amber keeps a dark number.
  // Declared on `.ca` alone and at zero specificity, so a host's plain `.ca { --ca-color: … }` reaches every mark. A
  // zoomed screenshot sits in a copy of its `.ca`, so it keeps them too.
  ":where(.ca){--ca-note-font:comark-caveat,cursive;--ca-note-size:1.25em;--ca-label-size:1.5em;--ca-gutter:10rem;--ca-top-gutter:5rem;--ca-bottom-gutter:5rem;--ca-gap:1.25rem;--ca-red:var(--_comark-danger);--ca-amber:#f5a524;--ca-green:var(--_comark-success);--ca-blue:#0581e6;--ca-violet:#8b5cf6;--ca-gray:#71717a;--ca-red-solid:#d01d21;--ca-amber-solid:#f59e0b;--ca-green-solid:#037e3f;--ca-blue-solid:#0267c7;--ca-violet-solid:#7c3aed;--ca-gray-solid:#52525b;--ca-red-ink:#fff;--ca-amber-ink:#1c1917;--ca-green-ink:#fff;--ca-blue-ink:#fff;--ca-violet-ink:#fff;--ca-gray-ink:#fff;--ca-color:var(--ca-violet);--ca-solid:var(--ca-violet-solid);--ca-ink:var(--ca-violet-ink)}",
  // Block margins only: the typeset widens and centers a compare with inline margins, which this rule would win over.
  ":where(.ca){margin-block:1.5rem}",
  dark(":where(.ca)", "--ca-amber:#ffb224;--ca-blue:#67b0f9;--ca-violet:#b49cff;--ca-gray:#a1a1aa"),
  // How far above or below the image a leader leaves an offset note: at the baseline of its nearest line, so it runs
  // under a neighbouring note's words rather than through them.
  ":where(.ca){--ca-lead:calc(var(--ca-gap) + .25rem + var(--ca-note-size) * .3)}",
  // Before and after are bare and line up at the top, even when one screenshot is taller. The track clips what a slide
  // overflows, so each slide keeps room at its sides for a stamp on an edge mark, and the gap shrinks to keep the
  // screenshots 1.5rem apart.
  ".ca-compare .cc{margin:0;--cc-gap:.5rem}",
  ".ca-compare .cc-grid>.cc-slide{align-content:start;padding:0 .5rem;background:none}",
  // A slider without its script stacks the pair, each under its title.
  ".ca-slider{container-type:inline-size}",
  ".ca-swipe{display:grid;gap:1.5rem}",
  ".ca-handle{display:none}",
  // With it, both screenshots share one cell and each shows on its own side of the divider; the titles stay above.
  "[data-annotate-ready] .ca-swipe{--ca-split:50%;grid-template-columns:1fr 1fr;gap:0;touch-action:pan-y;-webkit-user-select:none;user-select:none}",
  "[data-annotate-ready] .ca-side{display:contents}",
  "[data-annotate-ready] .ca-side-before>.ca-heading{grid-area:1/1}",
  "[data-annotate-ready] .ca-side-after>.ca-heading{grid-area:1/2;justify-content:flex-end}",
  "[data-annotate-ready] .ca-swipe .ca-stage{grid-area:2/1/3/3;align-self:start}",
  "[data-annotate-ready] .ca-side-before>.ca-stage{clip-path:inset(0 calc(100% - var(--ca-split)) 0 0)}",
  "[data-annotate-ready] .ca-side-after>.ca-stage{clip-path:inset(0 0 0 var(--ca-split))}",
  ".ca-swipe img{-webkit-user-drag:none}",
  // A thin line with a round grip, as in React Bits' comparison slider. The ring and shadow keep it visible on a white page.
  "[data-annotate-ready] .ca-handle{grid-area:2/1/3/3;position:relative;left:var(--ca-split);display:block;width:0;outline:none;cursor:ew-resize;touch-action:none}",
  // The line is an element of its own, so the motion layer hides only it, not the grip, while it draws the line bent.
  ".ca-line{position:absolute;inset:0 auto 0 -1px;width:2px;background:var(--_comark-background);box-shadow:0 0 0 1px var(--_comark-border),var(--_comark-shadow)}",
  ".ca-grip{position:absolute;top:50%;left:0;display:grid;place-items:center;width:2rem;height:2rem;border-radius:9999px;background:var(--_comark-background);color:var(--_comark-foreground);box-shadow:0 0 0 1px var(--_comark-border),var(--_comark-shadow);transform:translate(-50%,-50%);transition:box-shadow .15s ease}",
  ".ca-grip svg{width:1rem;height:1rem}",
  ".ca-swipe[data-dragging]{cursor:ew-resize}",
  ".ca-handle:focus-visible .ca-grip{box-shadow:0 0 0 1px var(--_comark-border),0 0 0 4px color-mix(in srgb,var(--_comark-ring) 50%,transparent)}",
  "@media (pointer:coarse){.ca-grip{width:2.5rem;height:2.5rem}}",
  // Each screenshot's notes sit under its own side, and stack on a narrow page.
  ".ca-swipe-notes{display:grid;grid-template-columns:1fr 1fr;gap:.75rem 1.5rem;margin-top:.75rem}",
  ".ca-notes-after{grid-column:2}",
  "@container (max-width:36rem){.ca-swipe-notes{grid-template-columns:1fr}.ca-notes-after{grid-column:auto}}",
  ".ca-swipe-notes .ca-notes{margin-top:0}",
  ".ca-screenshot{margin:0;container-type:inline-size}",
  ".ca-stage{position:relative}",
  // Content-box, so the cap is the image's width and the gutters for side notes come on top of it.
  ".ca-screenshot:not(.cz-dialog *)>.ca-stage{box-sizing:content-box;max-width:var(--ca-width,none)}",
  ".ca-right .ca-stage{--ca-pr:var(--ca-gutter);padding-right:var(--ca-gutter)}",
  ".ca-left .ca-stage{--ca-pl:var(--ca-gutter);padding-left:var(--ca-gutter)}",
  ".ca-top .ca-stage{--ca-pt:var(--ca-top-gutter);padding-top:var(--ca-top-gutter)}",
  ".ca-bottom .ca-stage{--ca-pb:var(--ca-bottom-gutter);padding-bottom:var(--ca-bottom-gutter)}",
  ".ca-frame{position:relative;line-height:0}",
  ".ca-frame img{display:block;width:100%;height:auto;margin:0;border-radius:var(--_comark-radius);outline:1px solid var(--_comark-border);outline-offset:-1px}",
  // The Copy button shows on hover and focus, and always on touch screens and when zoomed.
  ".ca-copy{display:none}",
  "[data-annotate-copy] .ca-copy{position:absolute;top:.5rem;right:.5rem;display:grid;place-items:center;width:1.75rem;height:1.75rem;padding:0;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius) - 4px);background:var(--_comark-background);color:var(--_comark-foreground);cursor:pointer;opacity:0;transition:opacity .15s ease,background .15s ease}",
  ".ca-copy:hover{background:var(--_comark-accent)}",
  ".ca-copy:focus-visible{outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--_comark-ring) 50%,transparent)}",
  ".ca-screenshot:is(:hover,:focus-visible,:has(:focus-visible)) .ca-copy,.ca-copy:focus-visible,.ca-copy[data-state],.cz-dialog .ca-copy{opacity:1}",
  "@media (hover:none){[data-annotate-copy] .ca-copy{opacity:1}}",
  // Hide marks shows where Copy does, beside it, and stays while the marks are hidden so the reader can bring them back.
  // Hidden marks keep their paint, so Copy still draws them.
  ".ca-hide{position:absolute;top:.5rem;right:.5rem;display:grid;place-items:center;width:1.75rem;height:1.75rem;box-sizing:border-box;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius) - 4px);background:var(--_comark-background);color:var(--_comark-foreground);cursor:pointer;opacity:0;transition:opacity .15s ease,background .15s ease}",
  "[data-annotate-copy] .ca-frame:has(>.ca-copy)>.ca-hide{right:2.75rem}",
  ".ca-frame:has(>.ca-hide)>.ca-copy-status{right:5rem}",
  ".ca-hide:hover{background:var(--_comark-accent)}",
  ".ca-hide input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}",
  ".ca-hide:has(:focus-visible){box-shadow:0 0 0 3px color-mix(in srgb,var(--_comark-ring) 50%,transparent)}",
  ".ca-screenshot:is(:hover,:focus-visible,:has(:focus-visible)) .ca-hide,.ca-hide:has(:checked),.cz-dialog .ca-hide{opacity:1}",
  "@media (hover:none){.ca-hide{opacity:1}}",
  ".ca-hide svg{width:.875rem;height:.875rem;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
  ".ca-hide input:checked~.ca-eye,.ca-hide input:not(:checked)~.ca-eye-off{display:none}",
  ".ca-frame:has(>.ca-hide>:checked)>:is(.ca-mark,.ca-arrow){visibility:hidden}",
  ".ca-copy svg{width:.875rem;height:.875rem;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
  ".ca-copy-done,.ca-copy[data-state=done] .ca-copy-idle{display:none}",
  ".ca-copy[data-state=done] .ca-copy-done{display:block}",
  ".ca-copy-status{position:absolute;top:.5rem;right:2.75rem;max-width:min(18rem,calc(100% - 3.5rem));padding:.25rem .5rem;box-sizing:border-box;border-radius:calc(var(--_comark-radius) - 4px);background:var(--_comark-foreground);color:var(--_comark-background);font-family:var(--_comark-font);font-size:.75rem;line-height:1.25rem;pointer-events:none}",
  ".ca-copy-status:empty{display:none}",
  ".cz-header .ca-zoom-tools{position:relative;display:flex;align-items:center;gap:.5rem;min-width:0;margin-left:auto}",
  "[data-annotate-copy] .cz-header .ca-copy{position:static;flex:none;width:2.25rem;height:2.25rem;border:0;border-radius:calc(var(--_comark-radius) - 2px);background:none;box-shadow:none;opacity:1;transition:none}",
  "[data-annotate-copy] .cz-header .ca-copy:hover{background:var(--_comark-accent)}",
  ".cz-header .ca-hide{position:relative;inset:auto;flex:none;width:2.25rem;height:2.25rem;border:0;border-radius:calc(var(--_comark-radius) - 2px);background:none;opacity:1;transition:none}",
  ".cz-header .ca-hide:hover{background:var(--_comark-accent)}",
  // The toggle left the frame, so it hides the marks of the zoomed screenshot from the header.
  ".cz-dialog:has(.ca-zoom-tools .ca-hide>:checked) .cz-item :is(.ca-mark,.ca-arrow){visibility:hidden}",
  ".cz-header .ca-zoom-tools+.cz-close{margin-left:0;flex:none}",
  // Failure feedback takes space in the header, so wrapping never covers the zoomed content.
  ".cz-header .ca-copy-status{position:static;order:-1;min-width:0;max-width:min(18rem,calc(100vw - 8rem));width:max-content}",
  // The check mark says it in the header; the status stays for screen readers.
  ".cz-header .ca-copy[data-state=done]+.ca-copy-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);padding:0}",
  "@media (pointer:coarse){[data-annotate-copy] .cz-header .ca-copy,.cz-header .ca-hide{width:2.75rem;height:2.75rem}}",
  // The copy behind the browser's menu: invisible, and in the way only for a right-click.
  ".ca-frame .ca-overlay{position:absolute;inset:0;width:100%;height:100%;opacity:0;outline:none;pointer-events:none}",
  ".ca-frame .ca-overlay[data-menu]{pointer-events:auto;opacity:1}",
  // A copy paints the marks at rest, and nothing animates while it reads them.
  "[data-ca-capture] *{transition:none!important}",
  "[data-ca-capture=still] *{--ca-on:0!important;--ca-dim:0!important}",
  ".ca-mark{position:absolute;color:var(--ca-color);text-decoration:none;outline:none}",
  // While a mark or its note is lit, the other marks fade, so it stands out among many.
  `.ca:has([data-n]:is(:hover,:focus-visible,:target)){--ca-dim:1}`,
  `.cz-dialog:has(${zoomed} [data-n]:is(:hover,:focus-visible)) ${zoomed}{--ca-dim:1}`,
  ".ca-mark,.ca-arrow{opacity:calc(1 - .65 * var(--ca-dim,0) * (1 - var(--ca-on,0)));transition:opacity .15s ease}",
  // Strokes take the mark's full color so they read at a glance; the numbers sit beside the marks, so only a thin line
  // covers the screenshot. Hovering a mark or its note thickens it.
  ".ca-mark,.ca-arrow{--ca-stroke:var(--ca-color)}",
  // Screenshots stay light in dark mode, where the lighter dark-mode colors would wash out, so they use the deeper shade.
  dark(".ca-mark,.ca-arrow", "--ca-stroke:var(--ca-solid,var(--ca-color))"),
  ".ca-mark svg{position:absolute;left:-5px;top:-5px;width:calc(100% + 10px);height:calc(100% + 10px);overflow:visible;fill:none;stroke:currentColor;stroke:var(--ca-stroke,currentColor);stroke-width:calc(2.5px + .5px * var(--ca-on,0));stroke-linecap:round;stroke-linejoin:round;transition:stroke-width .15s ease}",
  // A box draws its line on its own edge; the renderer sizes the box 6px out from its area.
  ".ca-mark.ca-box svg{left:0;top:0;width:100%;height:100%}",
  ".ca-highlight svg{left:0;top:0;width:100%;height:100%;fill:currentColor;fill-opacity:calc(.14 + .08 * var(--ca-on,0));stroke:none}",
  ".ca-underline svg{top:calc(100% - 5px);height:12px}",
  // A tick beside the target, so it doesn't hide what it approves.
  ".ca-check svg{left:calc(100% + 4px);top:50%;width:20px;height:20px;transform:translateY(-50%)}",
  ".ca-stamp{display:inline-grid;place-items:center;flex:none;min-width:15px;height:15px;padding:0 4px;box-sizing:border-box;border-radius:9999px;background:var(--ca-solid,var(--ca-color));color:var(--ca-ink);font-family:var(--_comark-font);font-size:9.5px;font-weight:600;line-height:1;letter-spacing:-.01em;font-variant-numeric:tabular-nums}",
  ".ca-letter{display:none}",
  // place.ts sets which corner of the mark the number sits on.
  ".ca-mark .ca-stamp{position:absolute;box-shadow:0 0 0 2px var(--ca-ring,var(--_comark-background)),0 1px 3px rgb(0 0 0/.18)}",
  // A numbered mark that draws nothing is only its number, so the number stays on the corner.
  ".ca-mark.ca-none .ca-stamp{left:-7.5px;top:-7.5px}",
  ".ca-arrow{position:absolute;height:16px;color:var(--ca-color);transform:translateY(-50%);pointer-events:none}",
  ".ca-arrow svg{position:absolute;overflow:visible;fill:none;stroke:currentColor;stroke:var(--ca-stroke,currentColor);stroke-width:calc(2px + .5px * var(--ca-on,0));stroke-linecap:round;stroke-linejoin:round}",
  ".ca-arrow-line{inset:0;width:100%;height:100%}",
  ".ca-arrow-head{top:2px;width:12px;height:12px}",
  ".ca-arrow-right .ca-arrow-head{left:0}",
  ".ca-arrow-left .ca-arrow-head{right:0;transform:scaleX(-1)}",
  ".ca-arrow-top{width:24px;height:auto;transform:translateX(-50%)}",
  ".ca-arrow-top .ca-arrow-head{top:auto;bottom:0;left:6px}",
  ".ca-arrow-bottom{width:24px;height:auto;transform:translateX(-50%)}",
  ".ca-arrow-bottom .ca-arrow-head{top:0;left:6px}",
  // A head stops short of the mark it points at, so the two read as separate strokes. One that points at a spot, with
  // `to` or a mark that draws nothing, reaches it.
  ".ca-arrow-right:not(.ca-reach){margin-left:6px}.ca-arrow-left:not(.ca-reach){margin-right:6px}.ca-arrow-top:not(.ca-reach){margin-bottom:6px}.ca-arrow-bottom:not(.ca-reach){margin-top:6px}",
  // A curved leader fills the box between its note and its point; html.ts puts the head on the right corner.
  ".ca-arrow.ca-curve{width:auto;height:auto;transform:none}",
  ".ca-curve .ca-arrow-head{inset:auto;transform:none}",
  ".ca-callout{position:absolute;width:calc(var(--ca-gutter) - var(--ca-gap));padding:.25rem .5rem;box-sizing:border-box;border-radius:calc(var(--_comark-radius) - 4px);color:var(--ca-color);font-family:var(--ca-note-font);font-size:var(--ca-note-size);line-height:1.35;text-wrap:balance;transform:translateY(-50%);background:color-mix(in srgb,var(--ca-color) calc(8% * var(--ca-on,0)),transparent);transition:background .15s ease}",
  ".ca-callout-right{right:0}",
  ".ca-callout-left{left:0;text-align:right}",
  ".ca-callout-top{bottom:calc(100% - var(--ca-top-gutter) + var(--ca-gap));width:max-content;max-width:14rem;text-align:center;transform:translateX(-50%)}",
  ".ca-callout-bottom{top:calc(100% - var(--ca-bottom-gutter) + var(--ca-gap));width:max-content;max-width:14rem;text-align:center;transform:translateX(-50%)}",
  // A note off to one side of its point starts where its leader leaves it and reads away from the point.
  ".ca-callout.ca-callout-east{text-align:left;transform:none}",
  ".ca-callout.ca-callout-west{text-align:right;transform:translateX(-100%)}",
  `:where(${fitNotes}) .ca-callout:is(.ca-callout-east,.ca-callout-west){max-width:min(14rem,var(--ca-room));overflow-wrap:anywhere}`,
  ".ca-callout>div>:first-child{margin-top:0}",
  ".ca-callout>div>:last-child{margin-bottom:0}",
  // Too narrow for side notes: stack them under the image, drop the arrows, and letter each note and its target instead. Notes on both sides need more room than notes on one. The stacked note outranks .ca-callout-west, whose shift would push it off the image.
  stacked(`${fitNotes}:not([data-ca-notes-fit]) > :is(.cc,.ca-screenshot)`),
  `@container (max-width:28rem){${stacked(":where(.ca)")}}`,
  `@container (max-width:40rem){${stacked(".ca-left.ca-right")}}`,
  // Host pages often center a figcaption, which suits a one-line caption but not a list of notes.
  ".ca figcaption{margin-top:.75rem;text-align:start}",
  // One line, so the two images of a compare stay level.
  ".ca-heading{display:flex;gap:.5rem;align-items:center;min-width:0;height:1.5em;margin-bottom:.5rem;text-align:start}",
  ".ca-label{flex:none;font-family:var(--ca-note-font);font-size:var(--ca-label-size);font-weight:500;line-height:1}",
  ".ca-heading a{font-size:.75em;opacity:.6}",
  ".ca-notes{list-style:none;margin:.5rem 0 0;padding:0;display:grid;gap:.125rem}",
  // `>` so a list written inside a note keeps its own bullets and spacing.
  ".ca-notes>li{display:flex;gap:.625rem;align-items:baseline;margin:0;padding:.3rem .5rem;border-radius:calc(var(--_comark-radius) - 4px);scroll-margin:1rem;background:color-mix(in srgb,var(--ca-color) calc(8% * var(--ca-on,0)),transparent);transition:background .15s ease}",
  ".ca-notes>li>div>:first-child{margin-top:0}",
  ".ca-notes>li>div>:last-child{margin-bottom:0}",
  // A screenshot in a table cell is a thumbnail the size of comark-zoom's: the image alone, with a dot where each mark
  // is, since a mark drawn at this size would cover what it points at. Its heading, notes, and buttons wait for the
  // zoomed view, whose copy sits in the dialog, where none of this applies.
  ".ca-thumb,.ca-export{white-space:normal}",
  ".ca-thumb:not(.cz-dialog *){width:min(28rem,70vw);max-width:100%}",
  `${thumb}{display:inline-block;width:min(var(--comark-thumb-width,8rem),calc(var(--comark-thumb-height,4rem) * var(--ca-ratio,1.5)));margin:.125rem 0;vertical-align:middle}`,
  `${thumb} :is(.ca-heading,figcaption,.ca-callout,.ca-arrow,.ca-copy,.ca-copy-status,.ca-hide,.ca-mark>*){display:none}`,
  `${thumb} .ca-stage{--ca-pl:0px;--ca-pr:0px;--ca-pt:0px;--ca-pb:0px;padding:0;border-radius:calc(var(--_comark-radius) - 4px)}`,
  `${thumb} .ca-frame img{border-radius:calc(var(--_comark-radius) - 4px)}`,
  `${thumb}[data-ca-unsized] .ca-stage{aspect-ratio:3/2;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);place-items:center}`,
  `${thumb}[data-ca-unsized] .ca-frame img{width:auto;max-width:100%;max-height:min(var(--comark-thumb-height,4rem),calc(var(--comark-thumb-width,8rem) / 1.5))}`,
  `${thumb} .ca-mark{outline:0}`,
  `${thumb} .ca-mark::after{content:'';position:absolute;left:50%;top:50%;width:7px;height:7px;border-radius:50%;background:var(--ca-solid,var(--ca-color));box-shadow:0 0 0 1.5px var(--_comark-background);translate:-50% -50%}`,
  `@media (hover:hover) and (pointer:fine){${thumb} .ca-frame img{transition:outline-color .15s ease-out}${thumb} .ca-stage:hover img{outline-color:color-mix(in srgb,var(--_comark-foreground) 32%,transparent)}}`,
  ...linked,
].join("")}}`;
