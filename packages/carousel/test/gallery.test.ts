import { createHtmlRenderer } from "@comark/html";
import { parseMarkdown } from "comark";
import zoom, { components as zoomComponents } from "comark-zoom/html";
import { describe, expect, it } from "vite-plus/test";
import figure from "../../figure/src/index.ts";
import carousel, { components } from "../src/html.ts";

const render = (markdown: string, plugins = [carousel(), zoom()]) =>
  createHtmlRenderer({ plugins, components: { ...components, ...zoomComponents } })(markdown);
const flat = (html: string) => html.replace(/\s*\n\s*/g, "");
// The markup of one render, without the inlined styles and scripts.
const body = async (markdown: string) =>
  flat(await render(markdown)).replace(/<(style|script)[^>]*>.*?<\/\1>/gs, "");
const parse = (markdown: string) => parseMarkdown(markdown, { plugins: [carousel()] });
const issues = async (markdown: string) => (await parse(markdown)).meta.issues;
// The image is the zoom item, named in the zoomed view by its caption's text.
const zooms = (title = "", href = "") =>
  ` data-zoom="" tabindex="0"${title && ` data-zoom-title="${title}" data-zoom-caption=""`}${href && ` data-zoom-href="${href}"`}>`;
const cell = (image: string, caption = "", title = caption, href = "") =>
  `<figure class="cc-cell">${image.replace(/>$/, zooms(title, href))}${caption && `<figcaption>${caption}</figcaption>`}</figure>`;
const gallery = (cells: string, columns = 3) =>
  `<div class="cc-gallery" data-gallery-columns="${columns}" data-zoom-gallery role="group" aria-label="Gallery">${cells}</div>`;

