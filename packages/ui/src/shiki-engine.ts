// Keep the core and its regex engine in one chunk for the first supported fence.
export { createHighlighterCore } from "shiki/core";
export { createJavaScriptRegexEngine } from "shiki/engine/javascript";
