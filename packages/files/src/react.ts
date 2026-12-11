import { Icon } from "comark-icon/react";
import { createElement, type ReactNode, useEffect } from "react";
import { css, start } from "./client.ts";

export { default } from "./index.ts";

type FilesProps = { uid?: string; count?: string | number; title?: string; children?: ReactNode };

/** `::files` for `@comark/react`. */
export function Files({ uid, children }: FilesProps) {
  useEffect(() => start(css), []);
  return createElement(
    "div",
    {
      className: "cfs",
      id: uid,
      "data-comark-mounts": "",
      "data-comark-frame": "",
      "data-wide": "",
    },
    children,
  );
}

type FilesIconProps = { src?: string; ratio?: string | number; mask?: string | boolean };

/** A file or folder's icon in the tree, for `@comark/react`. */
export function FilesIcon({ src, ratio, mask }: FilesIconProps) {
  return createElement(Icon, { src, ratio, mask });
}

/** Pass these as `components` to `@comark/react`. */
export const components = { Files, FilesIcon };
