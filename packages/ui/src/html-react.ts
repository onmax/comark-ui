import { createElement, type HTMLAttributes, useEffect, useRef } from "react";
import { runScripts } from "./html-scripts.ts";

/**
 * HTML that `comark-ui/html` rendered, such as a document rendered at build time, with its inline scripts running.
 * `dangerouslySetInnerHTML` leaves them inert, so blocks like zoom, carousels, and embeds would never start. It runs
 * them again after it mounts and whenever `html` changes. `tag` is the element it renders, `div` by default; use `span`
 * inside a paragraph. Other props go to that element.
 */
export function ComarkHtml({
  html,
  tag = "div",
  ...rest
}: { html: string; tag?: string } & HTMLAttributes<HTMLElement>) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => runScripts(root.current), [html, tag]);
  return createElement(tag, { ...rest, ref: root, dangerouslySetInnerHTML: { __html: html } });
}
