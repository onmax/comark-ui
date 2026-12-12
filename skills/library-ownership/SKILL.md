---
name: library-ownership
description: Use when a change or review touches a library primarily authored by onmax in onmax, vite-hub or words-with-agents, such as comark-ui, ViteHub, Drop, readerly, fleetrc, the Tiny parsers or an onmax Nuxt module. Decide whether the fix belongs in the library, prove it there, and move the consumers.
license: MIT
---

# Fix it in the library that owns it

Check every PR for an existing API that solves the problem. Apply this guide only to libraries primarily authored by onmax in `onmax`, `vite-hub` or `words-with-agents`. Check the package and its history. A fork or write access alone does not establish ownership.

1. **Reproduce without the app.** Use the smallest input through the library's public interface. Keep behavior specific to the app’s permissions or layout in the app.
2. **Fix and test in the library.** Use its existing API before adding one, make the general fix, and add a regression test that someone who has never seen the app can run.
3. **Open or update the owner PR.** Improve the owner's open PR when one exists, otherwise open one through an agent authorized to write there. Link the PRs both ways when visibility permits. Never name or link private repositories or customers in public. Never copy the library's code into the consumer.
4. **Pin and verify the consumer.** Take a published release or a supported preview of a pushed commit, and update the manifest and lockfile together. Verify through the consumer's public interface. Never commit a local path or an edit to an installed package.
5. **Migrate the consumers that gain.** Move a consumer now when it removes a duplicate implementation or fixes a bug it has. Leave the others alone.
6. **Mark a workaround you must keep** with a link to the owner PR and when to remove it, and keep the regression test when you remove it.

Libraries others own, such as Comark (`comarkdown/*`), Nuxt, Nitro and H3, are not covered. Using a package grants no right to write to its repository: keep the fix local, and open no issue, PR or comment and make no suggestion there.

For uncertain design choices, follow the user's model preferences. If you ask a second reviewer, use the current model unless the user requests another one.

## Which library to use

| Library | Owns |
| --- | --- |
| [comark-ui](https://github.com/onmax/comark-ui) | The `comark-*` plugins and blocks, their renderers, styles, linter, converters (`remark-to-comark`, `marked-to-comark`, `markdown-it-to-comark`) and the authoring skills. |
| [ViteHub](https://github.com/vite-hub/vitehub) | `vite-hub` and the `@vite-hub/*` primitives: auth, kv, blob, database, queue, email, realtime, comments, agent, sandbox, cms, docs and presets. |
| [Drop](https://github.com/vite-hub/drop) | Publishing, sharing, permissions, saved answers, review threads and the viewer around a document. |
| [readerly](https://github.com/words-with-agents/readerly) | Output shaped for the reader of a CLI: person, coding agent, CI or pipe. |
| [fleetrc](https://github.com/words-with-agents/fleetrc), [skillrc](https://github.com/words-with-agents/skillrc) | Fleetrc syncs agent configurations across machines. Skillrc manages skills. |
| [fleethosts](https://github.com/words-with-agents/fleethosts), [fleetjobs](https://github.com/words-with-agents/fleetjobs) | Reaching machines over ssh and Tailscale, and running builds and tests on the first one free. |
| [hookreply](https://github.com/words-with-agents/hookreply) | Reading agent hook events and replying in each host's format. |
| [whoasks](https://github.com/words-with-agents/whoasks) | Choosing an answer's form from `Accept`, a `.md` twin or `?format=`. |
| [vite-doctor](https://github.com/words-with-agents/vite-doctor), [glosslint](https://github.com/words-with-agents/glosslint), [loadsheet](https://github.com/words-with-agents/loadsheet) | Project diagnostics, term linting and load measurements. |
| [is-mcp-ok](https://github.com/words-with-agents/is-mcp-ok), [is-skill-ok](https://github.com/words-with-agents/is-skill-ok), [whatfrees](https://github.com/words-with-agents/whatfrees) | Checks that an MCP server or a skill works in each client, and what deleting a disk item frees. |
| [Tiny](https://github.com/onmax/tiny) | `tinyaml`, `tinyini`, `tinyjson5`, `tinylinkify` and `tinyswap`: parsers that replace js-yaml, ini, json5 and linkify-it, and the codemod that moves a project to them. |
| onmax modules | [nuxt-safe-runtime-config](https://github.com/onmax/nuxt-safe-runtime-config), [nuxt-convex](https://github.com/onmax/nuxt-convex), [nuxt-time-zone](https://github.com/onmax/nuxt-time-zone), [nuxt-formisch](https://github.com/onmax/nuxt-formisch), [vue-router-scroll-restoration](https://github.com/onmax/vue-router-scroll-restoration), and [nuxt-skill-hub](https://github.com/onmax/nuxt-skill-hub). |

## Review

Report a finding only when the diff puts a fix or workaround in the wrong place, or leaves a library's own change undone, and you checked the reproduction. Name the file, the failing behavior, the owner and the smallest correction. Skip speculative findings, app-specific code and libraries others own.
