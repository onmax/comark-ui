import type { UIMessage } from "ai";
import { describe, expect, it } from "vite-plus/test";
import { css } from "../src/client.ts";
import { read, valueText } from "../src/index.ts";

// Typed as the AI SDK's own message, so a change to its parts that this package can't read fails the typecheck.
const message: UIMessage = {
  id: "m1",
  role: "assistant",
  parts: [
    { type: "step-start" },
    { type: "reasoning", text: "Look at the failing test first.", state: "done" },
    {
      type: "tool-run_focused_tests",
      toolCallId: "call-1",
      state: "output-error",
      input: { file: "a.test.ts" },
      errorText: "1 test failed",
    },
    { type: "source-url", sourceId: "s1", url: "https://vitest.dev", title: "Vitest" },
    { type: "text", text: "The test **fails** on line 3.", state: "done" },
    {
      type: "file",
      mediaType: "image/png",
      url: "https://example.com/shot.png",
      filename: "shot.png",
    },
    { type: "data-progress", data: { done: 1 } },
  ],
};

describe("read()", () => {
  it("reads an AI SDK message into text, files, and one trace per run of steps", () => {
    const blocks = read(message.parts);
    expect(blocks.map((block) => block.kind)).toEqual([
      "step-start",
      "trace",
      "text",
      "file",
      "other",
    ]);
    const trace = blocks[1];
    expect(trace?.kind === "trace" && trace.steps).toMatchObject([
      { kind: "reasoning", title: "Thought", status: "done" },
      {
        kind: "tool",
        id: "call-1",
        title: "run focused tests",
        status: "error",
        state: "Failed",
        values: [
          { label: "Input", text: '{\n  "file": "a.test.ts"\n}' },
          { label: "Error", text: "1 test failed" },
        ],
      },
      { kind: "source", title: "Vitest", href: "https://vitest.dev" },
    ]);
    expect(blocks[3]).toMatchObject({
      kind: "file",
      name: "shot.png",
      image: "https://example.com/shot.png",
    });
  });

  it("uses message streaming for legacy parts without a state", () => {
    const blocks = read(
      [
        { type: "reasoning", text: "Hmm" },
        { type: "text", text: "Hel" },
      ],
      true,
    );
    expect(blocks[0]).toMatchObject({ steps: [{ title: "Thinking", status: "running" }] });
    expect(blocks[1]).toMatchObject({ kind: "text", streaming: true });
  });

  it.each([false, true])(
    "respects explicit part states when message streaming is %s",
    (streaming) => {
      const parts: UIMessage["parts"] = [
        { type: "reasoning", text: "Finished thought", state: "done" },
        { type: "text", text: "Finished answer", state: "done" },
        { type: "reasoning", text: "Next thought", state: "streaming" },
        { type: "text", text: "Next answer", state: "streaming" },
      ];
      expect(read(parts, streaming)).toMatchObject([
        { steps: [{ title: "Thought", status: "done" }] },
        { kind: "text", streaming: false },
        { steps: [{ title: "Thinking", status: "running" }] },
        { kind: "text", streaming: true },
      ]);
    },
  );

  it("shows an image the page serves itself, by a root-relative or relative URL", () => {
    const image = (url: string) => read([{ type: "file", mediaType: "image/png", url }])[0];
    for (const url of [
      "/uploads/a.png",
      "uploads/a.png",
      "../a.png",
      "?id=1",
      "//cdn.example.com/a.png",
    ])
      expect(image(url), url).toMatchObject({ kind: "file", image: url });
    for (const url of [
      "",
      " ",
      "javascript:alert(1)",
      "java\tscript:alert(1)",
      " javascript:alert(1)",
      "file:///etc/a.png",
      "http://[",
    ])
      expect(image(url), JSON.stringify(url)).not.toHaveProperty("image");
  });

  it("renders reasoning files with the same URL safety as files and preserves the part", () => {
    const parts: UIMessage["parts"] = [
      { type: "reasoning-file", mediaType: "image/png", url: "https://example.com/thought.png" },
      {
        type: "reasoning-file",
        mediaType: "application/pdf",
        url: "https://example.com/thought.pdf",
      },
      { type: "reasoning-file", mediaType: "image/png", url: "data:image/png;base64,YQ==" },
      { type: "reasoning-file", mediaType: "image/png", url: "javascript:alert(1)" },
      { type: "reasoning-file", mediaType: "text/plain", url: "data:text/plain,hi" },
    ];
    const blocks = read(parts);
    expect(blocks).toMatchObject([
      { kind: "file", image: "https://example.com/thought.png" },
      { kind: "file", href: "https://example.com/thought.pdf" },
      { kind: "file", image: "data:image/png;base64,YQ==", href: undefined },
      { kind: "file", href: undefined },
      { kind: "file", href: undefined },
    ]);
    for (const [index, part] of parts.entries()) {
      expect(blocks[index]).toHaveProperty("part", part);
      expect(blocks[index]).toEqual({ ...read([{ ...part, type: "file" }])[0], index, part });
    }
  });

  it("names each tool state", () => {
    const states = ["input-streaming", "approval-requested", "output-available", "output-denied"];
    const steps = states.map((state, index) => {
      const [trace] = read([
        { type: "dynamic-tool", toolName: "deploy", toolCallId: String(index), state },
      ]);
      return trace?.kind === "trace" ? trace.steps[0] : undefined;
    });
    expect(
      steps.map((step) => step?.kind === "tool" && [step.title, step.status, step.state]),
    ).toEqual([
      ["deploy", "running", "Running"],
      ["deploy", "waiting", "Needs approval"],
      ["deploy", "done", ""],
      ["deploy", "error", "Denied"],
    ]);
  });

  it("titles a tool with the part's title, else its name", () => {
    const [trace] = read([
      {
        type: "tool-exec_command",
        toolCallId: "c1",
        state: "output-available",
        title: 'rg -n "Node" pages/docs/install.md',
        input: {},
        output: "",
      },
      {
        type: "tool-exec_command",
        toolCallId: "c2",
        state: "output-available",
        input: {},
        output: "",
      },
      {
        type: "dynamic-tool",
        toolName: "deploy",
        title: "Deploy the docs",
        toolCallId: "c3",
        state: "output-available",
        input: {},
        output: "",
      },
      {
        type: "dynamic-tool",
        toolName: "deploy",
        toolCallId: "c4",
        state: "output-available",
        input: {},
        output: "",
      },
    ]);
    expect(trace?.kind === "trace" && trace.steps.map((step) => step.title)).toEqual([
      'rg -n "Node" pages/docs/install.md',
      "exec command",
      "Deploy the docs",
      "deploy",
    ]);
  });

  it("never throws on values it can't show, and never links unsafe URLs", () => {
    const cyclic: Record<string, unknown> = { big: 1n };
    cyclic.self = cyclic;
    const throwing = {
      toJSON() {
        throw new Error("nope");
      },
    };
    const blocks = read([
      {
        type: "tool-a",
        toolCallId: "1",
        state: "output-available",
        input: cyclic,
        output: throwing,
      },
      { type: "source-url", sourceId: "s", url: "javascript:alert(1)" },
      { type: "file", mediaType: "image/svg+xml", url: "javascript:alert(1)" },
      { type: "file", mediaType: "text/plain", url: "data:text/plain,hi" },
      { type: "file", mediaType: "text/plain", url: "data:text/plain,hi", filename: "hi.txt" },
      // SAFETY: a stored message can hold anything; read() must survive it.
      null as unknown as { type: string },
    ]);
    const [trace, image, unnamed, named] = blocks;
    expect(trace?.kind === "trace" && trace.steps).toMatchObject([
      {
        values: [
          { text: '{\n  "big": "1n",\n  "self": "[Circular]"\n}' },
          { text: "[Value cannot be shown]" },
        ],
      },
      { kind: "source", href: undefined },
    ]);
    expect(image).toMatchObject({ kind: "file", href: undefined });
    expect(image).not.toHaveProperty("image");
    expect(unnamed).toMatchObject({ href: undefined });
    expect(named).toMatchObject({ href: "data:text/plain,hi", download: "hi.txt" });
    expect(blocks).toHaveLength(4);
  });
});

