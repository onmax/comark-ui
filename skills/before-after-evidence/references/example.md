The invite dialog now says what's wrong with an address, and waits for a valid one before it sends.

Open **Settings › Members**, select **Invite**, type `maria@acme`, and press Tab.

::compare{title="Invite dialog with an incomplete address"}
:::screenshot{src="https://comark-ui.onmax.me/skill-invite-before.png" alt="Invite dialog with a red email field and no message" viewport="640x420"}
::::annotation{x=8.3 y=42.9 w=60.6 h=12.8 color="red"}
Nothing says what to fix.
::::
:::

:::screenshot{src="https://comark-ui.onmax.me/skill-invite-after.png" alt="Invite dialog with an error under the email field and a disabled Send invite button" viewport="640x420" href="https://pr-218.preview.acme.example/settings/members"}
::::annotation{x=72 y=71.8 w=19.7 h=11.5 color="green"}
Disabled until the address is valid.
::::
:::
::

::diff{line=42 label="The change"}
```tsx [src/members/InviteDialog.tsx]
<input id="email" aria-invalid={invalid} value={email} onChange={edit} />
<button className="primary" onClick={send}>Send invite</button>
```
```tsx
<input id="email" aria-invalid={invalid} aria-describedby="email-error" value={email} onChange={edit} />
{invalid && <p id="email-error" className="error">Add the domain, like {suggestion}</p>}
<button className="primary" onClick={send} disabled={invalid}>Send invite</button>
```
::

::pull{title="Code changes" href="https://github.com/acme/app/pull/218"}
````diff
diff --git a/src/members/InviteDialog.tsx b/src/members/InviteDialog.tsx
--- a/src/members/InviteDialog.tsx
+++ b/src/members/InviteDialog.tsx
@@ -42,2 +42,3 @@ export function InviteDialog() {
-<input id="email" aria-invalid={invalid} value={email} onChange={edit} />
-<button className="primary" onClick={send}>Send invite</button>
+<input id="email" aria-invalid={invalid} aria-describedby="email-error" value={email} onChange={edit} />
+{invalid && <p id="email-error" className="error">Add the domain, like {suggestion}</p>}
+<button className="primary" onClick={send} disabled={invalid}>Send invite</button>
````
::
