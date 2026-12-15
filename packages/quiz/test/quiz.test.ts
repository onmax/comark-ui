import { renderHtmlFromDocument } from "@comark/html";
import { parseMarkdown } from "comark";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import zoom from "comark-zoom";
import quiz, { components, DEFAULT_LABELS, type QuizOptions } from "../src/html.ts";

async function run(markdown: string, options?: QuizOptions) {
  const document = await parseMarkdown(markdown, { plugins: [quiz(options)] });
  const full = await renderHtmlFromDocument(document, { components });
  return {
    issues: document.meta.issues as string[],
    rules: document.meta.issueRules as Record<string, string>,
    full,
    html: full
      .replace(/<style data-comark-quiz>.*?<\/style>/s, "")
      .replace(/<script>.*?<\/script>/s, ""),
  };
}

const question = (props = "{#event-loop}", options = defaultOptions) =>
  `::question${props}\nWhich callback runs first?\n\n${options}\n\n#hint\nThink about queues.\n\n#explain\nMicrotasks drain first.\n::\n`;
const defaultOptions = [
  "- [x] A promise's `then` callback",
  "  > Promise callbacks are microtasks.",
  "- [ ] A `setTimeout(fn, 0)` callback",
  "  > Timers queue a task.",
  "- [ ] A `requestAnimationFrame` callback",
  "  > It runs before the next paint.",
].join("\n");
const reordered = [
  "- [ ] A `requestAnimationFrame` callback",
  "  > It runs before the next paint.",
  "- [x] A promise's `then` callback",
  "  > Promise callbacks are microtasks.",
  "- [ ] A `setTimeout(fn, 0)` callback",
  "  > Timers queue a task.",
].join("\n");

// Each option row's key, whether it's marked right, and its text without a pill, in the order readers see.
const rows = (html: string) =>
  [
    ...html.matchAll(
      /<div class="cqz-option" data-slot="option" data-key="([\w-]+)" data-state="idle"( data-correct)?[^>]*>.*?<span class="cqz-label" data-slot="label">(.*?)<\/span>/gs,
    ),
  ].map(([, key, correct, label]) => ({
    key,
    correct: Boolean(correct),
    label: label!.replace(/<span class="cqz-pill".*$/s, "").replaceAll(/<[^>]+>/g, ""),
  }));
const ruleOf = (result: Awaited<ReturnType<typeof run>>) =>
  result.issues.map((issue) => result.rules[issue]);

