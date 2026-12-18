---
title: Quiz
description: Questions, polls, and recall cards for lessons written in Markdown.
tagline: A question, poll, or recall card that checks what a reader learned, and reads without a script.
group: Docs blocks
icon: graduation-cap
blurb: Questions, polls, and recall cards
credits: 'For lessons in the style of <a href="https://github.com/mattpocock/skills/tree/main/skills/productivity/teach">Matt Pocock''s teach skill</a>.'
---

::examples
:::example{label="Question"}
```md
::question{#event-loop-order}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
  > Promise callbacks are microtasks, and the microtask queue empties before the next task.
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task, which waits until the microtask queue is empty.
- [ ] A `requestAnimationFrame` callback
  > It runs before the next paint, after the tasks already queued.

#hint
Two queues are involved. Which one empties first?

#explain
After every task, the event loop runs each queued microtask before it takes the next task, so a promise callback beats a zero-delay timer.
::
```
:::

:::example{label="Poll"}
```md
::poll{#next-lesson}
What should the next lesson cover?

- [ ] Web Workers
- [ ] The `scheduler.yield()` API
- [ ] Streams and backpressure
::
```
:::

:::example{label="Recall"}
```md
::recall{#why-microtasks}
Why does a promise callback run before a zero-delay timer?

#answer
Promise callbacks are microtasks. The event loop empties the microtask queue after every task, before it takes the next one, and a timer's callback is a task.
::
```
:::
::

## Features

- A question is a task list with a reason under each option, answered with a Check button.
- A right answer shows its reason and the explanation. A wrong one shows why it's wrong, with Try again and Show answer.
- Every reader sees the same shuffle, and saved answers still match after the author reorders the options.
- Polls collect votes through a host, and recall cards blur an answer until the reader asks for it.
- Every block is open on the page. Without the script, the options are a plain list and the answer sits in a Show answer disclosure.

## Usage

Write a `::question` with a prompt, then a task list of options: `- [x]` for a right one and `- [ ]` for a wrong one.

::example
```md
::question{#first-callback}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task, which waits for the microtasks.
::
```
::

The prompt, everything before the options, can hold any Markdown, even code blocks.

### Question

#### Reasons

Use a `>` line under an option to say why it's right or wrong. The reader sees it after checking that option, and Show answer reveals them all. Options and reasons can hold inline code, links, images, and citations.

::example
```md
::question{#first-callback-why}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
  > Promise callbacks are microtasks, and the microtask queue empties before the next task.
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task, which waits until the microtask queue is empty.
::
```
::

> [!NOTE]
> A wrong option with no reason adds an issue. When its text runs onto a second line, the issue says that line is probably its reason missing its `>`.

#### Lines

Break an option's text onto a new line, and it shows on its own line, in questions and polls. Replacing a space with a plain newline keeps the option's key and saved answers. A Markdown hard break (two trailing spaces or a backslash) uses a different key than a plain newline.

::example
```md
::poll{#next-lesson-lines}
What should the next lesson cover?

- [ ] Web Workers
  Moving work off the main thread
- [ ] Streams
  Reading a response as it arrives
::
```
::

#### Id

Use the `#id` prop to set the id a host saves answers by. Without one, the id changes with the prompt or options, and the plugin adds an issue.

```md
::question{#event-loop-order}
```

#### Multiple

Use the `multiple` prop to show checkboxes even with one right option, so the control doesn't give away how many are right. Without it, one right option makes radios and several make checkboxes.

::example
```md
::question{#queues-microtasks multiple}
Which of these queue a microtask?

- [x] `queueMicrotask(fn)`
- [ ] `setTimeout(fn, 0)`
  > A timer queues a task.
- [ ] `requestAnimationFrame(fn)`
  > It runs before the next paint, as a frame callback.
::
```
::

#### Shuffle

Use `shuffle="false"` to keep the order you wrote, for options such as a scale.

::example
```md
::question{#then-calls shuffle="false"}
How many times does `then(fn)` call `fn` once the promise resolves?

- [ ] Never
  > A resolved promise calls each `then` callback.
- [x] Once
- [ ] Twice
  > A promise settles once, so each callback runs once.
::
```
::

#### Number

Use `number="false"` to leave the block out of the count. Questions and recall cards share one count down the page, and polls aren't numbered.

