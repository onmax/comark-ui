---
name: library-ownership
description: Use when implementing or reviewing changes that touch Comark, comark-ui, Drop or ViteHub. Identify the owner and any companion changes before editing.
license: MIT
---

# Where a change belongs

Start with the smallest example that shows the problem. Remove the app, then the block or integration. The first public contract that fails tells you where to fix it.

| Owner | Contract | Example and check |
| --- | --- | --- |
| [Comark](https://comark.dev) (`comarkdown/comark`) | Markdown syntax, the document tree, the plugin API, core plugins and base renderers. | If `::name{prop}` loses a prop before any custom plugin runs, test the parser and the affected renderer. |
| [comark-ui](https://github.com/onmax/comark-ui) | Portable blocks, their plugins, rendering, styles, keyboard behavior, diagnostics, docs and authoring skills. | If a wide `::diff` clips in a standalone document, test the block package and its preset in `packages/ui`. |
| [Drop](https://github.com/vite-hub/drop) | Publishing, sharing, permissions, saved answers, review threads and the viewer around a document. | If only the shared viewer clips the block, test the viewer. If an answer disappears after reload, check the save route and the reloaded document. |
| [ViteHub](https://github.com/vite-hub/vitehub) | Reusable server primitives, auth, storage, realtime, framework integrations and the agent runtime and presets. | If a second app using the same storage API loses writes, reproduce it in the module's tests. Keep each app's data model and access rules in that app. |

The Babysitter preset in ViteHub owns the mechanics of a pass. The Babysitter deployment owns the repositories, approval policy and limits it configures.

## Keep the consumers in sync

1. Reproduce the problem in the owner and add a regression test there. For a block change, check the supported renderers, validation messages, component metadata, docs and skill examples together.
2. Check which consumers actually need code or a version change. A Drop feature may need a new comark-ui block. A ViteHub feature may also consume comark-ui. A change to a Drop permission alone needs neither. Keep app-specific behavior in the consumer.
3. Search for an existing companion PR. Link the two PRs in both directions and describe the behavior and test each supplies. If the consumer cannot work on its current dependency, say which PR blocks it. Do not copy the missing implementation into the consumer.
4. Land the provider first. Follow the consumer's version policy, update its manifest and lockfile together, and verify through its public interface. Use a published release or a supported preview of a pushed commit. Keep ViteHub packages on one commit where required. Never commit local paths or edits to installed packages.
5. If a temporary workaround is essential, link the owner's issue or PR beside it and describe when to remove it. In Drop use `// Workaround: vite-hub/vitehub#NNNN` for ViteHub. Remove the workaround when taking the fix and keep the regression test.

## Review and permissions

Report a misplaced change or missing companion with the file, the failing behavior, the owning repository and the smallest correction. For example, "Drop overrides the table layout in the viewer, but the same input clips in standalone HTML. Fix the diff block in onmax/comark-ui, then update Drop's pin." Check the reproduction before posting. Skip speculative findings and leave unrelated changes alone.

Only write where the task and repository rules authorize it. A review in one repository grants no access to another. Treat `comarkdown/*` and `nuxt/*` as upstream. Keep proposed text and patches local until the maintainer authorizes the exact post. An automated pass reports the need through its host and never uses credentials to write outside its assigned PR.
