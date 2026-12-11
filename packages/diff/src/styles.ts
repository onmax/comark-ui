import { dark, theme } from "comark-zoom/theme";
import { browserCss } from "../../../shared/browser.ts";
import { shikiDark } from "../../../shared/shiki.ts";

export const css = `@layer comark{${[
  theme(".cd", "status"),
  theme(".cd-pull", "status"),
  // Only the block margins: a page that marks a diff or a pull data-wide grows it with typeset's inline margins, which
  // sit in a sublayer of `comark` and would lose to any inline margin set here.
  ":where(.cd,.cd-pull){--cd-red:var(--_comark-danger);--cd-green:var(--_comark-success);margin-block:1.5rem}",
  ":where(.cd:not([data-wide])){margin-inline:0}",
  // A diff reads like a suggested change in a GitHub review, framed like shadcn/ui's Card: the file and its counts in a
  // quiet header, removed lines red, added lines green, and the words that changed within a pair of lines a shade
  // deeper. Tints are translucent and text colors are mixed with the foreground, so wherever the `--comark-*` tokens
  // turn dark, a `.dark` class included, the diff turns with them.
  ".cd{box-sizing:border-box;overflow:hidden;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius);background:var(--_comark-background);color:var(--_comark-foreground)}",
  ".cd>figcaption{display:flex;gap:.625rem;align-items:flex-start;margin:0;padding:.625rem .875rem;border-bottom:1px solid var(--_comark-border);background:color-mix(in srgb,var(--_comark-accent) 50%,var(--_comark-background));text-align:start;font:.8125rem/1.25rem var(--_comark-font)}",
  ".cd-icon{flex:none;width:1rem;height:1rem;margin:.125rem 0;color:var(--_comark-muted);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
  ".cd-label{font-weight:500}",
  ".cd-heading{display:flex;flex:1;flex-direction:column;min-width:0;overflow-wrap:anywhere}",
  ".cd-file,.cd-counts{font:.75rem/1.25rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}",
  ".cd-file{color:var(--_comark-muted)}",
  ".cd-counts{display:flex;flex:none;gap:.375rem;margin-left:auto;font-weight:500;font-variant-numeric:tabular-nums}",
  // As much of each color as keeps 4.5:1 on the header, light or dark, whichever of its two shades the system picked.
  ".cd-added,.cd-add .cd-line::before{color:color-mix(in oklab,var(--cd-green) 60%,var(--_comark-foreground))}",
  ".cd-removed,.cd-del .cd-line::before{color:color-mix(in oklab,var(--cd-red) 70%,var(--_comark-foreground))}",
  // A long line scrolls instead of wrapping, so it stays beside its number.
  ".cd-scroll{overflow-x:auto;padding:.25rem 0;scrollbar-width:thin}",
  ".cd-scroll:focus-visible{outline:2px solid var(--_comark-ring);outline-offset:-2px}",
  ".cd-code{width:100%;margin:0;border:0;border-collapse:collapse;background:none;font:.8125rem/1.375rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);tab-size:2}",
  ".cd-code td{padding:0;border:0;vertical-align:top}",
  ".cd-code .cd-num{width:1%;padding:0 .375rem 0 .75rem;color:var(--_comark-muted);text-align:right;white-space:nowrap;-webkit-user-select:none;user-select:none}",
  ".cd-num::before{content:attr(data-line)}",
  ".cd-code .cd-line{padding-right:1rem;white-space:pre}",
  // The marker also gives an empty line its height.
  ".cd-line::before{content:' ';display:inline-block;width:1.75em;text-align:center;-webkit-user-select:none;user-select:none}",
  ".cd-del .cd-line::before{content:'−'}",
  ".cd-add .cd-line::before{content:'+'}",
  ".cd-del{background:color-mix(in srgb,var(--cd-red) 10%,transparent)}",
  ".cd-add{background:color-mix(in srgb,var(--cd-green) 12%,transparent)}",
  // The numbers of a changed line sit a shade deeper, as on GitHub.
  ".cd-del .cd-num{background:color-mix(in srgb,var(--cd-red) 8%,transparent)}",
  ".cd-add .cd-num{background:color-mix(in srgb,var(--cd-green) 8%,transparent)}",
  ".cd-code :is(del,ins){color:inherit;text-decoration:none}",
  ".cd-code del{background:color-mix(in srgb,var(--cd-red) 30%,transparent)}",
  ".cd-code ins{background:color-mix(in srgb,var(--cd-green) 30%,transparent)}",
  // A highlighted line keeps its row's color under a neutral wash, with a bar on its edge.
  // The wash is an inset shadow, so it also covers a cell with a background of its own.
  ".cd-code [data-highlight]>td{box-shadow:inset 0 0 0 100vmax color-mix(in srgb,var(--_comark-foreground) 6%,transparent)}",
  ".cd-code [data-highlight]>:first-child{box-shadow:inset 2px 0 var(--_comark-ring),inset 0 0 0 100vmax color-mix(in srgb,var(--_comark-foreground) 6%,transparent)}",
  // `::pull` reads like a review guide: one quiet line, closed by default, and no frame around it once open. Each file
  // is its own card, so where one file ends and the next starts is plain; a thin bar marks a changed line.
  ".cd-pull{color:var(--_comark-foreground)}",
  // Lines are colored as pulls.review colors them: a fixed green and red, and how far each tints a row, per scheme.
  ":where(.cd-pull){--cd-green:#0dbe4e;--cd-red:#ff2e3f;--cd-line:12%;--cd-gutter:9%;--cd-word:15%}",
  dark(
    ".cd-pull",
    "--cd-green:#5ecc71;--cd-red:#ff6762;--cd-line:20%;--cd-gutter:15%;--cd-word:20%",
  ),
  ".cd-pull-head,.cd-pull-file-head{display:flex;gap:.5rem;align-items:center;list-style:none;cursor:pointer}",
  ".cd-pull-head::-webkit-details-marker,.cd-pull-file-head::-webkit-details-marker{display:none}",
  ".cd-pull-head{padding:.5rem 0;font:500 .9375rem/1.5rem var(--_comark-font)}",
  ".cd-pull-head .cd-icon{margin:0;color:color-mix(in oklab,var(--cd-green) 70%,var(--_comark-foreground))}",
  ".cd-title{flex:1;min-width:0;overflow-wrap:anywhere}",
  ".cd-meta{display:flex;flex:none;gap:.5rem;align-items:center;color:var(--_comark-muted);font:400 .8125rem/1.25rem var(--_comark-font);font-variant-numeric:tabular-nums}",
  ".cd-pull-head .cd-meta:has(.cd-pull-ref){max-width:60%;white-space:nowrap}",
  ".cd-meta .cd-counts{margin:0;font:inherit;font-weight:500}",
  ":is(.cd-pull-head,.cd-pull-file-head):focus-visible{outline:2px solid var(--_comark-ring);outline-offset:-2px;border-radius:var(--_comark-radius)}",
  // The chevron is the corner of a bordered square, as comark-details draws it: down while the pull is closed.
  ".cd-chevron{flex:none;box-sizing:border-box;width:.5rem;height:.5rem;margin:0 .25rem;border:solid var(--_comark-muted);border-width:0 1.5px 1.5px 0;transform-origin:67.7% 67.7%;rotate:45deg}",
  ".cd-pull[open]>.cd-pull-head>.cd-chevron{rotate:225deg}",
  ".cd-pull-body{container-type:inline-size;padding:.25rem 0 0}",
  ".cd-pull-ref{min-width:0;overflow:hidden;text-overflow:ellipsis;color:inherit;font-family:var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);text-decoration:none}",
  ".cd-pull-ref:hover{color:var(--_comark-foreground);text-decoration:underline}",
  // The scopes in a row of tabs, each with its counts; each one jumps to its part.
  ".cd-scopes{display:flex;margin:0 0 .25rem;overflow-x:auto;scrollbar-width:thin}",
  ".cd-scopes a{display:flex;flex:none;flex-direction:column;gap:.125rem;padding:.375rem .75rem .5rem;border-bottom:2px solid transparent;color:var(--_comark-muted);text-decoration:none;font:500 .8125rem/1.25rem var(--_comark-font)}",
  ".cd-scopes a:is(:hover,:focus-visible){border-bottom-color:var(--_comark-foreground);color:var(--_comark-foreground)}",
  ".cd-scopes .cd-meta{font-size:.75rem;line-height:1rem}",
  // A scope reads its title and summary across the top, then its tree of files and its changes, the tree in a column
  // beside the changes once the block has the room. The shared shell lays them out and, with its script, shows one file.
  ".cd-scope{padding:.75rem 0 0}",
  ".cd-scope+.cd-scope{margin-top:1rem}",
  ".cd-scope-head{max-width:48rem;margin:0 0 .75rem}",
  browserCss(".cd-pull", "13rem"),
  // Printed, every file shows, as without the script.
  "@media print{:root .cd-pull [data-browser]>*>[data-panel][data-inactive]{display:block}}",
  ".cd-scope-body{gap:.75rem}",
  "@container (min-width:42rem){.cd-scope-body{gap:1rem}.cd-tree{position:sticky;top:1rem;align-self:start}}",
  ".cd-scope-title{margin:0;font:600 .875rem/1.25rem var(--_comark-font)}",
  ".cd-scope-head>.cd-meta{margin-top:.125rem;font-size:.75rem}",
  ".cd-scope-summary{margin:.5rem 0 0;color:var(--_comark-muted);font-size:.8125rem;line-height:1.25rem}",
  ".cd-scope-summary:first-child{margin-top:0}",
  ".cd-scope-summary>*>:first-child{margin-top:0}",
  ".cd-scope-summary>*>:last-child{margin-bottom:0}",
  ".cd-tree{margin:0;font:.8125rem/1.25rem var(--_comark-font)}",
  ".cd-tree-row{display:flex;gap:.375rem;align-items:center;padding:.125rem .375rem;border-radius:calc(var(--_comark-radius) - 2px);color:var(--_comark-muted);text-decoration:none}",
  "a.cd-tree-row{color:var(--_comark-foreground)}",
  ".cd-tree-row .cd-icon{width:.875rem;height:.875rem;margin:0}",
  ".cd-tree-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:.75rem}",
  // A file's size in the tree: quiet while small, amber from M, red from L.
  ".cd-size{flex:none;min-width:1.125rem;padding:0 .1875rem;border-radius:calc(var(--_comark-radius) / 3);background:var(--_comark-accent);color:var(--_comark-muted);font:600 .5625rem/.875rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);text-align:center}",
  ".cd-size[data-size=m]{background:color-mix(in srgb,var(--_comark-warning) 16%,transparent);color:color-mix(in oklab,var(--_comark-warning) 70%,var(--_comark-foreground))}",
  ".cd-size:is([data-size=l],[data-size=xl]){background:color-mix(in srgb,var(--cd-red) 14%,transparent);color:color-mix(in oklab,var(--cd-red) 70%,var(--_comark-foreground))}",
  // A file's letter, colored by what happened to it.
  ".cd-status{flex:none;width:1ch;font:600 .6875rem/1rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);text-align:center;text-decoration:none;cursor:default}",
  ".cd-status[data-status=added]{color:color-mix(in oklab,var(--cd-green) 60%,var(--_comark-foreground))}",
  ".cd-status[data-status=deleted]{color:color-mix(in oklab,var(--cd-red) 70%,var(--_comark-foreground))}",
  ".cd-status[data-status=modified]{color:color-mix(in oklab,var(--_comark-warning) 70%,var(--_comark-foreground))}",
  ".cd-status[data-status=renamed]{color:color-mix(in oklab,var(--_comark-info) 70%,var(--_comark-foreground))}",
  // Each file is a card: its head on a soft tint, a rule, and its code; its chevron points right while it's closed. Its
  // code sits on the page itself, like the tree beside it, so the page's grain runs through it with no flat box.
  ".cd-files{display:flex;flex-direction:column;gap:.75rem;min-width:0}",
  ".cd-pull-file{min-width:0;margin:0;overflow:clip;border:1px solid var(--_comark-border);border-radius:calc(var(--_comark-radius) / 2)}",
  ".cd-pull-file-head{padding:.375rem .625rem;background:color-mix(in srgb,var(--_comark-accent) 50%,var(--_comark-background))}",
  ".cd-pull-file[open]>.cd-pull-file-head{border-bottom:1px solid var(--_comark-border)}",
  ".cd-pull-file-head>.cd-chevron{margin:0 .125rem;rotate:-45deg}",
  ".cd-pull-file[open]>.cd-pull-file-head>.cd-chevron{rotate:45deg}",
  ".cd-pull-file-head .cd-counts{font-size:.75rem}",
  ".cd-path{flex:1;min-width:0;font:.75rem/1.25rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);overflow-wrap:anywhere}",
  ".cd-from{color:var(--_comark-muted)}",
  ".cd-dir{color:var(--_comark-muted)}",
  ".cd-name{font-weight:600}",
  ".cd-note{margin:0;padding:.625rem .75rem;color:var(--_comark-muted);font-size:.8125rem}",
  ".cd-pull-file .cd-scroll{padding:0}",
  // One column of numbers with signs, and a bar on the changed side of it.
  ".cd-pull-file .cd-line::before{content:none}",
  ".cd-pull-file .cd-code .cd-line{padding-left:.75rem}",
  ".cd-pull-file .cd-code .cd-num{min-width:3ch;background:none}",
  ".cd-sign{display:inline-block;width:2ch;text-align:right}",
  ".cd-pull-file .cd-add .cd-line{background:color-mix(in lab,var(--_comark-background),var(--cd-green) var(--cd-line))}",
  ".cd-pull-file .cd-del .cd-line{background:color-mix(in lab,var(--_comark-background),var(--cd-red) var(--cd-line))}",
  ".cd-pull-file :is(.cd-add,.cd-del) .cd-num{color:var(--_comark-foreground)}",
  ".cd-pull-file .cd-add .cd-num{background:linear-gradient(var(--cd-green) 0 0) 0 0/4px 100% no-repeat,color-mix(in lab,var(--_comark-background),var(--cd-green) var(--cd-gutter))}",
  ".cd-pull-file .cd-del .cd-num{background:linear-gradient(transparent 50%,var(--cd-red) 50%) 0 0/4px 2px repeat-y,color-mix(in lab,var(--_comark-background),var(--cd-red) var(--cd-gutter))}",
  ".cd-pull-file .cd-code :is(del,ins){border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone}",
  ".cd-pull-file .cd-code ins{background:color-mix(in srgb,var(--cd-green) var(--cd-word),transparent)}",
  ".cd-pull-file .cd-code del{background:color-mix(in srgb,var(--cd-red) var(--cd-word),transparent)}",
  // A hunk starts with the function git names, quiet, where the lines between two hunks are left out.
  ".cd-hunk{color:var(--_comark-muted)}",
  ".cd-hunk td{padding-top:.25rem;padding-bottom:.25rem;background:color-mix(in srgb,var(--_comark-accent) 60%,transparent)}",
  ".cd-hunk .cd-num::before{content:'⋯'}",
  ".cd-eof{display:inline-block;width:1em;height:1em;margin-left:.5ch;vertical-align:-.125em;color:var(--_comark-muted);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
  "@media print{.cd-chevron{display:none}}",
  shikiDark,
].join("")}}`;