::example
```md
::question{#warm-up number="false"}
Is JavaScript in a page single-threaded?

- [x] Yes, on its main thread
- [ ] No, every callback gets a thread
  > Callbacks wait their turn on the main thread.
::
```
::

#### Hint

Use the `#hint` slot to put a hint behind a Hint button.

::example
```md
::question{#first-callback-hint}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task, which waits for the microtasks.

#hint
Two queues are involved. Which one empties first?
::
```
::

#### Explanation

Use the `#explain` slot to add an explanation, which opens after a right answer or Show answer.

::example
```md
::question{#first-callback-explain}
Which callback runs first once the current script ends?

- [x] A resolved promise's `then` callback
- [ ] A `setTimeout(fn, 0)` callback
  > A timer queues a task, which waits for the microtasks.

#explain
After every task, the event loop empties the microtask queue.
::
```
::

> [!NOTE]
> Leave a blank line before `#hint` and `#explain`. Without it, the text above swallows the slot, and the plugin adds an issue.

### Poll

Use `::poll` to collect votes. Its options are a task list with none marked, kept in the order you wrote. Picking one is the vote, with no Check button. Results show after the vote, which the reader can change until voting closes.

::example
```md
::poll{#next-topic}
What should the next lesson cover?

- [ ] Web Workers
- [ ] Streams and backpressure
::
```
::

