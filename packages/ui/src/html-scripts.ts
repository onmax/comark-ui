/**
 * Runs the inline scripts of HTML set as `innerHTML`, which the browser leaves inert, by putting a new element in
 * place of each. Each of comark-ui's scripts starts once per page, so running one the server's HTML already ran does
 * nothing.
 */
export function runScripts(root: Element | null | undefined) {
  for (const old of root?.querySelectorAll("script") ?? []) {
    const script = document.createElement("script");
    for (const { name, value } of old.attributes) script.setAttribute(name, value);
    // HTTP CSP hides the nonce attribute on connected scripts; the property retains it.
    script.nonce = old.nonce;
    script.textContent = old.textContent;
    old.replaceWith(script);
  }
}
