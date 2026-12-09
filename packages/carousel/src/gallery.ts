import type { ElementNode, Node } from "comark";
import { textContent } from "comark/utils";
import { text, clip } from "../../../shared/text.ts";
import { childrenOf, isContent, isElement } from "../../../shared/nodes.ts";
import { imageOf, isPicture, readCaptions } from "../../../shared/picture.ts";
import { GALLERY_COLUMNS, parseGalleryColumns } from "./columns.ts";
import { describe, unknownProps, type Walk } from "./walk.ts";
import { propsOf } from "../../../shared/props.ts";

const off = (value: unknown) => value === false || value === "false";

/**
 * Takes an image's own `{zoom=false}` (or `data-zoom=false`) and `{link}`, which this plugin reads to decide what zooms
 * in a carousel or gallery; comark-zoom leaves them on the image in either plugin order. Removes them so neither
 * renders as an attribute.
 */
export function ownZoom(image: ElementNode) {
  const [, attrs] = image;
  const hand = attrs[":data-zoom"] ?? attrs["data-zoom"];
  const own = { off: off(attrs.zoom) || off(hand), link: text(attrs.link) };
  // An image zoomed by hand links its zoomed view's header there, as comark-zoom does outside a carousel.
  if (hand !== undefined && !own.off && own.link) attrs["data-zoom-href"] = own.link;
  delete attrs.zoom;
  delete attrs.link;
  if (own.off) {
    delete attrs["data-zoom"];
    delete attrs[":data-zoom"];
  }
  return own;
}

const GALLERY_PROPS = ["columns", "id", "class"];
const WHY =
  "it holds only images and their captions; caption an image with its title or the line under it.";

/**
 * Turns a `::gallery` into its cells: one `figure` per image, captioned by the line under the image or, failing that,
 * its title. The image zooms; its caption is the zoomed view's title. The renderers only draw the grid around them.
 */
export function gallery(node: ElementNode, walk: Walk) {
  const attrs = propsOf(node, walk.data);
  const name = `gallery ${++walk.galleries}`;
  const add = (rule: `comark/carousel/${string}`, message: string) =>
    walk.issues.push({ rule, message });
  for (const prop of unknownProps(node[1], GALLERY_PROPS))
    add(
      "comark/carousel/unknown-prop",
      `${name}: \`${prop}\` isn't a prop of ::gallery, so it's ignored. Use \`columns\`.`,
    );
  const columns = parseGalleryColumns(attrs.columns);
  if (attrs.columns !== undefined && columns === undefined)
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
    const own = ownZoom(image);
    const title = text(image[1].title);
    const link = picture[0] === "a" ? text(picture[1].href) : own.link;
    const lines = caption.length ? caption : title ? [title] : [];
    // With both, the line is the caption and the title stays on the image as its tooltip.
    if (!caption.length && title) delete image[1].title;
    // The image is what zooms, so the zoomed view grows the photo and names it with the caption in its header; a
    // caption inside the zoomed copy would grow with the photo.
    if (!own.off) {
      Object.assign(image[1], { "data-zoom": "", tabindex: "0" });
      const heading = textContent(["p", {}, ...lines]).trim();
      if (heading) Object.assign(image[1], { "data-zoom-title": heading, "data-zoom-caption": "" });
      if (link) image[1]["data-zoom-href"] = link;
    }
    const cell: ElementNode = ["figure", { class: "cc-cell" }, image];
    if (lines.length) cell.push(["figcaption", {}, ...lines]);
    cells.push(cell);
  };

  for (const child of childrenOf(node).filter(isContent)) {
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
    } else if (isPicture(child)) cellOf(child, []);
    else drop(describe(child), WHY);
  }
  if (!cells.length)
    add(
      "comark/carousel/gallery-empty",
      `${name} has no images; put images inside it, or remove it.`,
    );
  node[1] = { columns: String(columns ?? GALLERY_COLUMNS.default) };
  node.splice(2, node.length - 2, ...cells);
}
