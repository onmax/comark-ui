# Blocks for before/after evidence

Comark UI provides the comparison, comment and diff blocks. Drop adds the live preview tour. The comark-ui skill (`vp dlx skills add onmax/comark-ui`) documents every block in full.

## `::compare`

Two `:::screenshot` blocks inside, before then after. They're titled Before and After unless they set `title`, and their notes are numbered across both.

| Prop | What it does |
| --- | --- |
| `title` | Names the comparison for screen readers. |
| `mode` | `columns` (default) side by side, or `slider`: one image that fills the text column, with a divider to drag and no zoom. Use `slider` when the change is small and in the same spot, such as one label. |

## Live Drop preview

Drop provides `::before-after`. It wraps the same two screenshots as `::compare`. Use the selector from the after page and the actual URLs you captured.

```md
::before-after{target="#status-filter" title="Filter orders by status beside search" priority=10}
:::screenshot{src="./before.png" alt="Orders toolbar with search" viewport="1280x900" href="https://main.example/orders"}
:::

:::screenshot{src="./after.png" alt="Status filter beside order search" viewport="1280x900" href="https://pr.example/orders"}
:::
::
```

## Comments

Mark a replacement with `:suggestion[Save draft]{from="Save" note="Clarify that this keeps the draft private."}`. Omit `from` for an insertion. Leave the new text empty for a deletion. For a question, use `:comment[one hour]{note="Is that enough time to review?"}`. Mark each span once in a paragraph or list item.

## `:::screenshot`

| Prop | What it does |
| --- | --- |
| `src` | Required. The image URL. |
| `alt` | Required. What the image shows, in one phrase. |
| `viewport` | The capture's size, like `640x420`. Set the same on both sides; a compare reports a mismatch. |
| `href` | The page you captured, such as the preview deployment, linked by its host above the image. |
| `title` | A heading above the image, in place of Before or After. |

Other Markdown inside the block, after its annotations, becomes the caption.

## Annotations

Use `::::annotation` directly inside a screenshot. Its content is the note, in Markdown.

| Prop | What it does |
| --- | --- |
| `x` `y` `w` `h` | Required. The marked rectangle as percentages of the image, without `%`. |
| `mark` | `box` (default), `circle`, `underline`, `line`, `highlight`, `bracket`, `cross`, `check`, or `none`. |
| `color` | `red` for a problem, `green` for the fix, `amber` for a warning, `violet` (default) to point something out, `gray`, or a hex color. |
| `side` | `top` or `bottom` moves the note into the margin with an arrow; in a side-by-side compare, `left` and `right` notes join the numbered list. |

Notes without a `side` are numbered under their image, which is the clearest default in a compare.

## `::diff`

Two fenced blocks inside, the file before and after, starting at the same line.

````md
::diff{line=42 label="The change"}
```tsx [src/members/InviteDialog.tsx]
<button onClick={send}>Send invite</button>
```
```tsx
<button onClick={send} disabled={invalid}>Send invite</button>
```
::
````

`line` is the file's line number of the first line in both blocks. Keep a diff to the few lines that caused the change; the pull request has the rest.

## `::pull`

The pull request's whole diff, closed until the reader opens it. Paste the output of `git diff --src-prefix=a/ --dst-prefix=b/ --submodule=short origin/main...HEAD` into the fence as it is; wrap it in more backticks than any fence inside the diff.

`````md
::pull{title="Code changes" href="https://github.com/acme/app/pull/218"}
:::scope{title="Invite dialog"}
The email field says what's missing and Send waits for a valid address.
````diff
diff --git a/src/members/InviteDialog.tsx b/src/members/InviteDialog.tsx
--- a/src/members/InviteDialog.tsx
+++ b/src/members/InviteDialog.tsx
@@ -42,2 +42,3 @@ export function InviteDialog() {
-<input id="email" aria-invalid={invalid} value={email} onChange={edit} />
+<input id="email" aria-invalid={invalid} aria-describedby="email-error" value={email} onChange={edit} />
+{invalid && <p id="email-error" className="error">Add the domain, like {suggestion}</p>}
 <button className="primary" onClick={send}>Send invite</button>
````
:::
::
`````

`title` is the heading on the closed card, `href` the pull request, and `open` starts it open. Split the diff into `:::scope`s by intent, as [Scopes](https://comark-ui.onmax.me/diff/pull#scopes) on the block's page says.
