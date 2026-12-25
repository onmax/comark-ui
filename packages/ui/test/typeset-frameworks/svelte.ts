import { parseMarkdown } from "comark";
import { mount } from "svelte";
import { typeset } from "../../src/typeset.ts";
import Host from "./Host.svelte";
import type { Fixture } from "./types.ts";

export const fixture: Fixture = {
  async mount(target, sources) {
    const values = await Promise.all(
      sources.map((source) =>
        parseMarkdown(source.markdown, { plugins: source.typeset ? [typeset()] : [] }),
      ),
    );
    const host = mount(Host, { target, props: { values } }) as { drop(index: number): void };
    return { drop: (index) => host.drop(index) };
  },
};
