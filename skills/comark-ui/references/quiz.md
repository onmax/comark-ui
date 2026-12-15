# Lessons and quizzes

comark-quiz adds `::question`, `::poll`, and `::recall` blocks for interactive lessons. A question checks one or more answers and explains each option, a poll collects votes, and a recall card hides an answer until the reader asks for it. Without the script, the prompt, options, and answer disclosure stay readable HTML.

## Syntax

```md
::question{#event-loop-order}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
  > Promise callbacks are microtasks.
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task.

#hint
Two queues are involved.

#explain
After every task, the event loop empties the microtask queue.
::

::poll{#next-lesson}
What should the next lesson cover?

- [ ] Web Workers
- [ ] Streams
::

::recall{#why-microtasks}
Why does a promise callback run before a zero-delay timer?

#answer
Promise callbacks are microtasks, and a timer's callback is a task.
::
```

| Block | Props and slots |
| --- | --- |
| `::question` | `#id`, `multiple`, `shuffle="false"`, `number="false"`, `note` (a field for an answer in the reader's own words, not graded), `columns`, slots `#hint` and `#explain`. |
| `::poll` | `#id`, `multiple`, `closes` (an ISO date; after it the poll shows as closed), `note` (a field for a note with or without a vote; `note="Why?"` sets its placeholder), `columns`. Options are never shuffled. `- [ ] Option {recommended}` (or `{recommended="Our pick"}`) puts that option first with a pill. |
| `::recall` | `#id`, `number="false"`, and the required slot `#answer`. |

- For long options, give each row a short title that names what sets it apart. Readers should be able to compare the titles alone. Under each title, indent a `>` line by two spaces. When choosing between drafts, put the exact text to send there, once and in full. Keep the title in the reader's language and the draft in its original language. Never use the first few words of the draft followed by an ellipsis as the title. Leave short, self-explanatory options on one line.

  ```md
  ::poll{#reply}
  Which reply should we send?

  - [ ] One shared queue
    > I run all the builds on one machine. Short jobs go first so a quick check can finish while the next build waits.
  - [ ] Split the work across machines
    > I send long builds to a second machine so I can keep running tests locally.
  - [ ] Skip this one
  ::
  ```

- Use `columns` (2 to 6, bare means 3) when the options are pictures or short names to compare at a glance, such as photos, screenshots, or designs to pick from: `::poll{#album multiple columns=3}` with options like `- [ ] ![A beach at dusk](c.jpg) Railay`. An option that starts with an image becomes a picture card, with that image cropped on top and the rest as its caption; options without one are text cards, and a `>` line under a poll's card is its description. Give every picture alt text, since the plugin reports one without, and keep the number of options small enough to fill rows. Leave `columns` off for sentences, since long options read better in rows. The grid drops columns on a narrow block by itself.
- Use `note` on a poll when the reader's reason matters, instead of a "My own words" option. Only the reader and the host see it. A host can store and restore a note with `choice: []` when there is no vote. An omitted `note` leaves the note alone; `note: ""` clears it.
- Use `{recommended}` only in a poll, to show your pick: on a question's option it gives the answer away, so the plugin reports it and drops it.
- Mark a right option `[x]` and a wrong one `[ ]`. One right option makes radios and several make checkboxes; `multiple` forces checkboxes even with one. Mark no option in a poll.
- In a `::question`, put a `>` line under an option to say why it is right or wrong. Give every wrong option a reason, since that is the lesson for a reader who picked it.
- A plain newline inside an option's text is a line break in questions and polls. Replacing a space with a plain newline keeps the option's key; a Markdown hard break (two trailing spaces or a backslash) uses a different key. A wrong option that runs onto a second line with no `>` reason is reported, since that line is usually the reason missing its `>`.
- Leave a blank line before `#hint` and `#explain`. Without it, the text above swallows the slot, and the plugin reports it.
- Give every block an `#id`. Hosts save answers by id. Without one the id derives from the prompt and options, changes when you reword them, and the plugin reports it. Keep the id when you reword the prompt.
- Questions and recall cards share one count, so a lesson numbers them 1, 2, 3 down the page. Polls are not numbered.
- Options are shuffled the same way for every reader, so do not write options that point at others by place, such as "All of the above" or "Both A and B". Keep the options about as long as each other, since a right option much longer than the rest is reported.
- Keep a block to six options or fewer. Mark at least one right option in a question, or ask it as a poll. Put no block inside another block's prompt, option, or slot.

The HTML renderer inlines the quiz script and styles. Hosts can listen for `comark-quiz:answer` and `comark-quiz:ready`, and restore answers or results with `comark-quiz:state` (or `window.__comarkQuizState` set before the script runs). In an iframe, `data-quiz-relay` on the lesson's `<html>` relays all three over postMessage to the parent; see [Saving answers](https://comark-ui.onmax.me/quiz#saving-answers) on its page for the event shapes and storage behavior.

## Register

- In `comark-ui`: on, as `quiz`, with optional `{ labels }` for translated UI text and `{ writeIn: true }` to give every poll and question an open field for a written answer.
- Alone: `pnpm add comark @comark/html comark-quiz`, then `createHtmlRenderer({ plugins: [quiz()], components })` with `quiz, { components }` from `comark-quiz/html`. Use the HTML renderer, since the blocks need its inlined script; there are no Vue, React, or Svelte entries.