describe("::question", () => {
  it("renders the prompt, options, and slots with the attributes a host maps answers by", async () => {
    const { issues, html } = await run(question());
    expect(issues).toEqual([]);
    expect(html).toMatch(
      /^<div class="cqz" data-comark-frame data-slot="root" data-quiz-id="event-loop" data-quiz-kind="question" data-state="idle">/,
    );
    expect(html).toContain('<span class="cqz-number" data-slot="number"');
    expect(html).toContain(">1.</span>");
    expect(html).toMatch(
      /<fieldset class="cqz-options" data-slot="options" aria-labelledby="[\w-]+-number [\w-]+-prompt">/,
    );
    expect(html).toContain('<div class="cqz-status" data-slot="status" role="status"></div>');
    expect(html).toContain('data-action="check">Check</button>');
    expect(html).toContain('<div class="cqz-hint-body">Think about queues.</div>');
    expect(html).toContain(
      '<div class="cqz-explain" data-slot="explain">Microtasks drain first.</div>',
    );
    const options = rows(html);
    expect(options).toHaveLength(3);
    expect(options.filter((option) => option.correct).map((option) => option.label)).toEqual([
      "A promise's then callback",
    ]);
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    // The script waits for this marker, the block's last child, before it reads a block a page is still loading.
    expect(html).toMatch(/<template class="cqz-end"><\/template><\/div>$/);
  });

  it("reads without a script: the answer key, the rationales, and the explanation sit in a <details>", async () => {
    const { html } = await run(question());
    const details = html.slice(html.lastIndexOf("<details"));
    expect(details).toMatch(
      /^<details class="cqz-disclosure" data-slot="disclosure"><summary class="cqz-button" data-variant="outline">Show answer<\/summary>/,
    );
    expect(details).toContain(
      'Correct answer</span><div class="cqz-key-label">A promise\'s <code>then</code> callback</div>',
    );
    expect(details).toContain("Timers queue a task.");
    expect(details).toContain("Microtasks drain first.");
    // The key's rows don't carry `data-key` or `data-correct`, so a host reading the page finds each option once.
    expect(details).not.toMatch(/data-key|data-correct/);
  });

  it("shuffles the same way every time, whatever order the author wrote", async () => {
    const first = rows((await run(question())).html);
    expect(rows((await run(question())).html)).toEqual(first);
    expect(rows((await run(question("{#event-loop}", reordered))).html)).toEqual(first);
    expect(first.map((option) => option.label)).not.toEqual([
      "A promise's then callback",
      "A setTimeout(fn, 0) callback",
      "A requestAnimationFrame callback",
    ]);
  });

  it("keys each option by its text, so keys survive reordering and a changed id", async () => {
    const keys = (html: string) =>
      Object.fromEntries(rows(html).map((option) => [option.label, option.key]));
    const before = keys((await run(question())).html);
    expect(keys((await run(question("{#event-loop}", reordered))).html)).toEqual(before);
    expect(keys((await run(question("{#other-id}"))).html)).toEqual(before);
    expect(new Set(Object.values(before)).size).toBe(3);
  });

  it("keeps the keys it gave before options could break lines", async () => {
    // Recorded from the release before multi-line options; hosts store answers by these.
    const keys = rows((await run(question())).html).map((option) => option.key);
    expect(keys.toSorted()).toEqual(["15pkdb9", "1o20d45", "ho7ax1"]);
  });

  it("renders a newline inside an option as a line break, keyed like the same option on one line", async () => {
    const broken = await run(
      "::question{#q}\nPick.\n\n- [x] Right\n  on two lines\n- [ ] Wrong\n  > No.\n::",
    );
    expect(broken.issues).toEqual([]);
    expect(broken.html).toContain(
      '<span class="cqz-label" data-slot="label">Right<br>on two lines</span>',
    );
    const one = await run(
      "::question{#q}\nPick.\n\n- [x] Right on two lines\n- [ ] Wrong\n  > No.\n::",
    );
    expect(rows(broken.html).map((option) => option.key)).toEqual(
      rows(one.html).map((option) => option.key),
    );
  });

  it("keeps the author's order with shuffle off", async () => {
    const { html, issues } = await run(question('{#event-loop shuffle="false"}'));
    expect(issues).toEqual([]);
    expect(rows(html).map((option) => option.label)).toEqual([
      "A promise's then callback",
      "A setTimeout(fn, 0) callback",
      "A requestAnimationFrame callback",
    ]);
  });

  it("reads options with and without a paragraph around them", async () => {
    const loose = "::question{#q}\nPick one.\n\n- [x] Right\n\n- [ ] Wrong\n\n  > Because.\n::";
    const tight = "::question{#q}\nPick one.\n\n- [x] Right\n- [ ] Wrong\n  > Because.\n::";
    for (const markdown of [loose, tight]) {
      const { html, issues } = await run(markdown);
      expect(issues).toEqual([]);
      expect(rows(html).map((option) => [option.label, option.correct])).toEqual(
        expect.arrayContaining([
          ["Right", true],
          ["Wrong", false],
        ]),
      );
      expect(html).toContain('data-slot="rationale"');
    }
  });

  it("uses checkboxes for several right options or the multiple prop", async () => {
    const several = await run(
      '::question{#q}\nWhich are falsy?\n\n- [x] `0`\n- [x] `""`\n- [ ] `[]`\n  > Objects are truthy.\n::',
    );
    expect(several.html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(several.html).toContain("data-multiple");
    const one = await run(
      "::question{#q multiple}\nWhich are falsy?\n\n- [x] `0`\n- [ ] `[]`\n  > Objects are truthy.\n::",
    );
    expect(one.html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(one.issues).toEqual([]);
  });

  it("falls back to an id hashed from its text, the same wherever the block sits", async () => {
    const block = question("");
    const alone = await run(block);
    const id = /data-quiz-id="([^"]+)"/.exec(alone.html)![1];
    expect(id).toMatch(/^question-[a-z0-9]+$/);
    const later = await run(`::recall{#r}\nWhy?\n\n#answer\nBecause.\n::\n\n${block}`);
    expect(later.html).toContain(`data-quiz-id="${id}"`);
    expect(ruleOf(alone)).toEqual(["comark/quiz/missing-id"]);
  });

  it("translates every word through the labels option", async () => {
    const { html } = await run(question(), {
      labels: { check: "Comprobar", showAnswer: "Ver respuesta", hint: "Pista" },
    });
    expect(html).toContain(">Comprobar</button>");
    expect(html).toContain("Ver respuesta</summary>");
    expect(html).toContain("Pista</button>");
    expect(html).toContain(
      'data-labels="{&quot;check&quot;:&quot;Comprobar&quot;,&quot;showAnswer&quot;:&quot;Ver respuesta&quot;,&quot;hint&quot;:&quot;Pista&quot;}"',
    );
  });
});

