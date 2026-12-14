import type { ComarkParsePostState, ElementNode } from "comark";

const raster = "data:image/png;base64,iVBORw0KGgo=";
const svg = /^data:image\/svg\+xml[;,]/i;

/** Use the parser's configured security plugin to check URLs before writing renderer-only image props. For SVGs
 * supplied by our image producers, check whether the policy allows inline images without passing it the SVG bytes. */
export async function allowedImages(
  state: ComarkParsePostState,
  images: Iterable<string>,
  tag: "img" | "span" = "img",
) {
  const check = state.options.plugins?.find((plugin) => plugin.name === "security")?.post;
  const unique = [...new Set(images)];
  if (!check || !unique.length) return new Map(unique.map((image) => [image, image]));
  const probes = new Map<string, ElementNode>();
  for (const image of unique) {
    const url = svg.test(image) ? raster : image;
    if (!probes.has(url)) probes.set(url, [tag, { src: url }]);
  }
  const tree = { frontmatter: {}, meta: {}, nodes: [...probes.values()] };
  await check({ ...state, tree, reusableNodes: undefined });
  const retained = new Set(tree.nodes);
  const checked = (url: string) => {
    const node = probes.get(url);
    return node && retained.has(node) && typeof node[1].src === "string" ? node[1].src : undefined;
  };
  return new Map(
    unique.flatMap((image) => {
      if (svg.test(image)) return checked(raster) === raster ? [[image, image]] : [];
      const url = checked(image);
      return url ? [[image, url]] : [];
    }),
  );
}

/** Resolve the images for this parse without modifying a resolver's shared cache. */
export async function resolveImages<T extends { image: string } | { problem: string }>(
  state: ComarkParsePostState,
  resolver: { resolve(names: string[]): Promise<Map<string, T>> },
  names: string[],
): Promise<Map<string, T>> {
  const resolved = await resolver.resolve(names);
  const allowed = await allowedImages(
    state,
    [...resolved.values()].flatMap((value) => ("image" in value ? [value.image] : [])),
    "span",
  );
  const images = new Map<string, T>();
  for (const [name, value] of resolved) {
    if (!("image" in value)) images.set(name, value);
    else {
      const image = allowed.get(value.image);
      if (image) images.set(name, image === value.image ? value : { ...value, image });
    }
  }
  return images;
}
