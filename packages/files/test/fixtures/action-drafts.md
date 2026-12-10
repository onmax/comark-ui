# Action drafts

Real Productlane replies from the Quiver team where the reply depended on a team action, with the review note the draft carries. About a quarter of answered customer questions need one: a sync, a rerun, a new user or access, a mapping or setting change, or a logged request. The reviewer does the action and sends the reply; the card shows the note apart from it.

## 1. Run a sync

Customer (Danish): Will you sync Quiver?

> Hej {name}
>
> Jeg har startet en opdatering af dataene nu. Den er færdig om cirka 30 minutter.
>
> REVIEW_NOTE: Before sending, start the data sync for this customer.

## 2. Create a user

Customer: Could you add Sarah to our platform? sarah@example.com

> Hey {name}!
>
> Of course. I've added her as a read-only user and she'll get an email with her login. Let me know if she should be able to change things, and I'll give her the same access as you.
>
> REVIEW_NOTE: Before sending, create sarah@example.com as a read-only Portal user and send her the login email.

## 3. Grant access a manager approved

Customer: Please give me access to D601 Grodzisk, it's okay for Lasse.

> Hi {name},
>
> You now have access to D601.
>
> REVIEW_NOTE: Before sending, give this user access to the D601 planning group. The approval is from Lasse in this thread; confirm he can approve it.

## 4. Log a feature request

Customer: I removed a one-off order from the history, but the NPI forecast still includes it. Is there really no way to exclude it?

> Hi {name},
>
> Unfortunately not yet: an active NPI forecast doesn't use the historical data, so removing the order there has no effect on it. It makes good sense, so I've added it to our development roadmap.
>
> REVIEW_NOTE: Before sending, add "exclude one-off orders from NPI forecasts" to the roadmap, or edit the last sentence.

## 5. Change a mapping

Customer: Could you use requested_delivery_date as the sales order date instead?

> Hi {name},
>
> Yes, we'll use requested_delivery_date from the next data run.
>
> REVIEW_NOTE: Before sending, change the sales order date mapping to requested_delivery_date in this customer's ingestion model, or make sure someone will before the next run.

