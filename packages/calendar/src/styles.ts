import { theme } from "comark-zoom/theme";

export const css = `@layer comark {
${theme(".ccal", "status")}
.ccal{container:ccal/inline-size;--ccal-line:1px solid var(--_comark-border);--ccal-paper:var(--_comark-background);--ccal-ink:var(--_comark-foreground);--ccal-soft:var(--_comark-accent);color:var(--ccal-ink);font:400 .875rem/1.45 var(--_comark-font);overflow-wrap:anywhere}
.ccal-layout,.ccal-pane,.ccal-day,.ccal-info{display:grid;min-width:0;grid-template-columns:minmax(0,1fr)}
.ccal-layout{align-items:start;gap:1.25rem}
.ccal-pane{position:relative;gap:.75rem}
.ccal-bar,.ccal-heading,.ccal-controls,.ccal-date,.ccal-stamp,.ccal-status,.ccal-key,.ccal-legend,.ccal-dots,.ccal-pictures{display:flex;align-items:center;gap:.4rem}
.ccal-bar{border-top:var(--ccal-line);padding:1rem 0}
.ccal-info{margin-right:auto;gap:.15rem}
.ccal-range,.ccal-name{font-size:1.15rem;letter-spacing:-.03em;font-weight:650}
.ccal-count,.ccal-event>time,.ccal-stamp,.ccal-weekday,.ccal-number,.ccal-empty,.ccal-legend{color:var(--_comark-muted);font-size:.8125rem}
.ccal-button,.ccal-date,.ccal-card{appearance:none;cursor:pointer;background:var(--ccal-paper);color:inherit;font:inherit;border:none;margin:0;padding:0;box-sizing:border-box}
.ccal-button,.ccal-card,.ccal-grid{border:var(--ccal-line);border-radius:var(--_comark-radius);box-shadow:0 1px 3px #0001}
.ccal-button{min-width:2.25rem;height:2.25rem;padding:0 .55rem;font-weight:550}
.ccal-button:not(.ccal-today){font-size:1.3rem;line-height:1}
.ccal-button:disabled{opacity:.4;cursor:default}
.ccal-card:hover,.ccal-button:enabled:hover,.ccal-date:hover{background:var(--ccal-soft)}
:is(.ccal-card,.ccal-button,.ccal-date):focus-visible{outline:2px solid var(--_comark-info);outline-offset:-3px}
.ccal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));overflow:hidden}
.ccal-day{grid-template-rows:auto 1fr}
.ccal-day+.ccal-day{border-left:var(--ccal-line)}
.ccal-date{padding:.65rem .45rem;border-bottom:var(--ccal-line);gap:.2rem}
.ccal-weekday,.ccal-event>time::first-letter{text-transform:capitalize}
.ccal-number,.ccal-status{background:var(--ccal-soft);border-radius:1rem;font-size:.75rem;padding:.1rem .35rem}
.ccal-daynum{display:grid;place-items:center;margin-left:auto;min-width:1.8rem;height:1.8rem;font-weight:600;font-size:1rem}
.ccal-date[aria-current] .ccal-daynum{background:var(--ccal-ink);color:var(--ccal-paper);border-radius:50%}
.ccal-stack{background:color-mix(in srgb,var(--ccal-soft) 45%,var(--ccal-paper));padding:.55rem .35rem;overflow:auto;max-height:min(65vh,36rem);min-height:17rem;scrollbar-width:thin}
.ccal-stack:has(.ccal-empty){text-align:center;background:repeating-linear-gradient(130deg,transparent 0 8px,var(--ccal-soft) 8px 9px)}
.ccal-empty{display:block;margin:1rem 0}
.ccal-card{display:grid;width:100%;text-align:left;gap:.35rem;padding:.55rem .45rem;line-height:1.3}
.ccal-card+.ccal-card{margin-top:.55rem}
.ccal-card[aria-pressed=true]{background:var(--ccal-soft);border-color:color-mix(in srgb,var(--ccal-ink) 50%,var(--ccal-paper))}
.ccal-title{font-weight:550}
.ccal-pictures{gap:2px;overflow:hidden;border-radius:.375rem}
.ccal-pictures>.ccal-thumb{display:block;flex:1;min-width:0;width:100%;height:2.2rem;object-fit:cover;pointer-events:none;margin:0}
.ccal-legend{flex-wrap:wrap;justify-content:end;gap:.5rem 1.25rem;margin-top:1rem}
.ccal-dot{flex:none;width:.48rem;height:.48rem;border-radius:50%;background:var(--_comark-muted)}
.ccal-dot[data-tone=success]{background:var(--_comark-success)}
.ccal-dot[data-tone=info]{background:var(--_comark-info)}
.ccal-dot[data-tone=warning]{background:var(--_comark-warning)}
.ccal-dot[data-tone=idea]{background:#9082c1}
.ccal-event{border:var(--ccal-line);border-radius:var(--_comark-radius);padding:1rem;min-width:0}
.ccal-event>time{display:block;margin:.4rem 0 1rem}
.ccal-event>:last-child,.ccal-footer>:last-child{margin-bottom:0}
.ccal-heading{min-height:2.25rem;flex-wrap:wrap;gap:.5rem}
.ccal-controls~.ccal-event>.ccal-heading{padding-right:5.25rem}
.ccal-controls{position:absolute;top:1rem;right:1rem}
.ccal-controls[hidden],.ccal-event[hidden],.ccal-dots{display:none}
.ccal-announce{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.ccal-footer{margin-top:1rem}
@container ccal (min-width:68rem){.ccal-layout{grid-template-columns:minmax(0,1.76fr) minmax(0,1fr)}}
@container ccal (max-width:43rem){
.ccal-grid{grid-template-rows:auto auto}
.ccal-day{display:contents}
.ccal-date{grid-row:1;flex-direction:column;justify-content:start;padding:.5rem 0}
.ccal-date[aria-pressed=true]{background:var(--ccal-soft);box-shadow:inset 0 -2px var(--ccal-ink)}
.ccal-daynum{margin:0}
.ccal-number,.ccal-day:has(.ccal-date[aria-pressed=false])>.ccal-stack{display:none}
.ccal-dots{display:flex;height:.5rem;gap:.15rem}
.ccal-dots>.ccal-dot{width:.35rem;height:.35rem}
.ccal-stack{grid-area:2/1/3/-1;min-height:0;max-height:14rem;padding:.5rem}
.ccal-card{display:flex;align-items:center;gap:.65rem;padding:.75rem}
.ccal-pictures{margin-left:auto;width:4rem;flex:none}
.ccal-stamp{flex:none}
.ccal-legend{justify-content:start;font-size:.75rem;gap:.4rem .8rem}
.ccal-range{font-size:1rem}
.ccal-event{padding:.75rem}
.ccal-button{height:2.65rem;min-width:2.65rem}
.ccal-controls{top:.75rem;right:.75rem}
.ccal-controls~.ccal-event>.ccal-heading{padding-right:6.25rem;min-height:2.65rem}
}
@media print{
.ccal-bar,.ccal-board,.ccal-controls{display:none}
.ccal-layout{display:block}
.ccal-event[hidden]{display:block}
}
}`;
