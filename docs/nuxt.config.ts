import { fileURLToPath } from "node:url";
import { defineNuxtConfig } from "nuxt/config";
import { env } from "vite-hub/env";
import { excludedLinks } from "./link-excludes.ts";
import { categories, railGroups } from "./sections.ts";

export default defineNuxtConfig({
  compatibilityDate: "2026-10-01",
  devtools: { enabled: false },
  telemetry: false,
  css: ["~/assets/landing.css"],
  // vite-hub/nuxt first: @vite-hub/docs turns its Comments on.
  modules: ["vite-hub/nuxt", "@vite-hub/docs/nuxt", "~~/modules/wrangler-output"],
  // Every prerendered page has a payload, so prefetching each link the reader can see loaded megabytes of them: the
  // sidebar alone lists every page. A link prefetches when the reader points at it or focuses it instead.
  experimental: {
    defaults: { nuxtLink: { prefetchOn: { visibility: false, interaction: true } } },
  },
  // docs/content.ts writes content/ from docs/pages and each package's docs/.
  docs: {
    base: "/",
    site: {
      name: "comark-ui",
      url: "https://comark-ui.onmax.me",
      description: "The Component Library for Markdown.",
      logo: "/favicon.svg",
    },
    categories,
    groups: railGroups.map(({ title, icon }) => ({ title, icon })),
    // Introduction and Installation sit outside every section, so they join the Guides sidebar here, and the header's
    // Docs link opens Introduction rather than the landing page.
    start: {
      section: "guide",
      links: [
        { label: "Introduction", to: "/introduction", icon: "i-lucide-info" },
        { label: "Installation", to: "/getting-started", icon: "i-lucide-download" },
        { label: "Playground", to: "/play", icon: "i-lucide-flask-conical" },
      ],
    },
    github: { repo: "onmax/comark-ui", dir: "docs/pages" },
    // Comark plugins are functions, so they reach the server through a file.
    parser: "./markdown.ts",
    // generate runs links.ts instead. ViteHub's duplicate pass glob-matches every raw URL
    // exclusion against every link, taking longer than CI's build timeout on this site.
    linkChecker: false,
  },
  vitehub: {
    name: "comark-ui",
    host: "cloudflare",
    // Only Comments and the editor sessions for the GitHub store use the database.
    database: {
      driver: "cloudflare",
      databaseId: "66cd474e-9408-4af3-bab9-75e06b76f099",
      databaseName: "comark-ui-docs",
    },
    // Files live in the repository (server/content.ts), so there is no R2 bucket.
    blob: false,
    // Workers KV (the comark-ui-kv namespace, bound as KV). Content keeps the GitHub answers that never change there, so
    // a new isolate reads the Console overview with 3 GitHub requests instead of 19.
    kv: true,
    auth: true,
    // A Durable Object holds each page's room: who else is on it and where their cursor is, for comments and the editor.
    realtime: { driver: "cloudflare" },
    // The editor is the Content section of the ViteHub Console (console.vitehub.dev). The site serves only
    // /_vitehub/rpc, which takes calls the Console signs with the key in a VITEHUB_CONSOLE_KEY_<NAME> binding, and
    // console-authorize.ts checks the person who calls.
    console: {
      authorize: fileURLToPath(new URL("./server/console-authorize.ts", import.meta.url)),
    },
    // Signatures name the origin they were made for, and the Worker checks them against this one.
    publicUrl: "https://comark-ui.onmax.me",
    env: {
      server: {
        auth: {
          // Declared as secrets so the Worker passes them through.
          github: {
            clientId: env({ secret: true, source: env.source("GITHUB_CLIENT_ID") }),
            clientSecret: env({ secret: true, source: env.source("GITHUB_CLIENT_SECRET") }),
          },
          secret: env({ secret: true, source: env.source("BETTER_AUTH_SECRET") }),
        },
      },
    },
  },
  // `nuxt dev` takes Console calls without a signature, from this machine only, as the user `local`, whom team.ts
  // accepts.
  $development: { vitehub: { console: { auth: false } } },
  // The agent skill at the repository's root, under /.well-known/skills/. robots.txt keeps crawlers out of the Console's
  // route, the sign-in, and the API.
  agentDiscovery: {
    siteUrl: "https://comark-ui.onmax.me",
    skills: { dir: "../skills" },
    robots: { disallow: ["/_vitehub", "/api", "/sign-in"] },
  },
  nitro: {
    // Nitro's own date, which becomes the Worker's compatibility_date. The one at the top is Nuxt's.
    compatibilityDate: "2026-10-01",
    // There is no wrangler.jsonc: ViteHub and Nitro write the whole Worker config to docs/dist/server/wrangler.json (name,
    // custom domain and D1 from `vitehub`, the compatibility date from above), and wrangler-output.ts points the root's
    // .wrangler/deploy/config.json at it, so `wrangler deploy` from the root deploys that file. `wrangler` is what Nitro
    // merges in for what ViteHub doesn't write.
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
      wrangler: {
        compatibility_flags: ["nodejs_compat"],
        // The Worker runs first so an agent that asks for Markdown gets the page's copy. Nitro's middleware then serves the
        // prerendered file through ASSETS (docs/server/middleware/assets.ts). Pages live at /zoom, with no trailing slash.
        assets: {
          binding: "ASSETS",
          // Hashed chunks and images skip the Worker: a scraper hitting /_nuxt/* took it from ~5k to ~100k invocations a day.
          // Negative patterns win, so everything else (pages, /play/fonts/* for its CORS header, /badge.svg) still runs it.
          run_worker_first: ["/*", "!/_nuxt/*", "!/og/*", "!/favicon.svg"],
          html_handling: "drop-trailing-slash",
        },
        // Workers Builds runs `wrangler preview` for branches other than main, which needs this block.
        previews: {},
      },
    },
    output: { dir: fileURLToPath(new URL("dist/", import.meta.url)) },
    // docs/tools.ts renders the playground's presets and the gallery's cells there, before Nuxt starts.
    publicAssets: [
      { dir: fileURLToPath(new URL(".generated/tools/", import.meta.url)), baseURL: "/" },
    ],
    prerender: { ignore: excludedLinks, routes: ["/play", "/play/gallery", "/badges"] },
  },
  // The playground's preview is a sandboxed frame with no origin, so a font it loads needs CORS. On the Worker,
  // docs/server/middleware/assets.ts sets it.
  routeRules: { "/play/fonts/**": { headers: { "access-control-allow-origin": "*" } } },
});
