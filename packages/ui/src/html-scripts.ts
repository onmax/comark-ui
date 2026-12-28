// How a comark script starts, as built or minified: `const running = window.__comarkTabs; if (running) {
// running.users++; running.restore(); return running.stop; }`. The motion layer is a bundle that ends by calling its
// start, and the quiz only returns.
const SHARED =
  /^\(function [\w$]*\([^()]*\) ?\{\s*(?:const|let|var) ([\w$]+) ?= ?window\.(__comark\w+);\s*if ?\(\1\)\s*\{?\s*(?:return )?\1\.users\+\+[;,]\s*(?:\1\.(\w+)\(\)[;,]\s*)?(?:return )?\1\.stop\b/;
const MOTION =
  /^\(function\(\)\{[^]*function ([\w$]+)\(\)\{let ([\w$]+)=window\.__comarkMotion;if\(\2\)return \2\.users\+\+,\2\.stop;[^]*\}\1\(\)\}\)\(\);$/;
const ONCE = /^\(function [\w$]*\([^()]*\) ?\{\s*if ?\(window\.(__comark\w+)\) ?return;/;
const STARTS = /window\.(__comark\w+) ?= ?[\w${]/g;

/**
 * Does what `script` would do on a page where it already runs, and returns whether it did. Its new copy would only
 * count one more user and, for some, look for the blocks that just arrived. A script that isn't one of these, such as
 * your own, or one that sets up each new block itself, such as the calendar's, returns `false`. So does the file browser's, which starts
 * two and may find only one of them running.
 */
export function join(script: string): boolean {
  const end = /\/\*comark:(\d+)\*\/$/.exec(script);
  if (!end || end.index !== Number(end[1])) return false;
  script = script.slice(0, end.index);
  const shared = SHARED.exec(script);
  const name =
    shared?.[2] ??
    ONCE.exec(script)?.[1] ??
    (script.includes("__comarkMotion") && MOTION.test(script) ? "__comarkMotion" : undefined);
  const running = name && Reflect.get(window, name);
  if (!running) return false;
  for (const [, other] of script.matchAll(STARTS)) if (other !== name) return false;
  if ("users" in running) running.users++;
  if (shared?.[3]) running[shared[3]]();
  return true;
}

/**
 * Runs the inline scripts of HTML set as `innerHTML`, which the browser leaves inert, by putting a new element in
 * place of each. A page of many fragments would parse the same scripts for each one, so one that already runs on the
 * page is joined instead.
 */
export function runScripts(root: Element | null | undefined) {
  for (const old of root?.querySelectorAll("script") ?? []) {
    if (!old.src && !old.type && join(old.text)) continue;
    const script = document.createElement("script");
    for (const { name, value } of old.attributes) script.setAttribute(name, value);
    // HTTP CSP hides the nonce attribute on connected scripts; the property retains it.
    script.nonce = old.nonce;
    script.textContent = old.textContent;
    old.replaceWith(script);
  }
}
