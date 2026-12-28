// The Shiki that docs/example-plugins.ts loads for an example with code, in a module of its own so a bundler splits it.
import shiki from "@comark/plugin-shiki";
import dark from "shiki/themes/github-dark-default.mjs";
import light from "shiki/themes/github-light-high-contrast.mjs";

export default shiki({ themes: { light, dark } });
