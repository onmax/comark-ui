---
title: Library ownership
description: Fix a reproducible problem in the library that owns it, test it there, and move the consumers that gain.
icon: scale
keywords: ownership, upstream, release order, pins, workaround, code review, Pullfrog, ViteHub, Drop, readerly, Tiny
tagline: Your agent fixes a bug where it lives, proves it without the app, and updates the projects that use the library.
---

[Install the library-ownership skill](/skills#install).

## What it does

A wide diff row clips in Drop. Does it also clip in standalone HTML? If it does, the block is wrong: fix it in comark-ui, add the test there, and update Drop once the fix ships. If only Drop's viewer clips it, fix the viewer.

The skill gives your agent the same check for libraries primarily authored by onmax in onmax, vite-hub or words-with-agents, from ViteHub storage to readerly output and the Tiny parsers. It ends with an index of what each library owns. Libraries that others own, such as Comark, Nuxt, Nitro and H3, are out of scope: your agent keeps those fixes local and contacts no one.

## When to use it

Ask "Use the library-ownership skill to check which project should fix this." Reviewers that read your repository's `AGENTS.md` can apply the same rule.

For help writing a block, use the [comark-ui skill](/guide/agents). To show a visible fix, use [Before/after evidence](/skills/before-after-evidence).

## It's working if

- The regression test reproduces the failure in the library, with no app around it.
- When two projects need changes, link the pull requests where visibility allows and state which one lands first.
- Each consumer that gains updates its dependency and lockfile together.
- A workaround you must keep links to the owner's pull request and says when to remove it.
