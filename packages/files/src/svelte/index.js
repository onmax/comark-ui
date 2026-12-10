// `::files` for `@comark/svelte`. Pass `components` to it; the parse plugin comes from `comark-files`.
import Files from "./Files.svelte";
import FilesIcon from "./FilesIcon.svelte";

export { default } from "comark-files";
export { Files, FilesIcon };
export const components = { Files, FilesIcon };
