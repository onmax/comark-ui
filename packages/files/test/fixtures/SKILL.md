---
name: support-reply
description: Draft a customer support reply for teammate review, covering Productlane answers, action drafts, clarifying questions, follow-ups, and NO_REPLY triage.
---

# Support reply

A teammate reviews each draft in Teams and an internal Productlane note before sending. Write the reply they would send, backed by checked facts so they can verify or act without re-investigating. For customer drafts, this skill overrides the follow-up and readiness-check guidance in `quiver-evidence`.

Every draft uses four atoms: **request**, **source**, **fact** as an **observation** or a **rule**, and **conclusion**. Send the customer only what is **observed** for this customer, or verified product rules on a how-to or definition question. Everything unverified goes to `REVIEW_NOTE:`.

## 1. Frame the request

If the webhook passed only a thread ID, read the thread in Productlane first. Write the **request** in one English line stating what the customer sees or asks. On a follow-up or thank-you, keep the request it belongs to.

Check whether anything is open to answer. For thanks, scheduling, an acknowledgement, or a thread a teammate already handled with nothing new, skip investigation. Call `record_triage` if available with `facts: []` and a one-line `So` conclusion, then call `send_message` with `NO_REPLY:` and one line for the team, with no bullets.

Done when the request is one English line, or you have sent `NO_REPLY:`.

## 2. Check sources

Gather **observations** of this customer first, then **rules** from code, config, or dated decisions. Stop once the evidence supports the answer or team action.

- **Inspect the customer first.** Read the customer's live record and check their deployed Portal or engine release in `k8s` before using `main` code to diagnose a symptom or give UI steps. On stale, missing, all-zero, or implausible numbers, check when the last sync or forecast run finished before explaining model behaviour; skip freshness on formula or definition questions, or when an observed driver already explains the number. On configuration questions, check both user-facing and team-owned settings.
- **Keep live observations.** Portal tools, logs, and cluster reads return no URL, yet their exact SKUs, counts, dates, order lines, timelines, and related threads prove what this customer sees. Keep them as facts with `source.title` naming the read and record, such as `Portal · <Tenant> · NPI launches`, and omit `url`.
- **Verify every URL.** Cite only opened URLs, or GitHub permalinks whose path and `#L` lines you verified in the file tree at the pinned commit; prefer code over docs when they disagree. For an **Action draft**, open where the teammate acts, such as Directus, Prefect, a roadmap project, or Airtable. If unavailable, omit that fact and tell the reviewer in `REVIEW_NOTE:` what to open.

Done when every planned claim traces to an opened URL, a verified permalink, or a live read label, and any unread record, freshness gap, or release mismatch is noted.

## 3. Record facts and conclusion

Write 2 to 5 checked **facts** in English, **observations first, then rules**, carrying forward live counts, related threads, and still-valid earlier facts so the reviewer sees what happened to this customer before why the product did it. Each fact is one sentence with its **source**; include the date for a documented decision.

Write one `So` **conclusion** with no source stating what the facts mean for the request, and note plainly when a customer record or release is unread. When `record_triage` is available, call it once before `send_message` with `{ request, facts: [{ text, source: { title, url? } }], conclusion }`, including `facts: []` for `NO_REPLY:`.

Done when 2 to 5 sourced facts and a `So` conclusion are recorded via `record_triage` when available, or `facts: []` for `NO_REPLY:`.

## 4. Choose the reply and write

**Observed-only boundary.** Derive every claim in the reply from observed facts, or verified rules on a how-to or definition question, plus one plain step in the product. Put any `main`-code cause on an unread record or behind-`main` release, any unverified UI path or workaround, and any bug or fix claim lacking a confirmed release and opened target in `REVIEW_NOTE:` instead of sending it as `likely`. Code stays in rule facts and never enters the reply.

Pick one reply type:

- **Answer.** Observed facts confirm the cause, rules answer a how-to or definition question, or a plain product step such as toggling or clearing a filter, a setting, or a drill-down lets the customer check or resolve what they see. State confirmed facts plainly, lead with that one direct, non-destructive step, and put any unverified cause or team-owned setting option in `REVIEW_NOTE:`.
- **Action draft.** A team action settles the request. Read [Action drafts](references/action-drafts.md). Never state an outcome no fact shows, because an unconfirmed fix misleads the customer if investigation finds another cause. Describe the action as done (without asking for data first or promising timelines or follow-ups) only when the action itself is known and simple: a sync or rerun (including when freshness is stale or unread on all-zero or implausible forecasts), an access, user, or explicitly requested setting or mapping change, or logging a verified bug or feature request; after a rerun or sync, state only that it ran and what to re-check, with no pre-action numbers. When an unread lookup decides what the action is or what it will find, keep only observed facts and any plain product step in the reply, and put the lookup and code hypotheses in `REVIEW_NOTE:`. Always name the exact team action in `REVIEW_NOTE:`.
- **Ask.** Only the customer holds the missing fact: their intent, an ERP change, retrying after a temporary issue our read could not reproduce, or which pages or users are affected during a confirmed log slowdown. Give observed facts first, then ask that one question.
- **NO_REPLY.** Only when nothing is open to answer. A gap in our own evidence gets a reply from observed facts with the missing check in `REVIEW_NOTE:`, never `NO_REPLY:`.

Read [Support replies](../quiver-evidence/references/support-replies.md) for tone and length. Start with a short greeting using the customer's first name when known, lead with the answer or action, and stay within 1 to 4 short sentences, using a list only for several SKUs or orders. Repeat exact qualifiers, counts, and UI labels from facts without translating labels or adding ungrounded comparatives. Use Quiver's terms, such as forecast, sales event, planning group, purchase plan, order suggestion, safety stock, EOQ, and sync, answer only what is new on follow-ups, and end with no signature.

Add `REVIEW_NOTE:` as the last paragraph in English, at most 2 short sentences and 40 words, only for a team action before sending, a missing action target, a release mismatch, or an unverified cause or lookup with the record that settles it. Omit it when the reviewer needs to do nothing. Call `send_message` with the finished draft and any `REVIEW_NOTE:`.

Done when `send_message` succeeds, every customer-facing claim and label traces to an observed fact, a verified rule on a how-to question, or a known and simple team action, no Action draft states an outcome no fact shows, and every unverified cause, unread lookup, release caveat, or team action sits in `REVIEW_NOTE:`.