describe("::poll", () => {
  const poll = (props = "{#next-topic}") =>
    `::poll${props}\nWhat should the next lesson cover?\n\n- [ ] Workers\n- [ ] Streams\n- [ ] Caching\n::\n`;

  it("keeps the author's order and waits for a host, with no number and no answer key", async () => {
    const { html, issues } = await run(poll());
    expect(issues).toEqual([]);
    expect(rows(html).map((option) => option.label)).toEqual(["Workers", "Streams", "Caching"]);
    expect(html).not.toContain("cqz-number");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("data-correct");
    expect(html.match(/ disabled>/g)).toHaveLength(3);
    expect(html).toContain(
      '<span class="cqz-notice" data-slot="notice">Voting needs a host that collects votes.</span>',
    );
    expect(html).toContain('<span class="cqz-total" data-slot="total" role="status"></span>');
  });

  it("keeps its keys, and renders a newline inside an option as a line break", async () => {
    expect(rows((await run(poll())).html).map((option) => option.key)).toEqual([
      "45pmq4",
      "10d9pvm",
      "896mm6",
    ]);
    const { html, issues } = await run(
      "::poll{#p}\nPick.\n\n- [ ] Web Workers\n  off the main thread, **in\n  bold**\n- [ ] Streams\n::",
    );
    expect(issues).toEqual([]);
    expect(html).toContain(
      '<span class="cqz-label" data-slot="label">Web Workers<br>off the main thread, <strong>in<br>bold</strong></span>',
    );
    const one = await run(
      "::poll{#p}\nPick.\n\n- [ ] Web Workers off the main thread, **in bold**\n- [ ] Streams\n::",
    );
    expect(rows(html)[0]!.key).toBe(rows(one.html)[0]!.key);
  });

  it("puts an option marked {recommended} first, with a pill and data-recommended", async () => {
    const { html, issues } = await run(
      "::poll{#db}\nWhich database?\n\n- [ ] Postgres\n- [ ] Neon {recommended}\n- [ ] SQLite\n::",
    );
    expect(issues).toEqual([]);
    expect(rows(html).map((option) => option.label)).toEqual(["Neon", "Postgres", "SQLite"]);
    expect(html).toMatch(
      /<div class="cqz-option" data-slot="option" data-key="[\w-]+" data-state="idle" data-recommended="Recommended">/,
    );
    expect(html).toContain(
      '<span class="cqz-label" data-slot="label">Neon<span class="cqz-pill" data-slot="recommended">Recommended</span></span>',
    );
    expect(html.match(/data-recommended/g)).toHaveLength(1);
  });

  it("shows a {recommended} label of the author's, and the labels option's by default", async () => {
    const { html } = await run(
      '::poll{#db}\nWhich database?\n\n- [ ] Postgres\n- [ ] Neon {recommended="My pick"}\n::',
    );
    expect(html).toContain('data-recommended="My pick"');
    expect(html).toContain('<span class="cqz-pill" data-slot="recommended">My pick</span>');
    const translated = await run(
      "::poll{#db}\nWhich database?\n\n- [ ] Postgres\n- [ ] Neon {recommended}\n::",
      { labels: { recommended: "Recomendado" } },
    );
    expect(translated.html).toContain('data-recommended="Recomendado"');
  });

  it("reads {recommended} from a loose option's checkbox paragraph, not its rationale", async () => {
    const { html, issues } = await run(
      '::poll{#db}\nWhich database?\n\n- [ ] SQLite\n\n  > Runs locally. {recommended}\n- [ ] Neon {recommended="Our pick"}\n\n  > Runs on Postgres.\n::',
    );
    expect(issues).toEqual([]);
    expect(rows(html).map((option) => option.label)).toEqual(["Neon", "SQLite"]);
    expect(html).toContain('data-recommended="Our pick"');
    expect(html).toContain('<span class="cqz-pill" data-slot="recommended">Our pick</span>');
    expect(html.match(/data-recommended/g)).toHaveLength(1);
  });

  it("pairs a poll row's short label with its full draft without changing the vote key", async () => {
    const draft = "I run the short jobs first so a quick check doesn't wait behind a build.";
    const plain = poll();
    const { html } = await run(plain.replace("Workers", `Workers\n  > ${draft}`));
    expect(rows(html)).toEqual(rows((await run(plain)).html));
    const id = /<input [^>]*aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}">${draft}</div>`);
    expect(html.match(/aria-describedby=/g)).toHaveLength(1);
  });

  it("shows a clipped reply once in rows and cards without changing its vote key", async () => {
    const start = "We can run the short jobs first and keep one machine free for longer builds";
    const reply = start + " during the day.";
    for (const [layout, end] of [
      ["", "…"],
      [" columns=2", "..."],
    ]) {
      const poll = (detail: string) =>
        run(
          `::poll{#reply${layout}}\nWhich reply?\n\n- [ ] ${start}${end} {recommended}${detail}\n- [ ] Skip\n::`,
        );
      const before = await poll("");
      const { html, issues } = await poll(`\n  > ${start} during the **day**.`);
      expect(issues).toEqual([]);
      expect(rows(html)[0]).toEqual({ ...rows(before.html)[0], label: reply });
      expect(html).toContain("<strong>day</strong>");
      expect(html.split(start)).toHaveLength(2);

      const paragraphs = await poll(`\n  > ${reply}\n  >\n  > Send the results to **everyone**.`);
      expect(rows(paragraphs.html)[0]!.key).toBe(rows(before.html)[0]!.key);
      expect(paragraphs.html).toContain(
        `${reply}<br><br>Send the results to <strong>everyone</strong>.`,
      );
      expect(paragraphs.html.split(start)).toHaveLength(2);
      expect(paragraphs.html).toContain('data-recommended="Recommended"');
    }
  });

  it("keeps a short label and its distinct explanation, even when they start alike", async () => {
    const { html } = await run(
      "::poll{#time columns}\nWhen?\n\n- [ ] Wait…\n  > Waiting gives us time to review.\n- [ ] Now\n::",
    );
    expect(rows(html)[0]!.label).toBe("Wait…");
    expect(html).toContain("Waiting gives us time to review.");
  });

  it("keys a {recommended} option by its text alone", async () => {
    const plain = await run("::poll{#db}\nWhich?\n\n- [ ] Postgres\n- [ ] Neon\n::");
    const marked = await run("::poll{#db}\nWhich?\n\n- [ ] Postgres\n- [ ] Neon {recommended}\n::");
    const keys = (html: string) =>
      Object.fromEntries(rows(html).map((option) => [option.label, option.key]));
    expect(keys(marked.html)).toEqual(keys(plain.html));
    expect(/data-quiz-id="([^"]+)"/.exec(marked.html)![1]).toBe("db");
  });

  it("ends with an empty host part that a host fills, after the footer", async () => {
    const { html } = await run(poll("{#next-topic note}"));
    expect(html).toMatch(
      /<\/div><div class="cqz-host" data-slot="host"><\/div><template class="cqz-end"><\/template><\/div>$/,
    );
    expect(html.indexOf("cqz-host")).toBeGreaterThan(html.indexOf("cqz-footer"));
    expect((await run(question())).html).not.toContain("cqz-host");
  });

  it("adds a note field, hidden until the script shows it, with {note}", async () => {
    const { html, issues } = await run(poll("{#next-topic note}"));
    expect(issues).toEqual([]);
    expect(html).toContain('data-quiz-kind="poll" data-state="idle" data-note');
    const note = /<div class="cqz-note" data-slot="note" hidden>.*?<\/p><\/div>/.exec(html)?.[0];
    expect(note).toMatch(
      /^<div class="cqz-note" data-slot="note" hidden><button type="button" class="cqz-button" data-variant="link" data-action="note" aria-expanded="false" aria-controls="([\w-]+)-note">Add a note<\/button><div class="cqz-note-field" id="\1-note" hidden><textarea class="cqz-textarea" data-slot="note-field" rows="3" maxlength="500" placeholder="Add a note to your vote" aria-label="Add a note to your vote" aria-keyshortcuts="Control\+Enter Meta\+Enter"><\/textarea><div class="cqz-note-actions"><button type="button" class="cqz-button" data-variant="default" data-action="send">Send note<\/button><\/div><\/div><p class="cqz-mine" data-slot="mine" id="\1-mine" hidden><\/p><\/div>$/,
    );
    // The field sits between the options and the footer, and is no option of its own.
    expect(html.indexOf("cqz-note")).toBeGreaterThan(html.indexOf("</fieldset>"));
    expect(html.indexOf("cqz-note")).toBeLessThan(html.indexOf("cqz-footer"));
    expect(rows(html)).toHaveLength(3);
  });

  it("names the note field with the note prop's text, escaped", async () => {
    const { html, issues } = await run(poll('{#next-topic note="Why <this> one?"}'));
    expect(issues).toEqual([]);
    expect(html).toContain(
      'placeholder="Why &lt;this&gt; one?" aria-label="Why &lt;this&gt; one?"',
    );
  });

  it('draws no note field without the prop, or with note="false"', async () => {
    for (const props of ["{#next-topic}", '{#next-topic note="false"}']) {
      const { html, issues } = await run(poll(props));
      expect(issues).toEqual([]);
      expect(html).not.toContain("cqz-note");
      expect(html).not.toContain("data-note");
    }
  });

  it("adds a field for the reader's own words to a question with {note}", async () => {
    const { html, issues } = await run(question("{#event-loop note}"));
    expect(issues).toEqual([]);
    expect(html).toContain('data-quiz-kind="question" data-state="idle" data-note');
    expect(html).toContain(
      'placeholder="Write your own answer" aria-label="Write your own answer" aria-keyshortcuts="Control+Enter Meta+Enter"></textarea>',
    );
    expect(html.indexOf("cqz-note")).toBeGreaterThan(html.indexOf("</fieldset>"));
    expect(html.indexOf("cqz-note")).toBeLessThan(html.indexOf("cqz-actions"));
  });

  it("reports note on a recall card, where it isn't a prop", async () => {
    const source = "::recall{#why note}\nWhy?\n\n#answer\nBecause.\n::\n";
    const { issues, rules, html } = await run(source);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("`note` isn't a prop of `::recall`");
    expect(rules[issues[0]!]).toBe("comark/quiz/unknown-prop");
    expect(html).not.toContain("cqz-note");
  });

  it("translates the note field's words with the labels option", async () => {
    const { html } = await run(poll("{#next-topic note}"), {
      labels: { addNote: "Añadir nota", notePlaceholder: "¿Por qué?", sendNote: "Enviar nota" },
    });
    expect(html).toContain(">Añadir nota</button>");
    expect(html).toContain('placeholder="¿Por qué?"');
    expect(html).toContain(">Enviar nota</button>");
  });

  it("gives every poll and question an open note field with no button, with writeIn", async () => {
    const { html, issues } = await run(poll("{#next-topic}"), { writeIn: true });
    expect(issues).toEqual([]);
    expect(html).toContain('data-quiz-kind="poll" data-state="idle" data-note data-write-in');
    expect(html).not.toContain('data-action="note"');
    expect(html).toContain(
      'placeholder="Write your own answer" aria-label="Write your own answer" aria-keyshortcuts="Control+Enter Meta+Enter"></textarea>',
    );
  });

  it('keeps a block\'s own note words, and leaves out note="false", with the writeIn option', async () => {
    const own = await run(poll('{#next-topic note="Why?"}'), { writeIn: true });
    expect(own.html).toContain(
      'placeholder="Why?" aria-label="Why?" aria-keyshortcuts="Control+Enter Meta+Enter" data-own></textarea>',
    );
    const off = await run(poll('{#next-topic note="false"}'), { writeIn: true });
    expect(off.html).not.toContain("cqz-note");
    expect(off.html).not.toContain("data-write-in");
    const asked = await run(question(), { writeIn: true });
    expect(asked.html).toContain("data-note data-write-in");
    expect(asked.html).not.toContain('data-action="note"');
    const offQuestion = await run(question('{#event-loop note="false"}'), { writeIn: true });
    expect(offQuestion.html).not.toContain("cqz-note");
  });

  it("still accepts the obsolete pickFirst label for compatibility", async () => {
    const { html } = await run(poll("{#next-topic note}"), {
      labels: { pickFirst: "Wähle eine Option" },
    });
    expect(DEFAULT_LABELS.pickFirst).toBe("Pick an option to send your note");
    expect(html).not.toContain(">Wähle eine Option<");
  });

  it("preserves line breaks and vote keys on a recommended option", async () => {
    const source = "::poll{#db}\nWhich?\n\n- [ ] SQLite\n- [ ] Neon\n  Runs on Postgres.";
    const plain = await run(`${source}\n::`);
    const marked = await run(`${source} {recommended}\n::`);
    expect(marked.issues).toEqual([]);
    expect(rows(marked.html)).toEqual(rows(plain.html).toReversed());
    expect(marked.html).toMatch(/Neon<br\s*\/?\s*>Runs on Postgres\.<span class="cqz-pill"/);
  });

  it("renders as closed once its closing date has passed", async () => {
    const { html } = await run(poll('{#next-topic closes="2020-01-01"}'));
    expect(html).toContain('data-state="closed" data-closes="2020-01-01"');
    expect(html).toContain(">Voting closed</span>");
  });
});

