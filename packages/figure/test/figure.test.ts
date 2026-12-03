import { createHtmlRenderer } from "@comark/html";
import { createMarkdownParser, parseMarkdown, type ComarkPlugin, type ParserOptions } from "comark";
import { describe, expect, it } from "vite-plus/test";
import zoom from "../../zoom/src/index.ts";
import { html } from "../../github/src/raw-html.ts";
import xref from "../../xref/src/index.ts";
import figure, { type FigureOptions } from "../src/index.ts";

// The renderer indents blocks; the tests compare the markup alone.
const flat = (html: string) => html.replace(/\s*\n\s*/g, "");
const render = async (
  markdown: string,
  options: FigureOptions = {},
  parser: ParserOptions = {},
  plugins: ComarkPlugin[] = [figure(options)],
) => flat(await createHtmlRenderer({ ...parser, plugins })(markdown));
const captioned = (caption: string, image = '<img src="duck.png" alt="A duck">') =>
  `<figure>${image}<figcaption>${caption}</figcaption></figure>`;

describe("comark-figure", () => {
  it("captions an image alone in its paragraph with its title, and keeps the alt text", async () => {
    expect(await render('![A duck](duck.png "The office duck, on call")')).toBe(
      captioned("The office duck, on call"),
    );
  });

  it("leaves an image with no title, or in a sentence, as it was", async () => {
    expect(await render("![A duck](duck.png)")).toBe('<p><img src="duck.png" alt="A duck"></p>');
    expect(await render('Meet ![A duck](duck.png "Duck")')).toBe(
      '<p>Meet <img src="duck.png" title="Duck" alt="A duck"></p>',
    );
    expect(await render('![A duck](duck.png "Duck")\nOn call.')).toBe(
      '<p><img src="duck.png" title="Duck" alt="A duck">\nOn call.</p>'.replace("\n", ""),
    );
  });

  it("captions a linked image and keeps the link around the image only", async () => {
    expect(await render('[![A duck](duck.png "Duck")](https://duck.dev)')).toBe(
      captioned("Duck", '<a href="https://duck.dev"><img src="duck.png" alt="A duck"></a>'),
    );
  });

  it("captions images in lists, quotes, and components, where Comark drops the paragraph", async () => {
    expect(await render('- ![A duck](duck.png "Duck")')).toBe(
      `<ul><li>${captioned("Duck")}</li></ul>`,
    );
    expect(await render('> ![A duck](duck.png "Duck")')).toBe(
      `<blockquote>${captioned("Duck")}</blockquote>`,
    );
    expect(await render('::note\n![A duck](duck.png "Duck")\n\nOn call.\n::')).toBe(
      `<note>${captioned("Duck")}<p>On call.</p></note>`,
    );
  });

  it("keeps attributes on the image", async () => {
    expect(await render('![A duck](duck.png "Duck"){width=300}')).toBe(
      captioned("Duck", '<img src="duck.png" alt="A duck" width="300">'),
    );
  });

  it("lifts every image alone in its paragraph out of the p with unwrap", async () => {
    expect(await render("![A duck](duck.png)\n\nText ![B](b.png)", { unwrap: true })).toBe(
      '<img src="duck.png" alt="A duck"><p>Text <img src="b.png" alt="B"></p>',
    );
    expect(await render('![A duck](duck.png "Duck")', { unwrap: true })).toBe(captioned("Duck"));
  });

  it("works with comark-zoom in either order, and the image still zooms", async () => {
    const zoomed = captioned("Duck", '<img src="duck.png" alt="A duck" data-zoom="" tabindex="0">');
    for (const plugins of [
      [figure(), zoom()],
      [zoom(), figure()],
    ])
      expect(await render('![A duck](duck.png "Duck")', {}, {}, plugins)).toBe(
        `${zoomed}<zoom-runtime></zoom-runtime>`,
      );
  });

  it("works without Comark's default plugins, and while streaming", async () => {
    expect(await render('![A duck](duck.png "Duck")', {}, { registerDefaultPlugins: false })).toBe(
      captioned("Duck"),
    );
    const parse = createMarkdownParser({ plugins: [figure()] });
    const partial = await parse('![A duck](duck.png "Du', { streaming: true });
    expect(JSON.stringify(partial.nodes)).not.toContain("figure");
    const done = await parse('![A duck](duck.png "Duck")', { streaming: true });
    expect(done.nodes).toMatchObject([
      ["figure", {}, ["img", { src: "duck.png", alt: "A duck" }], ["figcaption", {}, "Duck"]],
    ]);
  });

  it("closes what a stream leaves open in the paragraphs around a figure", async () => {
    expect(await render('![A duck](duck.png "Duck")\n\nOn **call')).toBe(
      `${captioned("Duck")}<p>On <strong>call</strong></p>`,
    );
  });

  it("keeps the AST to plain figure, img, and figcaption nodes", async () => {
    const { nodes, meta } = await parseMarkdown('![A duck](duck.png "Duck")', {
      plugins: [figure()],
    });
    expect(nodes).toEqual([
      ["figure", {}, ["img", { src: "duck.png", alt: "A duck" }], ["figcaption", {}, "Duck"]],
    ]);
    expect(meta.issues).toBeUndefined();
  });

  describe("lineCaptions", () => {
    const on = { lineCaptions: true };

    it("captions an image with the line under it, and leaves the paragraph alone by default", async () => {
      const source = "![A duck](duck.png)\n**On call.** Gerald, [Tuesday](/tue) and `ssh`";
      expect(await render(source, on)).toBe(
        captioned(
          '<strong>On call.</strong> Gerald, <a href="/tue">Tuesday</a> and <code>ssh</code>',
        ),
      );
      expect(await render(source)).toContain("<p>");
      expect(await render(source)).not.toContain("<figure>");
    });

    it("reads a hard break, a linked image, and a caption of several lines", async () => {
      expect(await render("![A duck](duck.png)  \nOn call.", on)).toBe(captioned("On call."));
      expect(await render("[![A duck](duck.png)](https://duck.dev)\nOn call.\nAll week.", on)).toBe(
        captioned(
          "On call. All week.",
          '<a href="https://duck.dev"><img src="duck.png" alt="A duck"></a>',
        ),
      );
    });

    it("keeps the title as the image's tooltip when a line is the caption too", async () => {
      expect(await render('![A duck](duck.png "Gerald")\nOn call.', on)).toBe(
        captioned("On call.", '<img src="duck.png" title="Gerald" alt="A duck">'),
      );
      // A title alone still becomes the caption.
      expect(await render('![A duck](duck.png "Gerald")', on)).toBe(captioned("Gerald"));
    });

    it("leaves paragraphs that aren't one image and its line alone", async () => {
      for (const source of [
        "![A duck](duck.png)\n![B](b.png)\nTwo images.",
        "Intro\n![A duck](duck.png)\nOn call.",
        "![A duck](duck.png) on call.",
        "![A duck](duck.png)\nOn ![B](b.png) call.",
        "![A duck](duck.png)\nOn *[![B](b.png)](/bird)* call.",
      ])
        expect(await render(source, on), source).toMatch(/^<p>/);
    });

    it("keeps spaces between inline elements in paragraphs, lists, and quotes", async () => {
      for (const prefix of ["", "- ", "> "]) {
        const source = `${prefix}![A duck](duck.png)\n${prefix === "- " ? "  " : prefix}**A** **duck**.`;
        expect(await render(source, on)).toContain(
          captioned("<strong>A</strong> <strong>duck</strong>."),
        );
      }
    });

    it("numbers line-captioned figures when figure runs before xref", async () => {
      const source = "See :ref{#fig-duck}.\n\n![A duck](duck.png){#fig-duck}\n**On call.** A duck.";
      const plugins = [figure(on), xref()];
      expect((await parseMarkdown(source, { plugins })).meta.issues).toEqual([]);
      const html = await render(source, {}, {}, plugins);
      expect(html).toContain('<a href="#fig-duck" class="cxr-ref">Figure 1</a>');
      expect(html).toContain(
        '<figure id="fig-duck" class="cxr"><img src="duck.png" alt="A duck"><figcaption><span class="cxr-label">Figure 1:</span> <strong>On call.</strong> A duck.</figcaption></figure>',
      );
    });

    it("captions in lists and quotes, and keeps unwrap for the rest", async () => {
      expect(await render("- ![A duck](duck.png)\n  On call.", on)).toContain(
        `<figure><img src="duck.png" alt="A duck"><figcaption>On call.</figcaption></figure>`,
      );
      expect(
        await render("![A duck](duck.png)\nOn call.\n\n![B](b.png)", { ...on, unwrap: true }),
      ).toBe(`${captioned("On call.")}<img src="b.png" alt="B">`);
    });

    it("keeps comark-zoom's marks on the image in either order", async () => {
      for (const plugins of [
        [figure(on), zoom()],
        [zoom(), figure(on)],
      ])
        expect(await render("![A duck](duck.png)\nOn call.", {}, {}, plugins)).toBe(
          `${captioned("On call.", '<img src="duck.png" alt="A duck" data-zoom="" tabindex="0">')}<zoom-runtime></zoom-runtime>`,
        );
    });
  });

  it("leaves raw HTML images and their subtrees unchanged", async () => {
    expect(
      await render('<p><img src="duck.png" title="Raw caption"></p>', {}, {}, [html(), figure()]),
    ).toBe('<p><img src="duck.png" title="Raw caption"></p>');
  });
});
