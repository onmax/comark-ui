const ROOT = "data-comark-typeset-root";

const sheets = new WeakMap<Document, CSSStyleSheet>();
const claims = new WeakMap<Element, number>();

/**
 * Hands a mounted document's typeset styles to one stylesheet that every document of its page or shadow root shares.
 * A page that holds many documents, such as a chat, otherwise carries one 28 kB `<style>` for each, and Chromium
 * matches every element against all of them. The document's `<style>` stays until now, so a server render and the
 * first paint are styled without a script; here its parent is marked as the scope root and the `<style>` is emptied.
 * Returns what to call when the document unmounts.
 */
export function shareTypeset(style: HTMLStyleElement): () => void {
  const parent = style.parentElement;
  // SAFETY: a mounted style is connected, so its root node is the document or a shadow root.
  const root = style.getRootNode() as Document | ShadowRoot;
  const view = style.ownerDocument.defaultView;
  if (!parent || !view || !root.adoptedStyleSheets) return () => {};
  let sheet = sheets.get(style.ownerDocument);
  if (!sheet) {
    sheet = new view.CSSStyleSheet();
    sheet.replaceSync(style.textContent.replace("@scope{", `@scope ([${ROOT}]){`));
    sheets.set(style.ownerDocument, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets.push(sheet);
  claims.set(parent, (claims.get(parent) ?? 0) + 1);
  parent.setAttribute(ROOT, "");
  style.textContent = "";
  return () => {
    const left = claims.get(parent)! - 1;
    claims.set(parent, left);
    if (!left) parent.removeAttribute(ROOT);
  };
}
