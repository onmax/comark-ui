import type { Component, Snippet } from "svelte";

export { default } from "comark-files";
export type { FilesMeta, FilesOptions } from "comark-files";

export declare const Files: Component<{
  uid?: string;
  count?: string | number;
  title?: string;
  children?: Snippet;
}>;
export declare const FilesIcon: Component<{
  image?: string;
  ratio?: string | number;
  mask?: string | boolean;
}>;
export declare const components: { Files: typeof Files; FilesIcon: typeof FilesIcon };
