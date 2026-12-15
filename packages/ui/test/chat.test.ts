import { createRequire } from "node:module";
import { expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);

it.each(["vue", "react", "svelte", "style.css"])(
  "exposes chat/%s separately from the document preset",
  (entry) => {
    expect(() => require.resolve(`comark-ui/chat/${entry}`)).not.toThrow();
  },
);

it("exports the original MessageParts components", async () => {
  const vue = await import("comark-ui/chat/vue");
  const react = await import("comark-ui/chat/react");
  expect(vue.MessageParts).toBe((await import("comark-chat/vue")).MessageParts);
  expect(react.MessageParts).toBe((await import("comark-chat/react")).MessageParts);
});
