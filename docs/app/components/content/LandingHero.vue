<script setup lang="ts">
import { Button, CopyButton, Icon, TabList } from "@vite-hub/ui";

const props = defineProps<{ install: string }>();

const audiences = [
  { label: "Packages", icon: "i-lucide-package", value: "packages" },
  { label: "Agent skill", icon: "i-lucide-bot", value: "agents" },
];
const managers = ["pnpm", "npm", "yarn", "bun"].map((value) => ({ label: value, value }));
const audience = ref("packages");
const manager = ref("pnpm");
const packages = computed(() => props.install.replace(/^pnpm add /, ""));
const command = computed(() => {
  if (audience.value === "agents") return "vp dlx skills add onmax/comark-ui";
  const add = { pnpm: "pnpm add", npm: "npm install", yarn: "yarn add", bun: "bun add" }[
    manager.value
  ];
  return `${add} ${packages.value}`;
});
const failed = ref(false);
watch(command, () => {
  failed.value = false;
});
</script>

<template>
  <section class="landing-hero">
    <div class="landing-hero-pitch">
      <slot />
      <div class="landing-hero-links">
        <DocsPageHeaderLinks />
      </div>
    </div>

    <div>
      <div class="landing-installer">
        <div class="landing-installer-bar">
          <TabList v-model="audience" :items="audiences" aria-label="Install" />
          <TabList
            v-if="audience === 'packages'"
            v-model="manager"
            :items="managers"
            aria-label="Package manager"
          />
        </div>
        <p v-if="audience === 'agents'" class="landing-installer-note">
          Without the <a href="https://viteplus.dev/guide/global-cli">Vite+ CLI</a>, replace
          <code>vp dlx</code> with <code>pnpm dlx</code>.
        </p>
        <CopyButton
          class="landing-install"
          :value="command"
          aria-label="Copy the install command"
          @copy="failed = false"
          @error="failed = true"
        >
          <span aria-hidden="true">$</span>
          <code>{{ command }}</code>
        </CopyButton>
        <p v-if="failed" role="alert" class="mt-2 text-sm text-error">
          Couldn’t copy the command. Select and copy the text below.
          <code class="block select-all wrap-anywhere">{{ command }}</code>
        </p>
      </div>
      <div class="landing-hero-actions">
        <Button variant="solid" to="/play" size="lg" label="Open playground">
          <template #icon><Icon name="i-lucide-flask-conical" /></template>
        </Button>
        <Button to="/play/gallery" variant="outline" size="lg" label="Browse examples">
          <template #trailing><Icon name="i-lucide-arrow-right" /></template>
        </Button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.landing-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  align-items: center;
  gap: 2rem 4rem;
  width: var(--column);
  margin-inline: auto;
  padding: 5rem 0 3rem;
}

.landing-hero-pitch :deep(h1) {
  max-width: 13ch;
  margin: 0 0 1.25rem;
  color: var(--fg);
  font-size: clamp(2.5rem, 1.5rem + 3.5vw, 4.25rem);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.045em;
  text-wrap: balance;
}

/* The headline isn't a section to link to. */
.landing-hero-pitch :deep(h1 a) {
  pointer-events: none;
}

.landing-hero-pitch :deep(h1 a > span:first-child) {
  display: none;
}

.landing-hero-pitch :deep(p) {
  max-width: 28rem;
  margin: 0;
  color: var(--muted);
  font-size: 1.125rem;
  line-height: 1.75;
}

.landing-hero-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 1.75rem;
}

.landing-installer-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.landing-installer-note {
  margin: 0 0 0.5rem;
  color: var(--muted);
  font-size: 0.8125rem;
}

.landing-installer-note a {
  color: var(--fg);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.landing-install {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  width: 100%;
  min-width: 0;
  min-height: 2.75rem;
  height: auto;
  padding: 0.625rem 0.875rem 0.625rem 1rem;
  border-radius: var(--r-md);
  background: var(--bg);
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--faint);
  font: 0.875rem/1.5 var(--mono);
  text-align: left;
  cursor: pointer;
  transition:
    box-shadow 150ms ease,
    scale 160ms var(--ease-out);
}

.landing-install:hover {
  box-shadow: inset 0 0 0 1px var(--faint);
}

@media (prefers-reduced-motion: no-preference) {
  .landing-install:active {
    scale: 0.97;
  }
}

.landing-install code {
  flex: 1;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  min-width: 0;
  color: var(--fg);
  overflow-wrap: anywhere;
  white-space: normal;
}

.landing-install :deep([data-slot="copy-button-label"]) {
  display: flex;
  flex: 1;
  align-items: baseline;
  order: -1;
  gap: inherit;
  min-width: 0;
}

.landing-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1.75rem;
}

@media (max-width: 60rem) {
  .landing-hero {
    grid-template-columns: minmax(0, 1fr);
    padding-top: 3rem;
  }
}
</style>
