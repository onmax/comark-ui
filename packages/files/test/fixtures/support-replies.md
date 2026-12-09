# Support replies

Real Productlane replies from the Quiver team, lightly anonymized. Use them as the bar for a customer-facing draft: the same length, tone and kind of evidence. They are style and reasoning examples, not current facts about any customer; verify the specific SKU, setting or cause before reusing a claim.

What the strongest replies have in common:

- They answer in the customer's language and stay short. Two to five sentences is normal.
- They look before they ask. The team checks the customer's data, settings or product rule first, then names the concrete cause with the SKU, document or field involved.
- When the cause is a product rule, they state the rule, explain why it exists in one sentence, and give the place in Quiver to see or change it.
- When the cause is in the customer's source system, they name the exact record and field to fix.
- When it is a Quiver bug, they say so plainly, own it, and say what happens next.
- They ask at most one question, and only one the team cannot answer itself.
- They carry no signature. The person who sends the reply signs it.

## 1. Product rule with a workaround

Customer: In the purchase plan, when I sort on a supplier I'm missing one item the supplier produces. It hasn't sold anything yet in the US. Is that why? I would like the full overview of all items for each supplier.

Reply:

> Hello {name},
>
> We only show SKUs in the purchase plan that have a suggested purchase order in the coming future. This is to avoid showing lots of rows for one supplier when only 5 of them need an order.
>
> If you want to inspect all SKUs for a given supplier, you can go to Product Insights and search for the supplier's name there.
>
> Does that work like you would expect, or would you like a change to make it better?

## 2. Why two screens show different numbers

Customer (Danish): Inventory Health shows 146 units of demand for item 1016 over the last 6 months, but the product page says 33. How can that be?

Reply:

> Hej {name}
>
> Det er fordi denne SKU er replaced, så vi viser den samlede gennemsnitlige demand på Inventory Health. Vi bør også vise på produktdetaljerne, at den er replaced, så jeg forstår godt, at det forvirrer lidt. Det får vi rettet.

## 3. Explaining a calculated quantity with the customer's numbers

Customer (Danish): For 032F8035, if we propose buying 480 units going forward, shouldn't the MOQ be changed to 480?

Reply:

> Hej {name}
>
> MOQ skal kun ændres til 480 stk., hvis leverandøren kræver mindst 480 stk. pr. ordre. MOQ er minimumsordren.
>
> For 032F8035 er både MOQ og ordremultipel 160 stk. Et forslag på 480 stk. svarer derfor til 3 × 160 stk. Den økonomiske ordrestørrelse (EOQ) på 570 stk. rundes til nærmeste multiple af 160.
>
> Håber det giver mening, ellers siger du bare til!

## 4. Cause found in the source system

Customer: I cannot see PO 26-437 for items 210961 and 210962 in Quiver, but it is there in BC. Could you check?

Reply:

> Hello {name},
>
> I've found the issue: the row in BC does not have a location code for where it's headed. Could you fill in the location, and then I'll run the sync so the PO shows up in Quiver?

## 5. Cause found in the source system, with the exact field

Customer (Danish): We're about to master plan for the US, but nothing appears in September in the purchase orders, even though BC has a PO due in September. It's urgent.

Reply:

> Hej {name},
>
> Jeg har dykket ned i et eksempel, SKU 305200. PO-10140 har dato i september, men den har "Outstanding quantity" = 0. Derfor får vi ikke noget tal ind i Quiver. Det skal rettes i BC.

## 6. Owning a Quiver bug

Customer: A lot of items show no inventory in Quiver. They are dead items we don't forecast, but BC has much more inventory on them than Quiver shows.

Reply:

> Hi {name}
>
> Well spotted. We recently introduced a new version of Inventory Health, and by mistake it did not include items without sales in the past 12 months. It is now fixed.

## 7. Explaining a forecasting rule and offering the tool to handle it

Customer: Every December our sales go up, but the forecast for December doesn't reflect it at all. How do we fix this?

Reply:

> Hello {name},
>
> I looked at product 80080 and understand your concern. If you sell more each December, you want that reflected in the forecast.
>
> We don't automatically assign a seasonal forecast to this product because there are less than 24 months of data. With only one year we can't tell whether the December peak is seasonal; we need to see two Decembers with higher sales to forecast it automatically.
>
> Even so, we can add a sales event to raise the December forecast for 80080. Have you added events before?

## 8. Short configuration answer

Customer: Once I have added shared MOQ for the watches in Quiver, do I need to remove the minimum order quantity on each item card, or does the shared MOQ override it?

Reply:

> Hi {name}
>
> Yes, you need to remove the MOQ on the item card if you don't want each SKU to have an MOQ. The item card MOQ overrides the shared MOQ and forces the order to be larger.

## 9. Explaining an order suggestion from the engine's inputs

Customer: Why does Quiver suggest such a large quantity for item 468688? The lead time is 14 days and the MOQ is 12, so why order 2.6 months of sales (830 units)?

Reply:

> Hi {name}!
>
> The order quantity for 468688 might look higher than expected because it's not driven by MOQ or lead time. We factor in the cost of making each delivery, both admin and transport (currently set to 1000 DKK per order), and weigh it against the holding cost, set at 15%. Balancing those two costs against your demand gives an EOQ of 830 units.
>
> You can see how this is calculated for the product with the EOQ calculator in our docs: https://quiver.productlane.com/docs/planning-concepts/economic-order-quantity

## 10. Explaining why an order suggestion appears

Customer: Why does Quiver say an order of 50,000 is needed in October?

Reply:

> Hi {name},
>
> The order suggestion is triggered because there should be an order within the lead time plus 2× its standard deviation, and there is none. In this case the lead time is 84 days, but the existing order only arrives in 94 days. You can also read it as Quiver suggesting the order you've already placed should arrive a little earlier.
>
> Because the standard deviation is so low (only 2 days), the lead-time check is very strict. The suggestion will stop showing next week, when the placed order falls within the lead-time window.
