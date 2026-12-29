// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString as reactToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createApp, createSSRApp, h, nextTick, shallowReactive } from "vue";
import { renderToString as vueToString } from "vue/server-renderer";
import type { MessagePart } from "../src/index.ts";
import { MessageParts as ReactParts, type MessagePartsRender } from "../src/react.ts";
import { MessageParts as VueParts } from "../src/vue.ts";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const call = (output: unknown) => ({
  type: "tool-read_file",
  toolCallId: "c1",
  state: "output-available",
  input: { path: "a.ts" },
  output,
});
const thought = { type: "reasoning", text: "Check the config.", state: "done" };

type Mounted = { show: (parts: MessagePart[]) => Promise<void>; unmount: () => Promise<void> };

const frameworks = {
  react: {
    server: async (parts: MessagePart[]) => {
      return reactToString(createElement(ReactParts, { parts }));
    },
    mount: async (host: HTMLElement, parts: MessagePart[], hydrate: boolean): Promise<Mounted> => {
      const element = (next: MessagePart[]): ReactElement =>
        createElement(ReactParts, { parts: next });
      const root = await act(async () => {
        if (hydrate)
          return hydrateRoot(host, element(parts), {
            onRecoverableError: (error) => console.error(error),
          });
        const created = createRoot(host);
        created.render(element(parts));
        return created;
      });
      return {
        show: (next) => act(async () => root.render(element(next))),
        unmount: () => act(async () => root.unmount()),
      };
    },
  },
  vue: {
    server: (parts: MessagePart[]) =>
      vueToString(createSSRApp({ render: () => h(VueParts, { parts }) })),
    mount: async (host: HTMLElement, parts: MessagePart[], hydrate: boolean): Promise<Mounted> => {
      const state = shallowReactive({ parts });
      const app = (hydrate ? createSSRApp : createApp)({
        render: () => h(VueParts, { parts: state.parts }),
      });
      app.mount(host);
      await nextTick();
      return {
        async show(next) {
          state.parts = next;
          await nextTick();
        },
        unmount: async () => app.unmount(),
      };
    },
  },
};

let host: HTMLElement;
let mounted: Mounted | undefined;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  host.remove();
  vi.restoreAllMocks();
});

describe.each(["react", "vue"] as const)("folds in %s", (name) => {
  const { mount, server } = frameworks[name];
  const click = () => act(async () => host.querySelector("summary")!.click());
  const codes = () => [...host.querySelectorAll("code")].map((code) => code.textContent);

  it("mounts a tool's values when its fold first opens, and keeps them current", async () => {
    mounted = await mount(host, [call("one")], false);
    expect(host.querySelector(".cht-title")?.textContent).toBe("read file");
    expect(host.querySelector(".cht-detail")).toBeNull();
    await click();
    expect(host.querySelector("details")?.open).toBe(true);
    expect(codes()).toEqual(['{\n  "path": "a.ts"\n}', "one"]);
    await mounted.show([call("two")]);
    expect(codes()[1]).toBe("two");
    await click();
    expect(host.querySelector("details")?.open).toBe(false);
    expect(codes()[1]).toBe("two");
  });

  it("mounts a thought when a script opens its fold", async () => {
    mounted = await mount(host, [thought], false);
    expect(host.querySelector(".cht-detail")).toBeNull();
    await act(async () => {
      host.querySelector("details")!.open = true;
    });
    await vi.waitFor(() =>
      expect(host.querySelector(".cht-detail")?.textContent).toContain("Check the config."),
    );
  });

  it("shows a change made inside the same output object", async () => {
    const output = { done: 1 };
    const part = call(output);
    mounted = await mount(host, [part], false);
    await click();
    expect(codes()[1]).toContain('"done": 1');
    output.done = 2;
    await mounted.show([part]);
    expect(codes()[1]).toContain('"done": 2');
  });

  it("hydrates the bodies the server drew without a warning", async () => {
    const error = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");
    const browser = Object.getOwnPropertyDescriptor(globalThis, "document")!;
    // A server has no document, which is how the Vue fold knows to draw its body.
    Reflect.deleteProperty(globalThis, "document");
    const html = await server([call("one")]).finally(() =>
      Object.defineProperty(globalThis, "document", browser),
    );
    host.innerHTML = html;
    const pre = host.querySelector("pre");
    expect(pre).not.toBeNull();
    mounted = await mount(host, [call("one")], true);
    expect(host.querySelector("pre")).toBe(pre);
    await mounted.show([call("two")]);
    expect(host.querySelector("pre")).toBe(pre);
    expect(codes()[1]).toBe("two");
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

it("only redraws changed Markdown as a React message streams", async () => {
  const root = createRoot(host);
  const first = { type: "text", text: "First", state: "done" };
  const markdown = vi.fn(({ value, streaming }: { value: string; streaming: boolean }) =>
    createElement("input", { defaultValue: value, disabled: streaming }),
  );
  const show = (
    text: string,
    streaming: boolean,
    draw: MessagePartsRender["markdown"] = markdown,
  ) =>
    act(async () => {
      const parts = [{ ...first }, { type: "text", text }];
      root.render(createElement(ReactParts, { parts, streaming, render: { markdown: draw } }));
    });
  try {
    await show("Next", true);
    const input = host.querySelector("input")!;
    input.value = "Edited";
    await show("Next chunk", true);
    expect(markdown).toHaveBeenCalledTimes(3);
    expect(host.querySelector("input")?.value).toBe("Edited");
    expect(host.querySelector("input:last-child")?.hasAttribute("disabled")).toBe(true);
    await show("Next chunk", false);
    expect(markdown).toHaveBeenCalledTimes(4);
    expect(host.querySelector("input:last-child")?.hasAttribute("disabled")).toBe(false);
    const other = () => createElement("b", null, "Replaced");
    await show("Next chunk", false, other);
    expect(host.textContent).toBe("ReplacedReplaced");
  } finally {
    await act(async () => root.unmount());
  }
});