describe("::gallery", () => {
  it("keeps inline components and their spacing even with only one paragraph", async () => {
    const photo = '![Duck](duck.png)\n:icon{name="lucide:bird"} **A** **duck**.';
    for (const tail of ["", "\n\n![Goose](goose.png)", "\n\n:::icon\nNot a caption.\n:::"]) {
      const source = `::gallery\n${photo}${tail}\n::`;
      const { meta, nodes } = await parse(source);
      expect(nodes[0]?.[2]?.[3]).toEqual([
        "figcaption",
        {},
        ["icon", { name: "lucide:bird" }],
        " ",
        ["strong", {}, "A"],
        " ",
        ["strong", {}, "duck"],
        ".",
      ]);
      expect(await body(source)).toContain("<strong>A</strong> <strong>duck</strong>.");
      expect(meta.issues).toHaveLength(tail.includes(":::icon") ? 1 : 0);
    }
  });
  it("makes every image a figure cell, captioned by its title", async () => {
    expect(
      await body(
        '::gallery\n![Two at a temple](a.jpg "18 Jul 2022. Wat Arun.")\n\n![A beach](b.jpg)\n::',
      ),
    ).toBe(
      gallery(
        cell('<img src="a.jpg" alt="Two at a temple">', "18 Jul 2022. Wat Arun.") +
          cell('<img src="b.jpg" alt="A beach">'),
      ),
    );
  });

  it("captions an image with the line under it, rich inline kept", async () => {
    const html = await body(
      "::gallery{columns=2}\n![Selfie](b.jpg)\n**3 Aug 2022.** Cooking [class](/c) in `Chiang Mai`.\n::",
    );
    expect(html).toBe(
      gallery(
        cell(
          '<img src="b.jpg" alt="Selfie">',
          '<strong>3 Aug 2022.</strong> Cooking <a href="/c">class</a> in <code>Chiang Mai</code>.',
          "3 Aug 2022. Cooking class in Chiang Mai.",
        ),
        2,
      ),
    );
  });

  it("reads images on consecutive lines of one paragraph, with a caption under any of them", async () => {
    const html = await body("::gallery\n![A](a.jpg)\n![B](b.jpg)\nBee\n![C](c.jpg)\n::");
    expect(html).toBe(
      gallery(
        cell('<img src="a.jpg" alt="A">') +
          cell('<img src="b.jpg" alt="B">', "Bee") +
          cell('<img src="c.jpg" alt="C">'),
      ),
    );
  });

  it("uses the line as the caption and keeps the title as the tooltip when both exist", async () => {
    expect(await body('::gallery\n![A](a.jpg "Title")\nLine\n::')).toBe(
      gallery(cell('<img src="a.jpg" title="Title" alt="A">', "Line")),
    );
  });

  it("takes the cells comark-figure made when it ran first", async () => {
    const html = flat(
      await createHtmlRenderer({
        plugins: [figure({ lineCaptions: true }), carousel()],
        components,
      })('::gallery\n![A](a.jpg "Title")\n\n![B](b.jpg)\nLine\n::'),
    ).replace(/<(style|script)[^>]*>.*?<\/\1>/gs, "");
    expect(html).toBe(
      gallery(
        cell('<img src="a.jpg" alt="A">', "Title") + cell('<img src="b.jpg" alt="B">', "Line"),
      ),
    );
  });

  it("keeps a linked image's address for the zoomed view and draws the bare image", async () => {
    const html = await body("::gallery\n[![A](a.jpg)](https://example.com/a)\n::");
    expect(html).toBe(gallery(cell('<img src="a.jpg" alt="A">', "", "", "https://example.com/a")));
  });

  it("keeps plain and linked pictures with figure unwrapping in either plugin order", async () => {
    const source = "::gallery\n![Duck](duck.png)\n\n[![Goose](goose.png)](/goose)\n::";
    const unwrap = figure({ unwrap: true });
    for (const plugins of [
      [unwrap, carousel()],
      [carousel(), unwrap],
    ]) {
      expect((await parseMarkdown(source, { plugins })).meta.issues).toEqual([]);
      const html = flat(await createHtmlRenderer({ plugins, components })(source));
      expect(html).toContain(
        gallery(
          cell('<img src="duck.png" alt="Duck">') +
            cell('<img src="goose.png" alt="Goose">', "", "", "/goose"),
        ),
      );
    }
  });

  it("defaults to three columns and accepts 2 to 6, plain or bound", async () => {
    expect(await body("::gallery\n![A](a.jpg)\n::")).toContain('data-gallery-columns="3"');
    expect(await body("::gallery{columns=5}\n![A](a.jpg)\n::")).toContain(
      'data-gallery-columns="5"',
    );
    expect(await body('::gallery{:columns="2"}\n![A](a.jpg)\n::')).toContain(
      'data-gallery-columns="2"',
    );
  });

  it("is a zoom gallery, with the zoom script and the styles once", async () => {
    const html = await render(
      "::gallery\n![A](a.jpg)\n\n![B](b.jpg)\n::\n\n::gallery\n![C](c.jpg)\n::",
    );
    // The zoom script and the carousel script, whose styles the gallery shares.
    expect(html.match(/<script>/g)).toHaveLength(2);
    expect(html.match(/<style data-comark-carousel>/g)).toHaveLength(1);
    expect(flat(html).match(/<div class="cc-gallery"[^>]* data-zoom-gallery/g)).toHaveLength(2);
  });

  it("zooms the image and not its caption, once, in either plugin order", async () => {
    for (const plugins of [
      [carousel(), zoom()],
      [zoom(), carousel()],
    ]) {
      const html = flat(await render("::gallery\n![A](a.jpg)\nBee\n::", plugins));
      expect(html).toContain(
        '<figure class="cc-cell"><img src="a.jpg" alt="A" data-zoom="" tabindex="0" data-zoom-title="Bee" data-zoom-caption=""><figcaption>Bee</figcaption></figure>',
      );
      expect(html.match(/ data-zoom=""/g)).toHaveLength(1);
    }
  });

  it("styles the grid so columns drop in a narrow container and every cell crops to one shape", async () => {
    const css = /<style data-comark-carousel>(.*?)<\/style>/s.exec(
      await render("::gallery\n![A](a.jpg)\n::"),
    )?.[1];
    expect(css).toMatch(/\.cc-gallery\{[^}]*grid-template-columns:repeat\(auto-fill,minmax\(max\(/);
    expect(css).toMatch(
      /\.cc-gallery>\.cc-cell>img\{[^}]*aspect-ratio:var\(--cc-ratio,4\/3\);[^}]*object-fit:cover/,
    );
  });

  it("works next to a carousel, which still gets its script", async () => {
    const html = await render("::gallery\n![A](a.jpg)\n::\n\n::carousel\nOne\n\nTwo\n::");
    expect(html.match(/<script>/g)).toHaveLength(2);
    expect(html.match(/<style data-comark-carousel>/g)).toHaveLength(1);
  });

  describe("issues", () => {
    it("is quiet for a clean gallery", async () => {
      expect(await issues('::gallery\n![A](a.jpg "T")\n\n![B](b.jpg)\nLine\n::')).toEqual([]);
    });

    it("reports content that is no image or caption, and drops it", async () => {
      expect(
        await issues("::gallery\nIntro text\n\n![A](a.jpg)\n\n- a list\n\n<!-- fine -->\n::"),
      ).toEqual([
        'gallery 1 drops the text "Intro text" because it holds only images and their captions; caption an image with its title or the line under it.',
        'gallery 1 drops the list "a list" because it holds only images and their captions; caption an image with its title or the line under it.',
      ]);
      expect(await body("::gallery\nIntro\n\n![A](a.jpg)\n::")).toBe(
        gallery(cell('<img src="a.jpg" alt="A">')),
      );
    });

    it("reports text on an image's own line", async () => {
      expect(await issues("::gallery\n![A](a.jpg) beside it\n::")).toEqual([
        'gallery 1 drops the text "beside it" because it holds only images and their captions; caption an image with its title or the line under it.',
      ]);
    });

    it("reports an image with no alt text, and an empty gallery", async () => {
      expect(await issues("::gallery\n![](a.jpg)\n\n![B](b.jpg)\n::")).toEqual([
        "gallery 1: image 1 (a.jpg) has no alt text; describe it between the brackets, ![alt](a.jpg).",
      ]);
      expect(await issues("::gallery\n::")).toEqual([
        "gallery 1 has no images; put images inside it, or remove it.",
      ]);
    });

    it("reports invalid columns and unknown props, and still draws the gallery", async () => {
      expect(await issues("::gallery{columns=1}\n![A](a.jpg)\n::")).toEqual([
        "gallery 1 has columns=1; use 2 to 6.",
      ]);
      expect(await issues("::gallery{cols=2}\n![A](a.jpg)\n::")).toEqual([
        "gallery 1: `cols` isn't a prop of ::gallery, so it's ignored. Use `columns`.",
      ]);
      expect(await body("::gallery{columns=9}\n![A](a.jpg)\n::")).toContain(
        'data-gallery-columns="3"',
      );
    });

    it("names each issue's rule in meta.issueRules", async () => {
      const { meta } = await parse(
        "::gallery{cols=2 columns=7}\nStray\n\n![](a.jpg)\n::\n\n::gallery\n::",
      );
      expect(meta.issues.map((issue) => meta.issueRules[issue])).toEqual([
        "comark/carousel/unknown-prop",
        "comark/carousel/gallery-invalid-columns",
        "comark/carousel/gallery-content",
        "comark/carousel/gallery-missing-alt",
        "comark/carousel/gallery-empty",
      ]);
    });

    it("diagnoses bound column values that are not numbers or numeric strings", async () => {
      for (const value of ["[4]", '{"toString":null,"valueOf":null}']) {
        const source = `::gallery{:columns='${value}'}\n![A](a.jpg)\n::`;
        const { meta } = await parse(source);
        expect(Object.values(meta.issueRules)).toEqual(["comark/carousel/gallery-invalid-columns"]);
        expect(await body(source)).toContain('data-gallery-columns="3"');
      }
    });

    it("never throws on odd content", async () => {
      for (const source of [
        "::gallery\n::",
        "::gallery\n```ts\ncode\n```\n::",
        "::gallery\n::gallery\n![A](a.jpg)\n::\n::",
        "::gallery{columns}\n![A](a.jpg)\n::",
        "::gallery\n\n\n![A](a.jpg)\n\n\n::",
      ])
        await expect(render(source), source).resolves.toBeTypeOf("string");
    });
  });
});