describe("valueText()", () => {
  it("writes what JSON can and marks what it can't", () => {
    const cyclic: Record<string, unknown> = { name: "a" };
    cyclic.self = cyclic;
    const shared = { ok: true };
    expect(valueText("as is")).toBe("as is");
    expect(valueText({ a: [1, null], skipped: undefined })).toBe(
      '{\n  "a": [\n    1,\n    null\n  ]\n}',
    );
    expect(valueText(undefined)).toBe("undefined");
    expect(valueText(10n)).toBe('"10n"');
    expect(valueText({ big: 10n })).toBe('{\n  "big": "10n"\n}');
    expect(valueText(cyclic)).toBe('{\n  "name": "a",\n  "self": "[Circular]"\n}');
    // The same object twice isn't a cycle, also when a bigint sends the value down the slower path.
    expect(JSON.parse(valueText({ a: shared, b: shared, big: 1n }))).toEqual({
      a: shared,
      b: shared,
      big: "1n",
    });
    expect(
      valueText({
        get broken() {
          throw new Error("nope");
        },
      }),
    ).toBe("[Value cannot be shown]");
  });

  it("follows a tool part that changes in place", () => {
    const part = {
      type: "tool-a",
      toolCallId: "1",
      state: "input-available",
      input: { step: 1 },
      output: undefined as unknown,
    };
    const tool = () => {
      const [trace] = read([part]);
      const step = trace?.kind === "trace" ? trace.steps[0] : undefined;
      return step?.kind === "tool" ? [step.status, ...step.values.map(({ text }) => text)] : [];
    };
    expect(tool()).toEqual(["running", '{\n  "step": 1\n}']);
    part.input.step = 2;
    part.output = { lines: ["a"] };
    part.state = "output-available";
    expect(tool()).toEqual(["done", '{\n  "step": 2\n}', '{\n  "lines": [\n    "a"\n  ]\n}']);
    (part.output as { lines: string[] }).lines.push("b");
    expect(tool()[2]).toContain('"b"');
  });
});

describe("css", () => {
  it("marks a step under way without motion", () => {
    expect(css).not.toMatch(/@keyframes|transition:[^;}]*(?:transform|rotate)/);
    expect(css).not.toMatch(/\.cht-dot[^{}]*\{[^}]*animation/);
    expect(css).toContain(
      ".cht-step:is([data-status=running],[data-status=waiting]) .cht-dot{box-sizing:border-box;border:1px solid currentColor;background:none",
    );
  });
});
