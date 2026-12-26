import { renderHtmlFromDocument } from "@comark/html";
import { createMarkdownParser, parseMarkdown } from "comark";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import charts, { components } from "../src/html.ts";
import { configureVega } from "../src/index.ts";
import { draw } from "../src/draw.ts";

vi.mock("../src/draw.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/draw.ts")>();
  return { ...actual, draw: vi.fn(actual.draw) };
});
const actual = await vi.importActual<typeof import("../src/draw.ts")>("../src/draw.ts");
const drawn = vi.mocked(draw);
const titles = () => drawn.mock.calls.map(([chart]) => chart.title);

const table = (value: number) => `| month | cups |
| --- | --: |
| 2026-01 | ${value} |
| 2026-02 | ${value + 40} |
| 2026-03 | ${value + 90} |`;
const chart = (title: string, value = 800, props = "") =>
  `::chart{type="bar" title="${title}"${props}}\n${table(value)}\n::`;
const html = async (markdown: string) =>
  renderHtmlFromDocument(await parseMarkdown(markdown, { plugins: [charts()] }), { components });

beforeEach(async () => {
  // A new Vega configuration is the one public way to forget what was drawn.
  await configureVega({});
  drawn.mockClear();
});
afterEach(() => {
  drawn.mockImplementation(actual.draw);
});

describe("comark-charts drawing cache", () => {
  it("draws two identical charts once and keeps their ids apart", async () => {
    const same = `::chart{type="stacked" title="Same"}
| month | before | after |
| --- | --: | --: |
| 2026-04 | 820 | 610 |
| 2026-05 | 1,020 | 598 |
::`;
    const page = await html(`${same}\n\n${same}`);
    expect(drawn).toHaveBeenCalledTimes(1);
    const ids = [...page.matchAll(/ id="(cch-[^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
    expect(await html(`${same}\n\n${same}`)).toBe(page);
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it("draws a chart again only when something about it changed", async () => {
    const first = await html(chart("A"));
    expect(drawn).toHaveBeenCalledTimes(1);
    let draws = 1;
    for (const changed of [
      chart("A", 801),
      chart("B"),
      chart("A", 800, ' unit="ms"'),
      chart("A", 800, " log"),
      chart("A", 800, " horizontal"),
    ]) {
      await html(changed);
      expect(drawn).toHaveBeenCalledTimes(++draws);
    }
    expect(await html(chart("A", 801))).not.toBe(first);
    expect(await html(chart("A"))).toBe(first);
    expect(drawn).toHaveBeenCalledTimes(6);
  });

  it("tells an empty cell from the text 'undefined' or 'NaN'", async () => {
    const cell = (value: string) => `::chart{type="bar" title="Cells"}
| month | cups |
| --- | --: |
| 2026-01 | 5 |
| 2026-02 | ${value} |
::`;
    const named = (name: string) => `::chart{type="bar" title="${name}"}
| month | ${name} |
| --- | --: |
| ${name} | 5 |
| 2026-02 | |
::`;
    const sources = [
      cell(""),
      cell("undefined"),
      cell("NaN"),
      cell("Infinity"),
      named("undefined"),
      named("NaN"),
    ];
    const alone: string[] = [];
    for (const source of sources) {
      await configureVega({});
      alone.push(await html(source));
    }
    await configureVega({});
    for (const [n, source] of sources.entries()) expect(await html(source)).toBe(alone[n]);
    for (const [n, source] of sources.entries()) expect(await html(source)).toBe(alone[n]);
  });

  it("draws again after the Vega configuration changes", async () => {
    await html(chart("A"));
    await configureVega({});
    await html(chart("A"));
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  it("does not keep a drawing that was started before the configuration changed", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    drawn.mockImplementationOnce(async (chart) => {
      await gate;
      return actual.draw(chart);
    });
    const pending = html(chart("A"));
    await vi.waitFor(() => expect(drawn).toHaveBeenCalledTimes(1));
    await configureVega({});
    release();
    await pending;
    await html(chart("A"));
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  it("keeps a finished chart while the one after it is still streaming", async () => {
    const parse = createMarkdownParser({ plugins: [charts()] });
    const finished = `${chart("Finished")}\n\nSome text.\n\n## A heading`;
    const rows = table(500).split("\n");
    let source = `${finished}\n\n::chart{type="bar" title="Live"}`;
    let document = await parse(source, { streaming: true });
    for (const row of rows) {
      source += `\n${row}`;
      document = await parse(source, { streaming: true });
    }
    document = await parse(`${source}\n::`, { streaming: true });
    expect(titles().filter((title) => title === "Finished")).toHaveLength(1);
    expect(titles().filter((title) => title === "Live").length).toBeGreaterThan(1);
    expect(await renderHtmlFromDocument(document, { components })).toBe(
      await html(`${finished}\n\n${chart("Live", 500)}`),
    );
  });

  it("keeps a bounded number of drawings", async () => {
    drawn.mockImplementation(async (chart) => ({
      svg: `<svg viewBox="0 0 1 1" data-title="${chart.title}"></svg>`,
      boxes: new Map(),
    }));
    for (let n = 0; n < 10_000; n++) await html(chart(`n${n}`));
    expect(drawn).toHaveBeenCalledTimes(10_000);
    await html(chart("n9999"));
    expect(drawn).toHaveBeenCalledTimes(10_000);
    await html(chart("n0"));
    expect(drawn).toHaveBeenCalledTimes(10_001);
  });

  it("keeps a bounded size of drawings, and none that is huge", async () => {
    const big = (chars: number) => async () => ({
      svg: `<svg viewBox="0 0 1 1">${"x".repeat(chars)}</svg>`,
      boxes: new Map(),
    });
    drawn.mockImplementation(big(1_500_000));
    for (let n = 0; n < 8; n++) await html(chart(`n${n}`));
    await html(chart("n7"));
    expect(drawn).toHaveBeenCalledTimes(8);
    await html(chart("n0"));
    expect(drawn).toHaveBeenCalledTimes(9);
    drawn.mockImplementation(big(3_000_000));
    await html(chart("huge"));
    await html(chart("huge"));
    expect(drawn).toHaveBeenCalledTimes(11);
  });

  it("gives each parse its own marks", async () => {
    const marked = `${chart("Marked")}`.replace(
      "\n::",
      '\n\n:::annotation{at="2026-02" series="cups" mark="circle"}\nThis one.\n:::\n::',
    );
    const first = await parseMarkdown(marked, { plugins: [charts()] });
    const marks = (first.nodes[0] as [string, { marks: { x: number }[] }])[1].marks;
    expect(marks).toHaveLength(1);
    const x = marks[0]!.x;
    marks[0]!.x = -1;
    const second = await parseMarkdown(marked, { plugins: [charts()] });
    expect(drawn).toHaveBeenCalledTimes(1);
    expect((second.nodes[0] as [string, { marks: { x: number }[] }])[1].marks[0]!.x).toBe(x);
  });
});
