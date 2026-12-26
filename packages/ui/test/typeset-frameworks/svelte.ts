import { parseMarkdown } from "comark";
import { mount } from "svelte";
import { typeset } from "../../src/typeset.ts";
import Host from "./Host.svelte";
import type { Fixture, Source } from "./types.ts";

export const fixture: Fixture = {
  async mount(target, sources) {
    const parse = (source: Source) =>
      parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] });
    const values = await Promise.all(sources.map(parse));
    const host = mount(Host, { target, props: { values } }) as {
      drop(index: number): void;
      replace(index: number, value: (typeof values)[number]): void;
    };
    return {
      drop: (index) => host.drop(index),
      update: async (index, markdown) =>
        host.replace(index, await parse({ ...sources[index], markdown })),
    };
  },
};
