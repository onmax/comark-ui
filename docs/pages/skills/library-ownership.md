---
title: Library ownership
description: Find the repository that owns a change to Comark, comark-ui, Drop or ViteHub and the consumers that need an update.
icon: scale
keywords: ownership, upstream, release order, pins, workaround, code review, Pullfrog
tagline: Your agent checks where a bug first appears and names the test and companion changes that belong with the fix.
---

::skill{name="library-ownership"}
::

## What it does

A wide diff row clips in Drop. Does it also clip in standalone HTML? If it does, fix the block in comark-ui and update Drop once the fix ships. If only the shared viewer clips it, fix the viewer in Drop.

The skill gives your agent a similar check for each public contract, from Comark syntax to ViteHub storage. It follows the dependencies involved in your change. For instance, both Drop and ViteHub use comark-ui.

## When to use it

Ask “Use the library-ownership skill to check which project should fix this diff row.” Pullfrog also uses the guide to flag changes in the wrong project and missing companion changes.

For help writing a block, use the [comark-ui skill](/guide/agents). To show a visible fix, use [Before/after evidence](/skills/before-after-evidence).

## It's working if

- The regression test reproduces the problem in the project that owns the fix.
- When two projects need changes, each pull request links to the other and says which one needs to land first.
- Each consumer that needs the fix updates its dependency and lockfile together.
- A temporary workaround links to the tracking issue or pull request and says when to remove it.
