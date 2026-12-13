<script setup lang="ts">
// Workspace runs the presets, the Markdown, Config, and Theme panes, and the preview. docs/tools.ts writes the
// presets with their stills; docs/play.ts renders them.
import "~/assets/tools.css";
import "~/assets/play.css";
import { Workspace, groupExamples, render, type WorkspaceRunner } from "@vite-hub/ui/workspace";
import {
  decodePlaygroundLink,
  encodePlaygroundLink,
  readPlaygroundHash,
  playgroundUrl,
} from "@vite-hub/ui/playground";
import { contentFile, themeFile, templateOf } from "~~/play-link.ts";
import type { Preset } from "~~/play.ts";

useDocsSeo({
  title: "Playground",
  description:
    "Write Comark with every plugin and see it rendered as you type. Start from any example in the docs.",
});

const play = shallowRef<{ runner: WorkspaceRunner; styles: string; presets: Preset[] }>();
const groups = computed(() =>
  groupExamples(play.value?.presets.filter((preset) => preset.still) ?? []),
);
const requested = ref<string>();
async function select(id: string) {
  requested.value = id;
  await nextTick();
  requested.value = undefined;
}
const presetOf = (id?: string) => play.value?.presets.find((preset) => preset.id === id);
// A shared link's Markdown could use any package, so it gets comark-ui, which installs all of them.
const npmOf = (id?: string) => presetOf(id)?.npm || "comark-ui";
const column = ref<HTMLElement>();
const fitPresets = shallowRef<typeof import("~~/play.ts").watchPresets>();
watchEffect(
  (cleanup) => {
    if (column.value && fitPresets.value) cleanup(fitPresets.value(column.value));
  },
  { flush: "post" },
);
let gone = false;

onMounted(async () => {
  const [module, { styles, presets }] = await Promise.all([
    import("~~/play.ts"),
    $fetch<{ styles: string; presets: Preset[] }>("/play/presets.json"),
  ]);
  const shared = {
    ...templateOf({ id: "shared", source: "" }),
    label: "Shared Markdown",
    npm: "",
    still: "",
  };
  const code = readPlaygroundHash(location.hash);
  const state = code && (await decodePlaygroundLink(code));
  if (state) {
    const updated = await encodePlaygroundLink(
      { template: shared.id, files: { ...shared.files, ...state.files } },
      shared.files,
    );
    if (!gone && code === readPlaygroundHash(location.hash))
      history.replaceState(
        history.state,
        "",
        playgroundUrl(location.pathname + location.search, updated),
      );
  }
  if (gone) return;
  play.value = {
    runner: render(module.render, { document: module.playDocument }),
    styles,
    presets: [...presets, shared].map((preset) => ({ ...preset, open: contentFile })),
  };
  fitPresets.value = module.watchPresets;
});
onBeforeUnmount(() => {
  gone = true;
});
</script>

<template>
  <div class="tool play">
    <!-- The stills' plugin styles, once for the whole column. -->
    <div v-if="play" hidden v-html="play.styles" />
    <Workspace
      v-if="play"
      :examples="play.presets"
      :example="requested"
      :runner="play.runner"
      :tabs="[{ value: 'theme', label: 'Theme' }]"
    >
      <template #sidebar="{ example }">
        <div ref="column" class="vh-pg-presets">
          <section v-for="group in groups" :key="group.group" class="vh-pg-group">
            <h3>{{ group.group }}</h3>
            <ul>
              <li v-for="preset in group.examples" :key="preset.id">
                <button
                  type="button"
                  class="vh-pg-preset"
                  :aria-current="example.id === preset.id"
                  @click="select(preset.id)"
                >
                  <span class="preset-thumb" aria-hidden="true" inert>
                    <span class="preset-page" v-html="preset.still" />
                  </span>
                  <span class="preset-label">{{ preset.label }}</span>
                </button>
              </li>
            </ul>
          </section>
        </div>
      </template>
      <template #bar-actions="{ example: preset }">
        <a
          class="play-npmx"
          :href="`https://npmx.dev/package/${npmOf(preset?.id)}`"
          :title="`${npmOf(preset?.id)} on npmx`"
          target="_blank"
          rel="noopener"
          ><span aria-hidden="true">./</span> {{ npmOf(preset?.id) }}</a
        >
        <NuxtLink to="/play/gallery" class="play-gallery">Gallery</NuxtLink>
      </template>
      <template #theme="{ files, setFile }">
        <PlayTheme
          :value="files[themeFile] ?? ''"
          :set="(contents: string) => setFile(themeFile, contents)"
        />
      </template>
    </Workspace>
  </div>
</template>