describe("::recall", () => {
  it("hides its answer in a <details> until the script upgrades it", async () => {
    const { html, issues } = await run(
      "::recall{#why-microtasks}\nWhy does `then` run before `setTimeout`?\n\n#answer\nMicrotasks drain first.\n::",
    );
    expect(issues).toEqual([]);
    expect(html).toContain('data-quiz-kind="recall"');
    expect(html).toMatch(
      /<div class="cqz-reveal" data-slot="reveal" id="[\w-]+-answer" tabindex="-1"><\/div>/,
    );
    expect(html).toContain(
      '<details class="cqz-disclosure" data-slot="disclosure"><summary class="cqz-button" data-variant="outline">Show answer</summary><div class="cqz-answer" data-slot="answer">Microtasks drain first.</div></details>',
    );
    expect(html).toContain('data-action="knew" aria-pressed="false" hidden>I knew it</button>');
  });

  it("shares one counter with questions, and number=false leaves a block out of it", async () => {
    const { html } = await run(
      [
        question("{#one}"),
        "::poll{#p}\nPick.\n\n- [ ] A\n- [ ] B\n::",
        '::recall{#two number="false"}\nWhy?\n\n#answer\nBecause.\n::',
        "::recall{#three}\nWhy?\n\n#answer\nBecause.\n::",
      ].join("\n\n"),
    );
    expect([...html.matchAll(/data-slot="number"[^>]*>(\d+)\.</g)].map(([, n]) => n)).toEqual([
      "1",
      "2",
    ]);
  });
});

