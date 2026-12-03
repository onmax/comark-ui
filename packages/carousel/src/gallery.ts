import type { ElementNode, Node } from "comark";
import { resolveAttributes } from "comark/render";
import { textContent } from "comark/utils";
import { text } from "../../../shared/text.ts";
import { childrenOf, isElement } from "../../../shared/nodes.ts";
import { imageOf, isContent, isPicture, readCaptions } from "../../../shared/picture.ts";
import { GALLERY_COLUMNS, galleryColumns } from "./columns.ts";
import { clip, describe, unknownProps, type Walk } from "./walk.ts";

const GALLERY_PROPS = ["columns", "id", "class"];
const INLINE = new Set(
  "a abbr b br cite code del em i img ins kbd mark q s samp small span strong sub sup time u var".split(
    " ",
  ),
);
const WHY =
  "it holds only images and their captions; caption an image with its title or the line under it.";

/**
 * Turns a `::gallery` into its cells: one `figure` per image, captioned by the line under the image or, failing that,
 * its title. The image zooms; its caption is the zoomed view's title. The renderers only draw the grid around them.
 */
export function gallery(node: ElementNode, walk: Walk) {
  const attrs = resolveAttributes(node[1], walk.data, { parseJson: true });
  const name = `gallery ${++walk.galleries}`;
  const add = (rule: `comark/carousel/${string}`, message: string) =>
    walk.issues.push({ rule, message });
  for (const prop of unknownProps(node[1], GALLERY_PROPS))
    add(
      "comark/carousel/unknown-prop",
      `${name}: \`${prop}\` isn't a prop of ::gallery, so it's ignored. Use \`columns\`.`,
    );
  const columns = galleryColumns(attrs.columns);
  if (attrs.columns !== undefined && Number(attrs.columns) !== Number(columns))
    add(
      "comark/carousel/gallery-invalid-columns",
      `${name} has columns=${text(attrs.columns)}; use ${GALLERY_COLUMNS.min} to ${GALLERY_COLUMNS.max}.`,
    );

  const drop = (what: string, why: string) =>
    add("comark/carousel/gallery-content", `${name} drops ${what} because ${why}`);
  const cells: ElementNode[] = [];
  const cellOf = (picture: ElementNode, caption: Node[]) => {
    const image = imageOf(picture);
    if (!text(image[1].alt))
      add(
        "comark/carousel/gallery-missing-alt",
        `${name}: image ${cells.length + 1} (${clip(text(image[1].src))}) has no alt text; describe it between the brackets, ![alt](${clip(text(image[1].src))}).`,
      );
    const title = text(image[1].title);
    const link = picture[0] === "a" ? text(picture[1].href) : "";
    const lines = caption.length ? caption : title ? [title] : [];
    // With both, the line is the caption and the title stays on the image as its tooltip.
    if (!caption.length && title) delete image[1].title;
    // The image is what zooms, so the zoomed view grows the photo and names it with the caption in its header; a
    // caption inside the zoomed copy would grow with the photo.
    Object.assign(image[1], { "data-zoom": "", tabindex: "0" });
    const heading = textContent(["p", {}, ...lines]).trim();
    if (heading) image[1]["data-zoom-title"] = heading;
    if (link) image[1]["data-zoom-href"] = link;
    const cell: ElementNode = ["figure", { class: "cc-cell" }, image];
    if (lines.length) cell.push(["figcaption", {}, ...lines]);
    cells.push(cell);
  };

  // Comark drops the paragraph around a component's only paragraph, so its inline content arrives bare.
  const blocks: Node[] = [];
  let run: Node[] = [];
  const flush = () => {
    if (run.some(isContent)) blocks.push(["p", {}, ...run]);
    run = [];
  };
  for (const child of childrenOf(node)) {
    if (!isElement(child) || INLINE.has(child[0])) run.push(child);
    else {
      flush();
      blocks.push(child);
    }
  }
  flush();

  for (const child of blocks.filter(isContent)) {
    if (isElement(child) && child[0] === "p") {
      const { pictures, stray } = readCaptions(childrenOf(child));
      // A line that belongs to no picture is named by its text, which is all the author sees of it.
      for (const line of stray) drop(describe(textContent(["p", {}, ...line]).trim()), WHY);
      for (const { picture, caption } of pictures) cellOf(picture, caption);
    } else if (isElement(child) && child[0] === "figure" && isPicture(childrenOf(child)[0])) {
      // comark-figure ran first: its figure is the cell, with its figcaption as the caption.
      const [picture, caption] = childrenOf(child);
      if (isPicture(picture))
        cellOf(
          picture,
          isElement(caption) && caption[0] === "figcaption" ? childrenOf(caption) : [],
        );
    } else drop(describe(child), WHY);
  }
  if (!cells.length)
    add(
      "comark/carousel/gallery-empty",
      `${name} has no images; put images inside it, or remove it.`,
    );
  node[1] = { columns };
  node.splice(2, node.length - 2, ...cells);
}