> [!NOTE]
> A poll needs a host that collects votes, such as [Drop](https://drop.vitehub.dev). Without one, its options show disabled.

#### Long replies

Give each option a short title that tells it apart from the others. Indent a `>` line under the title for the complete reply. Clicking either line selects the option. Editing the description keeps the vote key.

::example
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
::

#### Recommended

Write `{recommended}` after an option to mark your pick. It goes first, whatever order you wrote, with a Recommended pill after its text. Write `{recommended="Our pick"}` to say something else on the pill.

::example
```md
::poll{#next-database}
Which database should the next lesson use?

- [ ] SQLite
- [ ] Postgres {recommended}
- [ ] MongoDB
::
```
::

The mark doesn't change the option's key, so adding or removing it keeps the votes.

> [!NOTE]
> A question gives its answer away with a pill, so `{recommended}` on a question's option adds an issue, and the plugin drops the mark.

#### Multiple

Use the `multiple` prop to show checkboxes, so a reader can vote for several options. Percentages count over voters.

```md
::poll{#next-topics multiple}
```

#### Note

Use the `note` prop to let a reader add a note, such as why they picked an option or what none of them covers. An Add a note button opens a field beside the options. The note is an answer of its own: it goes with the vote, or without one, and it shows under their pick, or under the button when they haven't voted. Write `note="Why this one?"` to put your own words in the field.

```md
::poll{#next-lesson note}
```

Only the reader and the host see a note. Other readers see the counts, as before. Sending again replaces the note, and an empty note takes it back. Like the vote, the field needs a host, so without one, or without the script, it doesn't show.

A `::question` takes `note` too, as a field for an answer in the reader's own words, under "Write your own answer". It needs no host, like the question itself. Check sends a note being written with the answer, and Send note sends it with the answer the reader last checked, or with none before they check one. A written answer isn't graded.

A host that wants every poll and question to take a written answer passes the [`writeIn`](#options) option. Then each one has the field open under its options from the start, with no Add a note button. On a poll it reads "Write your own answer" until the reader votes and "Add a note to your vote" after. A block's `note="..."` still sets its own words, and `note="false"` leaves its field out. Recall cards have no field.

#### Closes

Use the `closes` prop to close voting on an ISO date. After it, the poll shows as closed.

```md
::poll{#next-lesson closes="2026-11-30"}
```

> [!NOTE]
> A `closes` that isn't a date never closes the poll, and adds an issue.

### Cards

Use `columns` on a poll or a question to lay the options out as a grid of cards instead of rows, 2 to 6 across. A bare `columns` means 3. An option that starts with an image is a picture card: the image on top, every card cropped to one shape, the label under it, and the checkbox or radio in a corner. The rest of the option is its caption. Options without an image are cards of text.

::example
```md
::poll{#album multiple columns=3}
Which screenshots go in the album?

- [ ] ![A page before the change](/before.png) Before
- [ ] ![The same page after the change](/after.png) After {recommended}
  > The only one that shows the fix.
- [ ] ![A dashboard of charts](/dashboard.png) Dashboard
::
```
::

The whole card is the label of a real checkbox or radio, so a click anywhere on it picks the option, and the keyboard works as it does for rows. The picked card has a thicker border and a filled mark, not just a color. Columns drop as the block narrows, by the block's own width rather than the window's, so a card never gets smaller than about 8rem, and a phone shows two or one.

Everything else works in cards: `multiple`, `{recommended}`, `shuffle`, `number`, `closes`, `note`, and the results and the right-answer states. A `>` line under an option is the description in a poll, just as in rows, and the reason revealed after checking in a question. A picture needs alt text, since it names the option for a screen reader; the plugin adds an issue for one without.

> [!NOTE]
> A `columns` outside 2 to 6, or one that isn't a number, adds an issue, and the nearest valid number is used. A picture in a card doesn't zoom, since a click picks the card.

### Recall

Use `::recall` to have the reader answer from memory. The `#answer` stays blurred until Show answer. Then I knew it and Not yet record how it went. It takes `#id` and `number` like a question.

::example
```md
::recall{#why-promise-first}
Why does a promise callback run before a zero-delay timer?

#answer
Promise callbacks are microtasks, and a timer's callback is a task.
::
```
::

> [!NOTE]
> A recall card with no `#answer` adds an issue.

## Examples

### A lesson

This lesson explains why `await` doesn't let a page paint with [steps](/steps), a [callout](/github), and [citations](/sources), then checks it with a question and a recall card:

::examples
:::example{label="Lesson"}
```md
A promise callback never runs in the middle of other code. It waits in the microtask queue :cite[1], and the browser empties that queue at a fixed point in each turn of the event loop.

::steps
### A task runs
The current script, or one event handler, runs to its end.

### Microtasks run
Every queued promise callback runs, and so do the ones they queue :cite[1].

### The page may paint
Only now can the browser render, then take the next task :cite[2].
::

> [!TIP]
> A long chain of microtasks keeps the page from painting just like one long task does.

::question{#lesson-paint}
Which line lets the browser paint before the rest of the work runs?

- [x] `await new Promise((r) => setTimeout(r))`
  > The timer's callback is a new task, so the page can paint before it.
- [ ] `await Promise.resolve()`
  > It queues a microtask, and microtasks all run before the page paints.
- [ ] `queueMicrotask(() => next())`
  > A microtask still runs before the browser takes its turn to paint.

#explain
Only a new task gives the browser a turn to paint. Microtasks, however many, run first.
::

::recall{#lesson-drain}
When does the browser run the microtask queue?

#answer
After every task, before it renders or takes the next task :cite[1].
::

::sources
1. [Using microtasks in JavaScript](https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide)
2. [Event loops in the HTML standard](https://html.spec.whatwg.org/multipage/webappapis.html#event-loops)
::
```
:::
::

### Writing the questions

- **Knowledge first, then practice.** Explain the idea with sources, then ask about it while it's fresh. A recall card near the end asks again from memory, which makes it stick.
- **Give every wrong option a reason.** It's the lesson for a reader who picked it, so say what the option gets wrong.
- **Make the options look alike.** Keep them about the same length and form, so the right one doesn't stand out. The plugin reports a right option much longer than the rest.
- **Don't point at other options.** The shuffle breaks "All of the above" and "Both A and B". Write out what you mean.
- **Give each block an id.** Hosts save answers by id, so an edited lesson keeps its readers' answers. Keep the id when you reword the prompt.
- **Cite the claims.** comark-sources' `:cite` works in prompts, options, reasons, and answers.

### Order and keys

Every reader, and the page without its script, sees the same shuffled order. Reordering options or replacing a space in an option with a plain newline keeps saved answers, but editing an option's words resets the answers that picked it.

### Hosting

Opened as a file, a lesson keeps answers in the reader's browser. In [Drop](https://drop.vitehub.dev), answers follow the reader across devices, polls collect votes, and questions show how everyone answered. Other hosts can do the same with the [events](#events) in [Saving answers](#saving-answers).

## Accessibility

A question or poll is a `fieldset` of radios or checkboxes, labelled by its number and prompt, or the prompt alone for a poll. The status line under the options is a live region, so a screen reader hears the verdict once after each check, with the count of answers when a host sends results.

A state never relies on color alone. It also gets an icon, a border, and a tint, and the status line says the verdict in words.

Focus follows what the reader does:

- After Check, focus goes to the first selected option in rendered order on a right answer, or to Try again on a wrong one.
- Try again sends focus to the first option, and Show answer to the first right option.
- Change vote sends focus to the reader's vote.
- Add a note and Edit note send focus to the note field, and sending it or `Escape` sends focus back to the button. With `writeIn`, focus stays in the field. The reader's vote is described by their note.
- On a recall card, Show answer sends focus to the answer.

### Keyboard interactions

| Key | Description |
| --- | --- |
| `Tab`, `Shift+Tab` | Moves focus between the options and the buttons. |
| `Space` | Picks the focused option. In a poll, it casts the vote. |
| `Enter` | On an option, checks a question's answer, or casts a poll's vote. |
| `ArrowDown`, `ArrowRight` | Picks the next radio of a question. In a poll's radios, or in options locked after an answer, it moves focus to the next option without picking it, and wraps around. |
| `ArrowUp`, `ArrowLeft` | Picks the previous radio of a question. In a poll's radios, or in locked options, it moves focus to the previous option without picking it. |

In a poll's note field, `Ctrl+Enter` or `Cmd+Enter` sends the note, and `Escape` closes the field without sending it. With `writeIn`, `Escape` puts back the note last sent.

In right-to-left text, `ArrowLeft` and `ArrowRight` swap.

## API

### Props

#### `::question`

| Prop | Default | Description |
| --- | --- | --- |
| `#id` | Derived from the prompt and options | The block's id, which a host saves answers by. |
| `multiple` | `true` with several right options, else `false` | Shows checkboxes, even with one right option. |
| `number` | `true` | `number="false"` leaves the block out of the count. |
| `shuffle` | `true` | `shuffle="false"` keeps the order you wrote. |
| `note` | — | Adds a field for an answer in the reader's own words, sent with the checked answer or on its own. A value, as in `note="In your words?"`, is the field's placeholder and name. See [Note](#note). |
| `columns` | — | Lays the options out as a grid of cards, 2 to 6 across; bare `columns` is 3. See [Cards](#cards). |

#### `::poll`

| Prop | Default | Description |
| --- | --- | --- |
| `#id` | Derived from the prompt and options | The block's id, as for a question. |
| `multiple` | `false` | Shows checkboxes, with percentages over voters. |
| `closes` | — | An ISO date. After it, the poll shows as closed. |
| `note` | — | Adds a note field, sent with the vote or on its own. A value, as in `note="Why?"`, is the field's placeholder and name. |
| `columns` | — | Lays the options out as a grid of cards, 2 to 6 across; bare `columns` is 3. See [Cards](#cards). |

#### `::recall`

| Prop | Default | Description |
| --- | --- | --- |
| `#id` | Derived from the prompt | The block's id, as for a question. |
| `number` | `true` | `number="false"` leaves the block out of the count. |

### Slots

| Slot | Description |
| --- | --- |
| `#hint` | A question's hint, behind a Hint button. |
| `#explain` | A question's explanation, which opens after a right answer or Show answer. |
| `#answer` | A recall card's answer, blurred until the reader presses Show answer. Required. |

### Options

Pass options under `quiz` in `comarkUi()`, or to `quiz()` when you use the plugin alone. Every word the blocks show is a label you can translate:

```ts
quiz({ labels: { check: "Comprobar", tryAgain: "Otra vez", showAnswer: "Ver respuesta" } });
```

`writeIn: true` gives every poll and question a note field that is open from the start, so a reader can write their own answer instead of picking an option, or add to the one they pick. See [Note](#note).

```ts
quiz({ writeIn: true });
```

| Label | Default |
| --- | --- |
| `check` | `"Check"` |
| `selectAnswer` | `"Select an answer"`, said when Check is pressed with nothing picked |
| `tryAgain` | `"Try again"` |
| `showAnswer` | `"Show answer"` |
| `hint` | `"Hint"` |
| `correct` | `"Correct"` |
| `notQuite` | `"Not quite"` |
| `yourAnswer` | `"Your answer"` |
| `correctAnswer` | `"Correct answer"` |
| `vote`, `votes` | `"{count} vote"`, `"{count} votes"`, under a poll's results |
| `answer`, `answers` | `"{count} answer"`, `"{count} answers"`, under a question's results |
| `changeVote` | `"Change vote"` |
| `knewIt` | `"I knew it"` |
| `notYet` | `"Not yet"` |
| `noHost` | `"Voting needs a host that collects votes."` |
| `closed` | `"Voting closed"` |
| `recommended` | `"Recommended"`, the pill on a poll option marked `{recommended}` |
| `addNote`, `editNote` | `"Add a note"`, `"Edit note"`, the button that opens a poll's note field |
| `notePlaceholder` | `"Add a note to your vote"`, the field's placeholder and name when `note` has no value |
| `sendNote` | `"Send note"` |
| `writeIn` | `"Write your own answer"`, a question's note field, and a poll's open field before a vote with the `writeIn` option |
| `yourNote` | `"Your note"`, read before the note under the reader's pick |

Each label you leave out keeps its English default.

### Saving answers

With no host, each answer stays in the reader's browser, in `localStorage` under `comark-quiz:<path>:<id>`. In a sandboxed frame, where storage throws or forgets, the blocks still work for the visit.

A host such as [Drop](https://drop.vitehub.dev) keeps the answers instead and sends back how everyone answered, through the [events](#events) on `document`.

The server's HTML has what a host needs to check a posted answer: `data-quiz-id` and `data-quiz-kind` on each block, `data-key` on each option, and `data-correct` on a question's right options. A poll's option marked `{recommended}` has `data-recommended`, with its pill's text as the value.

Each poll ends with an empty part, `data-slot="host"`, after its footer. A host fills it with what it keeps for the poll, such as a thread of replies; the blocks never write to it, and it takes no room while empty.

### Events

| Event | Sent by | Detail |
| --- | --- | --- |
| `comark-quiz:ready` | The script, once the page's blocks are in, and again for blocks added later | `{ ids: string[] }` |
| `comark-quiz:answer` | Each block, bubbling and crossing shadow roots | `{ id, kind, choice, correct, first, note? }` |
| `comark-quiz:state` | The host | `{ answers?, results?, voting? }` |

An answer's `choice` holds option keys. A question sends one on every Check, and `choice: []` with `correct: false` on Show answer. A poll sends its choice on every vote, with `correct: null`. A recall card sends `["revealed"]`, then `["knew"]` or `["missed"]`. `first` is true for the first answer to a block on a page view.

A poll or question with a note field, enabled by the `note` prop or `writeIn`, adds `note: string` to an answer when the reader wrote the note: the note with its surrounding whitespace trimmed, up to 500 characters, with its line breaks kept, or `""` for none. It comes with a vote or Check when the field was open and its text changed. Send note includes the poll's current vote or the question's last checked answer, even during a retry. Before any vote, Check, or Show answer it sends `choice: []` and `correct: null`. A host counts no vote for `choice: []` and keeps its note. Each answer's `note` replaces the one before it, so a host stores the latest and treats `""` as no note. An answer without `note`, such as a changed vote, leaves the stored note alone, so a vote in one tab can't put back a note the reader changed in another. A block without a note field sends no `note`.

The state the host sends looks like this:

```ts
document.dispatchEvent(
  new CustomEvent("comark-quiz:state", {
    detail: {
      answers: {
        "event-loop-order": { choice: ["1x9k2ab"], correct: true },
        "next-lesson": { choice: [], note: "Please cover auth" },
      },
      results: { "next-lesson": { counts: { "7ym8b3": 12, "1hxx01f": 30 }, total: 42 } },
      voting: { open: true, notice: "Votes close on Friday" },
    },
  }),
);
```

- **Answers** restore with no motion. For a poll, `choice: []` means no vote, not that the reader has no note. For a question, an empty `choice` takes the answer back unless `correct: false`, which restores Show answer. Once the first state arrives, the script stops using `localStorage`.
- **Notes** come back in a poll's answer as `note`, even if `choice` is empty. The note shows under the reader's pick or in the note row if they haven't voted, and fills the field when they edit it. `note: ""` clears it. Omitting `note` leaves the displayed note alone, so a host that doesn't store notes doesn't wipe one the reader just sent. Send a reader only their own note.
- **Results** show after a question's right answer or Show answer, and after a poll's vote. A poll with `multiple` counts percentages over voters, so send the number of voters as `total`. With a `total` under 2, rows show their bars and no percent.
- **Voters** are optional. Add `voters` to a block's results, keyed like `counts`, to show who picked each option: `voters: { "7ym8b3": [{ name: "Ana", image: "https://example.com/ana.png" }] }`. A row draws up to three faces beside its percent, a picture for an `image` that is an `http(s)` or `data:image/` URL and the name's initial otherwise, then `+N` for the rest of the option's count. Send only people the reader may see.
- **Voting** opens polls. With `open: false`, polls show their results and `notice`, and send no votes. Questions and recall cards still work.

A host whose script runs before the blocks' can't send the event yet, since nothing listens. It sets `window.__comarkQuizState` instead, and the script applies that state when it starts:

```html
<script>
  window.__comarkQuizState = { answers: { "event-loop-order": { choice: ["1x9k2ab"], correct: true } } };
</script>
```

### In a frame

When the lesson renders in an iframe and the host is the page around it, put `data-quiz-relay` on the lesson's `<html>`, with the host's origin as its value, or `*` for any. An absent or empty `data-quiz-relay` leaves the relay off. The script then posts `comark-quiz:ready` and `comark-quiz:answer` to the parent as `{ type, detail }`, and applies `{ type: "comark-quiz:state", detail }` messages from the parent:

```html
<html data-quiz-relay="https://app.example.com">
```

```ts
addEventListener("message", (event) => {
  if (event.origin !== lessonOrigin || event.data?.type !== "comark-quiz:ready") return;
  event.source.postMessage({ type: "comark-quiz:state", detail: state }, lessonOrigin);
});
```

A state the host sends before the frame's script starts is lost, so send it in reply to `comark-quiz:ready`, which the script posts once the blocks are in, and again for blocks added later. With an origin, the script posts only to a parent on it and ignores messages from any other.

### Functions

| Function | Description |
| --- | --- |
| `window.__comarkQuiz.apply(state)` | Does what `comark-quiz:state` does, as a function call. |
| `window.__comarkQuiz.ids()` | Lists the ids of the blocks on the page. |
| `window.__comarkQuizState` | Not a function: state a host sets before the script starts, which it applies when it does. |

### Issues

The plugin adds each problem to `meta.issues`, as [Validation](/guide/validation) describes, and each kind has its own rule in [Doctor](/doctor):

- a question with no `[x]`, or a poll with one
- a question or poll with no options
- a recall card with no `#answer`
- a block with no `#id`, or one another block has
- a right option much longer than the others, which gives it away
- an option such as "All of the above" that points at other options by place, which the shuffle breaks
- a wrong option with no `>` reason
- a wrong option with no reason that runs onto a second line, usually a reason missing its `>`
- a `#explain` or `#hint` swallowed by the text above it, when the blank line before it is missing
- more than six options
- a `columns` that isn't a whole number from 2 to 6, and a picture option with no alt text
- a poll's `closes` that isn't a date
- `{recommended}` on a question's option, which gives the answer away
- a prop or slot the block doesn't have, and a block inside another

### Package

comark-ui brings `comark-quiz` and registers it. To use it alone, install it:

```sh
pnpm add comark @comark/html comark-quiz
```

Register the plugin and pass the renderer's `components`:

```ts
import { createHtmlRenderer } from "@comark/html";
import quiz, { components } from "comark-quiz/html";

const render = createHtmlRenderer({ plugins: [quiz()], components });
```

Only the HTML renderer exists. [Renderers](/guide/renderers) covers using it with other plugins.

## Theme

Each block is styled like shadcn/ui's Card and follows the shared tokens in [Theming](/guide/theming), dark mode included. Only state adds color: primary for a selection, green for right, red for wrong, and a fill for results. The rules sit in a `comark` CSS layer, so any plain rule of yours wins.

### Shared tokens

| Token | Used for |
| --- | --- |
| `--comark-background` | The options and outline buttons |
| `--comark-foreground` | Text |
| `--comark-muted` | The number, reasons, hints, and the counts |
| `--comark-border` | The card, the options, and the line over the explanation |
| `--comark-accent` | Hovered options and buttons, a pressed grade, and the Recommended pill |
| `--comark-ring` | Focus rings |
| `--comark-radius` | Corners, a little rounder on the card and less on the options |
| `--comark-font` | All of it |

### Variables

Set these on `.cqz` or any ancestor, such as `:root`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--cqz-primary` | `--comark-primary` | A selected option, the Check button, a poll vote |
| `--cqz-primary-foreground` | `--comark-primary-foreground` | Text on the Check button, and a checked box's tick |
| `--cqz-correct` | `--comark-success` | A right option's border and tint |
| `--cqz-incorrect` | `--comark-danger` | A wrong pick's border and tint |
| `--cqz-correct-foreground` | `--cqz-correct` at 55% mixed with `--comark-foreground` | Correct icons and verdict text |
| `--cqz-incorrect-foreground` | `--cqz-incorrect` at 55% mixed with `--comark-foreground` | Incorrect icons and verdict text |
| `--cqz-bar` | `--comark-foreground` at 6% | Each option's share of the results |
| `--cqz-bar-strong` | The primary color at 14% | A poll's leading option and the reader's vote |
| `--cqz-surface` | `--comark-foreground` at 2% over `--comark-background` | The card |
| `--cqz-picture-ratio` | `4 / 3` | The shape every picture card is cropped to, such as `1` or `16 / 9` |

A state's tint is 8% of its color.

### Slots and states

Every part has a `data-slot`, and the block and each option a `data-state`:

| Selector | Is |
| --- | --- |
| `[data-slot="root"]` | The block, `.cqz`, with `data-quiz-id`, `data-quiz-kind` (`question`, `poll`, or `recall`), `data-state`, and `data-results` once results show |
| `[data-slot="number"]`, `[data-slot="prompt"]` | The number and the prompt |
| `[data-slot="options"]` | The `fieldset` of options |
| `[data-slot="option"]` | Each option, with `data-key`, `data-state`, `data-correct` on a question's right ones, `data-recommended` on a poll's recommended ones, and `data-leading` on a poll's most chosen |
| `[data-slot="indicator"]` | The radio or checkbox, and the icon that replaces it once answered |
| `[data-slot="label"]`, `[data-slot="rationale"]` | An option's label and its poll description or answer rationale |
| `[data-columns]`, `[data-card]`, `[data-picture]`, `[data-slot="picture"]` | With `columns`: the `fieldset` with the column count, each option as a card (`data-picture` when it starts with an image), and the picture's box, `.cqz-picture`, in which the image is cropped |
| `[data-slot="recommended"]` | The pill at the end of a recommended option's text |
| `[data-slot="verdict"]`, `[data-slot="percent"]`, `[data-slot="bar"]` | An option's label ("Your answer" or "Correct answer"), percent, and fill |
| `[data-slot="voters"]` | The faces of the people who picked an option, each a `.cqz-voter`, when the host sends them |
| `[data-slot="actions"]`, `[data-slot="status"]` | The buttons, and the status line with the verdict and count of answers, read out after each check |
| `[data-slot="hint"]`, `[data-slot="explain"]`, `[data-slot="answer"]` | The slots |
| `[data-slot="note"]`, `[data-slot="note-field"]` | A poll's note area, with its Add a note button, and the `textarea` |
| `[data-slot="mine"]` | The reader's own note, under their pick, or in the note area when they haven't voted |
| `[data-slot="footer"]`, `[data-slot="total"]`, `[data-slot="notice"]` | A poll's footer, with the vote count and the host's notice |
| `[data-slot="reveal"]` | A recall card's answer, blurred until it's shown |

| `data-state` | On |
| --- | --- |
| `idle`, `selected` | A block or option before a check |
| `correct`, `incorrect` | A block after a check, and each checked option |
| `revealed` | A question after Show answer, its right options the reader didn't pick, and a recall card once shown |
| `voted`, `closed` | A poll after a vote or once voting closes, and the reader's options |

Buttons have `data-variant` (`default`, `outline`, `ghost`, or `link`) and `data-action`. `<html>` gets `data-quiz-ready` once the script runs.

A recall card also gets `data-grade` (`knew` or `missed`) once the reader grades it.

### Important rules

Only one declaration uses `!important`. It drops the top and bottom margins of the first and last blocks in the prompt, options, reasons, hint, explanation, and answer. A page's plain paragraph rules would otherwise beat the layer and push the text off the card's edges.

### Example

A brand color for selections and the Check button, and calmer results:

```css
:root {
  --cqz-primary: oklch(0.55 0.2 260);
  --cqz-bar-strong: oklch(0.55 0.2 260 / 0.12);
}
```