describe("the runtime", () => {
  it("inlines the styles and the script once per document, after the first block", async () => {
    const { full } = await run(`${question("{#a}")}\n\n${question("{#b}")}`);
    expect(full.match(/<style data-comark-quiz>/g)).toHaveLength(1);
    expect(full.match(/<script>/g)).toHaveLength(1);
    expect(full.indexOf("<script>")).toBeLessThan(full.indexOf('data-quiz-id="b"'));
    expect(full).toContain("comark-quiz:answer");
    expect(full).toContain("@layer comark{");
  });

  it("keeps a label from closing the script", async () => {
    const { full } = await run(question(), { labels: { correct: "</script><b>" } });
    const script = full.slice(full.indexOf("<script>") + 8);
    expect(script.indexOf("</script>")).toBe(script.length - 9);
  });
});

describe("issues", () => {
  const cases: [string, string, string][] = [
    ["no-options", "::question{#q}\nPick one.\n::", "`::question` 1 (`#q`) has no options."],
    [
      "no-correct-option",
      "::question{#q}\nPick.\n\n- [ ] A\n  > No.\n- [ ] B\n  > No.\n::",
      "`::question` 1 (`#q`) marks no option `[x]`",
    ],
    [
      "correct-in-poll",
      "::poll{#p}\nPick.\n\n- [x] A\n- [ ] B\n::",
      '`::poll` 1 (`#p`) marks "A" `[x]`, but a poll has no right answer.',
    ],
    ["missing-answer", "::recall{#r}\nWhy?\n::", "`::recall` 1 (`#r`) has no `#answer`"],
    [
      "duplicate-id",
      "::poll{#p}\nPick.\n\n- [ ] A\n- [ ] B\n::\n\n::poll{#p}\nAgain.\n\n- [ ] C\n- [ ] D\n::",
      "`::poll` 2 (`#p`) has the same id as `::poll` 1 (`#p`)",
    ],
    [
      "longest-correct",
      "::question{#q}\nWhat does `await` do?\n\n- [x] It pauses the async function until the promise settles, then resumes it with the value\n- [ ] It blocks\n  > No.\n- [ ] It throws\n  > No.\n::",
      "`::question` 1 (`#q`): the right option",
    ],
    [
      "position-option",
      "::question{#q}\nPick.\n\n- [x] A\n- [ ] B\n  > No.\n- [ ] All of the above\n  > No.\n::",
      '`::question` 1 (`#q`): the option "All of the above" points at other options by place',
    ],
    [
      "missing-rationale",
      "::question{#q}\nPick.\n\n- [x] A\n- [ ] B\n::",
      '`::question` 1 (`#q`): the wrong option "B" doesn\'t say why',
    ],
    [
      "line-break-option",
      "::question{#q}\nPick.\n\n- [x] A\n- [ ] B\n  it's wrong\n::",
      '`::question` 1 (`#q`): the option "B" runs onto a second line',
    ],
    [
      "swallowed-slot",
      "::question{#q}\nPick.\n\n- [x] A\n- [ ] B\n  > No.\n#explain\nBecause.\n::",
      '`::question` 1 (`#q`): `#explain` is inside the option "B"',
    ],
    [
      "too-many-options",
      `::poll{#p}\nPick.\n\n${["A", "B", "C", "D", "E", "F", "G"].map((x) => `- [ ] ${x}`).join("\n")}\n::`,
      "`::poll` 1 (`#p`) has 7 options.",
    ],
    [
      "unknown-prop",
      '::poll{#p random="yes"}\nPick.\n\n- [ ] A\n- [ ] B\n::',
      "`::poll` 1 (`#p`): `random` isn't a prop of `::poll`",
    ],
    [
      "unknown-slot",
      "::question{#q}\nPick.\n\n- [x] A\n- [ ] B\n  > No.\n\n#explanation\nWhy.\n::",
      "`::question` 1 (`#q`): `#explanation` isn't a slot of `::question`, so it's dropped. Did you mean `#explain`?",
    ],
    [
      "invalid-closes",
      '::poll{#p closes="next week"}\nPick.\n\n- [ ] A\n- [ ] B\n::',
      '`::poll` 1 (`#p`): `closes` "next week" isn\'t a date',
    ],
    [
      "recommended-in-question",
      "::question{#q}\nPick.\n\n- [x] A {recommended}\n- [ ] B\n  > No.\n::",
      '`::question` 1 (`#q`): the option "A" is marked `{recommended}`',
    ],
    [
      "nested-block",
      "::recall{#r}\nWhy?\n\n#answer\n:::poll{#p}\nPick.\n\n- [ ] A\n- [ ] B\n:::\n::",
      "`::poll` 1 sits inside `::recall` 1",
    ],
  ];
  for (const [kind, markdown, start] of cases)
    it(`reports ${kind} under its rule, naming the block`, async () => {
      const result = await run(markdown);
      expect(ruleOf(result)).toEqual([`comark/quiz/${kind}`]);
      expect(result.issues[0]).toContain(start);
    });

  it.each(["", "\n"])(
    "reports and drops {recommended} from a question (blank line: %j)",
    async (blank) => {
      const result = await run(
        `::question{#q}\nPick.\n\n- [x] A {recommended}\n${blank}  > Yes.\n- [ ] B\n  > No.\n::`,
      );
      expect(ruleOf(result)).toEqual(["comark/quiz/recommended-in-question"]);
      const { html } = result;
      expect(html).not.toMatch(/data-recommended|cqz-pill/);
    },
  );

  it("reports two blocks without ids that hash to one id, besides each missing id", async () => {
    const block = "::poll\nPick.\n\n- [ ] A\n- [ ] B\n::";
    const result = await run(`${block}\n\n${block}`);
    expect(ruleOf(result)).toEqual([
      "comark/quiz/missing-id",
      "comark/quiz/missing-id",
      "comark/quiz/duplicate-id",
    ]);
    expect(result.issues[2]).toContain("`::poll` 2 has the same id as `::poll` 1");
  });

  it("renders a block it can't read without throwing", async () => {
    const { html } = await run(
      "::question\n::\n\n::poll\n::\n\n::recall\n::\n\n::question{#q}\nPick.\n\n- [ ] A\n- [ ] B\n::",
    );
    expect(html.match(/class="cqz"/g)).toHaveLength(4);
    // A question with no right option can't be checked, so it has no Check button.
    expect(html).not.toContain('data-action="check"');
  });

  it("renders a nested block as its content", async () => {
    const { html } = await run(
      "::recall{#r}\nWhy?\n\n#answer\n:::poll{#p}\nPick.\n\n- [ ] A\n- [ ] B\n:::\n::",
    );
    expect(html.match(/data-quiz-id=/g)).toHaveLength(1);
    expect(html).toContain("Pick.");
  });
});

