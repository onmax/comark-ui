import type { Node } from "comark";
import { describe, expect, it } from "vite-plus/test";
import { typeset } from "../src/typeset.ts";

const run = async (nodes: Node[]) => {
  const tree = { nodes, meta: {}, frontmatter: {} };
  // SAFETY: the plugin reads only the tree.
  await typeset().post!({ tree } as never);
  return tree.nodes.slice(1);
};
const image = (): Node => ["img", { src: "/a.png", width: "40", height: "30" }];
const sized: Node = [
  "img",
  { src: "/a.png", width: "40", height: "30", style: "--_ty-image-w:40;--_ty-image-h:30" },
];

describe("sizing images", () => {
  it("sizes an image at any depth, in a raw HTML pre too, without changing the tree it was given", async () => {
    const nodes: Node[] = [
      ["p", {}, "a ", image(), " b"],
      ["ul", {}, ["li", {}, ["p", {}, image()]]],
      ["pre", { $: { html: 1 } }, image()],
      image(),
    ];
    const before = structuredClone(nodes);
    expect(await run(nodes)).toEqual([
      ["p", {}, "a ", sized, " b"],
      ["ul", {}, ["li", {}, ["p", {}, sized]]],
      ["pre", { $: { html: 1 } }, sized],
      sized,
    ]);
    expect(nodes).toEqual(before);
  });

  it("returns the same nodes where nothing changed, and never reads a fence's tokens", async () => {
    const paragraph: Node = ["p", {}, "text ", ["em", {}, "more"], ["img", { src: "/a.png" }]];
    const line: Node = ["span", { class: "line" }, "const a = 1"];
    const code = new Proxy<Node[]>([line], {
      get(target, key) {
        if (key === "0") throw new Error("read a token");
        return Reflect.get(target, key);
      },
    });
    const fence = ["pre", { language: "ts" }, code] as unknown as Node;
    const out = await run([paragraph, fence]);
    expect(out[0]).toBe(paragraph);
    expect(out[1]).toBe(fence);
  });
});
