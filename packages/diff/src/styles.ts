import { theme } from "comark-zoom/theme";
import { shikiDark } from "../../../shared/shiki.ts";

export const css = `@layer comark{${[
  theme(".cd", "status"),
  theme(".cd-pull", "status"),
  ":where(.cd,.cd-pull){--cd-red:var(--_comark-danger);--cd-green:var(--_comark-success);margin:1.5rem 0}",
  // A diff reads like a suggested change in a GitHub review, framed like shadcn/ui's Card: the file and its counts in a
  // quiet header, removed lines red, added lines green, and the words that changed within a pair of lines a shade
  // deeper. Tints are translucent and text colors are mixed with the foreground, so wherever the `--comark-*` tokens
  // turn dark, a `.dark` class included, the diff turns with them.
  ".cd{overflow:hidden;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius);background:var(--_comark-background);color:var(--_comark-foreground)}",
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
  ".cd-code [data-highlight]{background-image:linear-gradient(color-mix(in srgb,var(--_comark-foreground) 6%,transparent) 0 0)}",
  ".cd-code [data-highlight]>:first-child{box-shadow:inset 2px 0 var(--_comark-ring)}",
  // `::pull` is one disclosure, closed by default, framed like a diff. Its head reads like a diff's figcaption.
  ".cd-pull{border:1px solid var(--_comark-border);border-radius:var(--_comark-radius);background:var(--_comark-background);color:var(--_comark-foreground)}",
  ".cd-pull-head,.cd-pull-file-head{display:flex;gap:.625rem;align-items:center;list-style:none;cursor:pointer;font:.8125rem/1.25rem var(--_comark-font)}",
  ".cd-pull-head::-webkit-details-marker,.cd-pull-file-head::-webkit-details-marker{display:none}",
  ".cd-pull-head{padding:.625rem .875rem;border-radius:var(--_comark-radius);background:color-mix(in srgb,var(--_comark-accent) 50%,var(--_comark-background))}",
  ".cd-pull[open]>.cd-pull-head{border-bottom:1px solid var(--_comark-border);border-radius:var(--_comark-radius) var(--_comark-radius) 0 0}",
  ".cd-pull-head .cd-icon{margin:0}",
  ":is(.cd-pull-head,.cd-pull-file-head):focus-visible{outline:2px solid var(--_comark-ring);outline-offset:-2px}",
  // The chevron is the corner of a bordered square, as comark-details draws it: down while the pull is closed.
  ".cd-chevron{flex:none;box-sizing:border-box;width:.5rem;height:.5rem;border:solid var(--_comark-muted);border-width:0 1.5px 1.5px 0;transform-origin:67.7% 67.7%;rotate:45deg}",
  ".cd-pull[open]>.cd-pull-head>.cd-chevron{rotate:225deg}",
  ".cd-pull-body{padding:.75rem .875rem .875rem}",
  ".cd-pull-link{margin:0 0 .5rem;font:.75rem/1.25rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}",
  ".cd-pull-link a,.cd-files a{color:var(--_comark-muted);text-decoration:none}",
  ":is(.cd-pull-link,.cd-files) a:hover{color:var(--_comark-foreground);text-decoration:underline}",
  ".cd-files{margin:0 0 .25rem;padding:0;list-style:none;font:.75rem/1.5rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}",
  ".cd-files li{display:flex;gap:.75rem;margin:0;padding:0}",
  ".cd-files a{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".cd-scope{margin-top:1rem}",
  ".cd-scope-title{margin:0;font:600 .875rem/1.25rem var(--_comark-font)}",
  ".cd-scope-summary{margin:.125rem 0 0;color:var(--_comark-muted);font-size:.875rem}",
  ".cd-scope-summary>:first-child{margin-top:0}",
  ".cd-scope-summary>:last-child{margin-bottom:0}",
  // Each file is framed like a `::diff`; its chevron points right while it's closed and down when it's open.
  ".cd-pull-file{margin:.625rem 0 0;overflow:hidden;border:1px solid var(--_comark-border);border-radius:var(--_comark-radius)}",
  ".cd-pull-file-head{padding:.5rem .75rem;background:color-mix(in srgb,var(--_comark-accent) 50%,var(--_comark-background))}",
  ".cd-pull-file[open]>.cd-pull-file-head{border-bottom:1px solid var(--_comark-border)}",
  ".cd-pull-file-head>.cd-chevron{rotate:-45deg}",
  ".cd-pull-file[open]>.cd-pull-file-head>.cd-chevron{rotate:45deg}",
  ".cd-path{font:.75rem/1.25rem var(--cd-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);overflow-wrap:anywhere}",
  ".cd-status{flex:none;padding:0 .375rem;border:1px solid var(--_comark-border);border-radius:999px;color:var(--_comark-muted);font-size:.6875rem;line-height:1.125rem}",
  ".cd-note{margin:0;padding:.625rem .875rem;color:var(--_comark-muted);font-size:.8125rem}",
  // A hunk starts with git's `@@` line, quiet and blue-gray as in a review.
  ".cd-hunk{background:color-mix(in srgb,var(--_comark-ring) 8%,transparent);color:var(--_comark-muted)}",
  ".cd-hunk .cd-line::before{content:none}",
  ".cd-hunk .cd-line{padding:.125rem .75rem}",
  ".cd-pull-file .cd-code .cd-num{min-width:2.5ch}",
  "@media print{.cd-chevron{display:none}}",
  shikiDark,
].join("")}}`;