describe("columns", () => {
  const album = (props = "{#album multiple columns=3}") =>
    `::poll${props}\nWhich photos go in the album?\n\n- [ ] ![Two people in front of a temple by a river](a.jpg) Wat Arun\n- [ ] ![A selfie by a stove](b.jpg) Cooking class {recommended}\n  > The only one with both of us.\n- [ ] ![A beach at dusk](c.jpg) Railay\n- [ ] Just words\n::\n`;
  const card = (html: string, text: string) =>
    new RegExp(
      `<div class="cqz-option"[^>]*>(?:(?!<div class="cqz-option").)*?${text}.*?<span class="cqz-bar"`,
      "s",
    ).exec(html)?.[0] ?? "";

  it("renders a poll's options as cards in a grid, a picture above its caption", async () => {
    const { html, issues } = await run(album());
    expect(issues).toEqual([]);
    expect(html).toContain('<fieldset class="cqz-options" data-slot="options" data-columns="3"');
    const wat = card(html, "Wat Arun");
    expect(wat).toContain(" data-card");
    expect(wat).toContain(" data-picture");
    expect(wat).toMatch(
      /<span class="cqz-picture" data-slot="picture"><img src="a\.jpg" alt="Two people in front of a temple by a river"[^>]*><\/span><span class="cqz-label" data-slot="label">Wat Arun<\/span>/,
    );
    // The indicator is a real checkbox, before the picture, inside the one label that makes the card clickable.
    expect(wat).toMatch(
      /<label class="cqz-choice"><span class="cqz-indicator"[^>]*><input class="cqz-input" type="checkbox"/,
    );
    expect(wat.indexOf("cqz-indicator")).toBeLessThan(wat.indexOf("cqz-picture"));
  });

  it("makes a text-only option a card with no picture", async () => {
    const { html } = await run(album());
    const words = card(html, "Just words");
    expect(words).toContain(" data-card");
    expect(words).not.toContain("data-picture");
    expect(words).not.toContain("cqz-picture");
  });

  it.each(["#album", ""])("keeps vote identity when only the layout changes (%s)", async (id) => {
    const poll = (columns: string) => {
      const props = [id, columns].filter(Boolean).join(" ");
      return `::poll${props ? `{${props}}` : ""}\nWhich views?\n\n- [ ] ![Front view](front.jpg) Front\n- [ ] ![Side view](side.jpg) Side\n- [ ] ![Rear view](rear.jpg)${id ? "" : " Rear"}\n- [ ] None of these\n::`;
    };
    const row = (await run(poll(""))).html;
    const grid = (await run(poll("columns=2"))).html;
    const identity = (html: string) => html.match(/data-(?:quiz-id|key)="[^"]+"/g);
    expect(grid).toContain('data-columns="2"');
    expect(identity(row)).toHaveLength(5);
    expect(identity(grid)).toEqual(identity(row));
  });

  it("keeps the legacy generated ID and option keys for an unchanged image-only row poll", async () => {
    const { html } = await run(
      "::poll\nWhich photo should we use?\n\n- [ ] ![Temple](temple.jpg)\n- [ ] ![Beach](beach.jpg)\n::",
    );
    expect(html).toContain('data-quiz-id="poll-1uwab5l"');
    expect(rows(html).map(({ key }) => key)).toEqual(["ztntfp", "ztntfp-2"]);
  });

  it("gives image-only polls distinct generated IDs in the card layout", async () => {
    const polls = (props: string) =>
      [
        ["temple.jpg", "beach.jpg"],
        ["forest.jpg", "mountain.jpg"],
      ]
        .map(
          ([first, second]) =>
            `::poll${props}\nWhich photo should we use?\n\n- [ ] ![Photo 1](${first})\n- [ ] ![Photo 2](${second})\n::`,
        )
        .join("\n\n");
    const ids = async (props: string) =>
      Array.from(
        (await run(polls(props))).html.matchAll(/data-quiz-id="([^"]+)"/g),
        ([, id]) => id,
      );
    const cards = await ids("{columns=2}");
    expect(cards).toHaveLength(2);
    expect(new Set(cards).size).toBe(2);
    expect(cards).not.toContain("poll-1uwab5l");
    expect(await ids("{columns=3}")).toEqual(cards);
  });

  it("keeps each picture's key when options with the same caption are reordered", async () => {
    const front = "- [ ] ![Front view](front.jpg) Proposal";
    const side = "- [ ] ![Side view](side.jpg) Proposal";
    const byImage = async (options: string[]) => {
      const { html } = await run(
        `::poll{#proposal columns=2}\nWhich view?\n\n${options.join("\n")}\n::`,
      );
      return Object.fromEntries(
        Array.from(
          html.matchAll(/data-key="([\w-]+)"[^>]* data-picture>.*?<img src="([^"]+)"/gs),
          ([, key, src]) => [src!, key!],
        ),
      );
    };
    const before = await byImage([front, side]);
    expect(Object.keys(before)).toEqual(["front.jpg", "side.jpg"]);
    expect(before["front.jpg"]).not.toBe(before["side.jpg"]);
    expect(await byImage([side, front])).toEqual(before);
  });

  it("keeps {recommended} first with its pill, and shows a poll card's detail", async () => {
    const { html } = await run(album());
    expect(rows(html)[0]!.label).toBe("Cooking class");
    const cooking = card(html, "Cooking class");
    expect(cooking).toContain('data-recommended="Recommended"');
    expect(cooking).toContain('<span class="cqz-pill" data-slot="recommended">Recommended</span>');
    expect(cooking).toMatch(
      /<div class="cqz-rationale" data-slot="rationale"[^>]*>.*The only one with both of us\./s,
    );
    expect(html.match(/data-slot="rationale"/g)).toHaveLength(1);
  });

  it("uses radios without multiple, and keeps a question's rationales for checking", async () => {
    const { html, issues } = await run(
      "::question{#q columns}\nWhich shows the temple?\n\n- [x] ![A temple](a.jpg) Wat Arun\n  > Yes.\n- [ ] ![A beach](c.jpg) Railay\n  > No.\n::",
    );
    expect(issues).toEqual([]);
    expect(html).toContain('data-columns="3"');
    expect(html).toContain('type="radio"');
    expect(html).toContain("cqz-key-item");
    expect(html.match(/data-picture/g)).toHaveLength(2);
    expect(html.match(/data-correct/g)).toHaveLength(1);
  });

  it("takes any columns from 2 to 6, and a bare columns means 3", async () => {
    for (const [value, written] of [
      ["2", "columns=2"],
      ["6", 'columns="6"'],
      ["3", "columns"],
    ] as const) {
      const { html, issues } = await run(album(`{#album ${written}}`));
      expect(issues).toEqual([]);
      expect(html).toContain(`data-columns="${value}"`);
    }
    const off = await run(album('{#album columns="false"}'));
    expect(off.issues).toEqual([]);
    expect(off.html).not.toContain("data-columns");
    expect(off.html).not.toContain("data-card");
  });

  it("reports a columns outside 2 to 6 and uses the nearest one, and never throws", async () => {
    for (const [written, used] of [
      ["columns=1", "2"],
      ["columns=9", "6"],
      ["columns=2.5", "3"],
      ["columns=wide", "3"],
    ] as const) {
      const result = await run(album(`{#album ${written}}`));
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toContain("`::poll` 1 (`#album`)");
      expect(result.issues[0]).toContain("`columns`");
      expect(result.rules[result.issues[0]!]).toBe("comark/quiz/invalid-columns");
      expect(result.html).toContain(`data-columns="${used}"`);
    }
  });

  it("reports a picture with no alt text, once per option", async () => {
    const { issues, rules, html } = await run(
      "::poll{#p columns=2}\nPick.\n\n- [ ] ![](a.jpg) Wat Arun\n- [ ] ![Fine](b.jpg) Railay\n- [ ] ![](c.jpg)\n::",
    );
    expect(issues).toHaveLength(2);
    expect(issues[0]).toContain('"Wat Arun" has no alt text');
    expect(issues[1]).toContain('"c.jpg" has no alt text');
    expect(issues.map((issue) => rules[issue])).toEqual([
      "comark/quiz/picture-alt",
      "comark/quiz/picture-alt",
    ]);
    expect(html.match(/data-picture/g)).toHaveLength(3);
  });

  it("gives different image-only cards different keys", async () => {
    const { html } = await run(
      "::poll{#p columns=2}\nPick.\n\n- [ ] ![Temple](a.jpg)\n- [ ] ![Beach](b.jpg)\n::",
    );
    const keys = [...html.matchAll(/data-key="([\w-]+)"/g)].map((m) => m[1]);
    expect(new Set(keys).size).toBe(2);
  });

  it("doesn't treat a picture after the words as a picture card", async () => {
    const { html, issues } = await run(
      "::poll{#p columns=2}\nPick.\n\n- [ ] Wat Arun ![temple](a.jpg)\n- [ ] Railay\n::",
    );
    expect(issues).toEqual([]);
    expect(html).not.toContain("data-picture");
    expect(html.match(/data-card/g)).toHaveLength(2);
  });

  it("is a prop of ::question and ::poll only", async () => {
    const { issues, rules } = await run("::recall{#r columns=2}\nWhy?\n\n#answer\nBecause.\n::");
    expect(issues).toHaveLength(1);
    expect(rules[issues[0]!]).toBe("comark/quiz/unknown-prop");
  });

  it("keeps a card's picture out of the zoom, whichever plugin runs first", async () => {
    for (const plugins of [
      [quiz(), zoom()],
      [zoom(), quiz()],
    ]) {
      const document = await parseMarkdown(album(), { plugins });
      const html = await renderHtmlFromDocument(document, { components });
      const rows = await parseMarkdown(album("{#album multiple}"), { plugins });
      const plain = await renderHtmlFromDocument(rows, { components });
      expect(html).not.toMatch(/<img[^>]*data-zoom/);
      expect(plain).toMatch(/<img[^>]*data-zoom/);
    }
  });

  it("renders every block without columns exactly as before", async () => {
    const source = readFileSync(new URL("./fixtures/rows.md", import.meta.url), "utf8");
    const golden = readFileSync(new URL("./fixtures/rows.golden", import.meta.url), "utf8");
    const { html, issues } = await run(source);
    expect(issues).toEqual([]);
    expect(html).toBe(golden);
    expect(html).not.toMatch(/data-columns|data-card|data-picture|cqz-picture/);
  });
});
