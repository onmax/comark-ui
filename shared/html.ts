import { escapeHtml } from "comark/utils";
import { rawText } from "./text.ts";

/** A value as the inside of a double-quoted HTML attribute. */
export const attr = (value: unknown): string => escapeHtml(rawText(value), { '"': "&quot;" });

const lineBreak = /\r\n?|\n/g;
// What can hide a line break or a quote in code: comments, strings, regex literals, and the `{`, `}` and backtick that
// open and close template literals. A `/` is a regex literal only where an expression can start, never after a value.
const codeToken =
  /\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n\r]|\\[\s\S])*"|'(?:[^'\\\n\r]|\\[\s\S])*'|[`{}/]|\r\n?|\n/g;
const regexLiteral = /\/(?:[^/\\\n\r[]|\\.|\[(?:[^\]\\\n\r]|\\.)*\])+\/[a-z]*/y;
const beforeExpression =
  /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|void|delete|throw|new|in|of|else|do))\s*$/;
const templateToken = /\\(?:\r\n?|[\s\S])|\$\{|`|\r\n?|\n/g;

/** Keep script bodies invariant when Comark indents their native HTML ancestors.
 * The formatter indents every line after an LF, which would change a template literal's text. A line break between
 * tokens becomes U+2028, a JavaScript line terminator the formatter skips, so line comments and automatic semicolon
 * insertion keep working. Inside a template literal it becomes `\n`: a minified build writes `"\n"` as a template with
 * a real line break, and U+2028 there would change the string.
 */
export function inlineScript(source: string): string {
  let body = "";
  let at = 0;
  let depth = 0;
  let inTemplate = false;
  // The brace depth at each `${` the scan is inside, innermost last.
  const holes: number[] = [];
  while (at < source.length) {
    const token = inTemplate ? templateToken : codeToken;
    token.lastIndex = at;
    const found = token.exec(source);
    if (!found) break;
    const [text] = found;
    body += source.slice(at, found.index);
    at = found.index + text.length;
    if (inTemplate) {
      if (text === "`" || text === "${") {
        inTemplate = false;
        if (text === "${") holes.push(depth);
        body += text;
      } else if (text.startsWith("\\")) {
        // U+2028 continues a line like a break does, so the string stays as it was.
        body += text.replace(lineBreak, "\u2028");
      } else {
        body += "\\n";
      }
    } else if (text === "`") {
      inTemplate = true;
      body += text;
    } else if (text === "{") {
      depth++;
      body += text;
    } else if (text === "}") {
      if (holes.at(-1) === depth) {
        holes.pop();
        inTemplate = true;
      } else {
        depth--;
      }
      body += text;
    } else if (text === "/") {
      regexLiteral.lastIndex = found.index;
      const regex = beforeExpression.test(source.slice(Math.max(0, found.index - 12), found.index))
        ? regexLiteral.exec(source)
        : null;
      if (regex) at = found.index + regex[0].length;
      body += regex ? regex[0] : text;
    } else {
      body += text.replace(lineBreak, "\u2028");
    }
  }
  body += source.slice(at);
  // ComarkHtml can skip a running script only when the host kept it as a standalone script.
  return `${body}/*comark:${body.length}*/`;
}

/**
 * Markup a document carries once, such as a block's styles or script: the function it returns gives `markup` the first
 * time a render calls it and an empty string after. Each render gets a fresh `state.context`, which is what it keys on.
 */
export function once(markup: string): (state: { context: object }) => string {
  const seen = new WeakSet<object>();
  return ({ context }) => {
    if (seen.has(context)) return "";
    seen.add(context);
    return markup;
  };
}
