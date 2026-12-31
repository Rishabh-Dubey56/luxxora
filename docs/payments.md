# Payments

- [Three ways to run](#three-ways-to-run)
- [The sandbox](#the-sandbox)
- [Razorpay test mode](#razorpay-test-mode)
- [Going live](#going-live)
- [How an online payment is checked](#how-an-online-payment-is-checked)
- [When something goes wrong](#when-something-goes-wrong)
- [Refunds](#refunds)
- [Cash on delivery](#cash-on-delivery)
- [What has been tested](#what-has-been-tested)

## Three ways to run

| Mode | Settings | Money |
|---|---|---|
| Sandbox | `RAZORPAY_API_URL` points at `tools/razorpay-sandbox` | None. Nothing leaves your computer |
| Razorpay test | Test keys (`rzp_test_…`), no `RAZORPAY_API_URL` | None. Payments go through Razorpay's servers with test cards |
| Razorpay live | Live keys (`rzp_live_…`), no `RAZORPAY_API_URL` | Real |

With all three `RAZORPAY_*` keys empty the shop offers cash on delivery only. `GET /api/v1/content/config` tells which mode is active.

## The sandbox

`pnpm sandbox` starts it on port 4100. Docker Compose starts it by itself. It implements the parts of Razorpay's public API that the shop uses: orders, payments, capture, refunds with idempotency keys, HMAC signatures and webhooks with event ids. Its payment window says "Sandbox. No real money moves." and has three buttons: pay, decline, and close without paying.

It is a stand-in for development and automated tests, not proof that Razorpay accepts your account. In production the API refuses to start with it, and the sandbox refuses to run with a live key.

## Razorpay test mode

1. In the [Razorpay dashboard](https://dashboard.razorpay.com), switch to **Test mode**. Open **Account & Settings → Websites & API keys** and generate a key. The secret is shown only now, so save it.
2. In `.env`, set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, and choose any long random text for `RAZORPAY_WEBHOOK_SECRET`.
3. Remove `RAZORPAY_API_URL`, `RAZORPAY_SCRIPT_URL` and `PAYMENT_SANDBOX_ORIGIN`, then restart both servers.
4. Pay with one of the [test cards](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) that Razorpay lists.

Payments already work at this point, because the browser's result is checked directly with Razorpay. Webhooks need an address that Razorpay can reach. On your own computer that takes a tunnel, which Razorpay describes under [Validate and test webhooks](https://razorpay.com/docs/webhooks/validate-test).

**Adding the webhook.** Open **Account & Settings → Webhooks → Add New Webhook** ([guide](https://razorpay.com/docs/us/webhooks/setup-edit-payments)):

| Field | Value |
|---|---|
| URL | `https://<your shop>/api/v1/payments/webhook`. The API's own public address works too |
| Secret | The value of `RAZORPAY_WEBHOOK_SECRET` |
| Alert email | Someone who reads it. Razorpay switches a webhook off after 24 hours of failures |
| Events | `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed` |

Test mode and live mode each have their own webhooks.

## Going live

1. Finish Razorpay's account verification and generate **live** keys.
2. Enter the three values in your host's settings and add the webhook in live mode.
3. Deploy, and run `pnpm smoke https://www.example.com`. The last lines must say `on, live mode`.
4. Buy something cheap with a real card. Check that the order turns to Confirmed, that the webhook shows as delivered in the Razorpay dashboard, and that both emails arrive.
5. Refund that order in the dashboard, and check that the money comes back.

Automatic capture in the Razorpay settings can be on or off. The shop captures what is only authorised, and accepts that Razorpay was faster.

## How an online payment is checked

1. `POST /orders` writes the order and a payment row with the amount the server calculated. The stock is held for 30 minutes (`PAYMENT_WINDOW_MINUTES`).
2. `POST /payments/create` creates one Razorpay order for that amount. Opening the window again reuses it.
3. The customer pays in Razorpay's window. Card details never touch the shop.
4. The browser hands over Razorpay's result. `POST /payments/verify` checks the signature, reads the payment from Razorpay, and compares order, amount and currency with our own row.
5. Razorpay reports the same by webhook. Its signature is checked over the exact bytes received. Each event is stored once by its id and processed once.
6. Steps 4 and 5 end in the same function with the order locked. The first one confirms the order, sells the held stock and queues the emails. The second one finds nothing to do.

There is no other way to a paid online order. Staff cannot mark one as paid.

## When something goes wrong

| Case | What happens |
|---|---|
| The card is declined | The order stays open. The customer reads why, gets a message in the account and can try again until the time runs out |
| The customer closes the window | The order stays open and can be paid until the time runs out |
| The browser loses its connection after paying | The webhook confirms the order |
| The webhook is lost | The order is checked with Razorpay before it would be cancelled, and confirmed if it was paid |
| Nobody pays | After the window the order is cancelled, the stock is free again and the items return to the cart |
| The money arrives after that | It is recorded and refunded automatically |
| The same order is paid twice | The second payment is recorded and refunded automatically |
| Amount or order do not match | Nothing is confirmed, and staff get a notification |
| Razorpay does not answer | The customer sees that nothing was charged. Refunds and webhooks are repeated every minute |
| The database is down during a webhook | The API answers with an error, and Razorpay delivers again |

## Refunds

- Staff with `orders:refund` can return all or part of a payment, after confirming their password. Never more than what is left of it.
- Cancelling a paid order refunds it. A return is complete when its refund has been processed.
- Every refund has a key. A lost answer or a double click cannot send money twice.
- If Razorpay answers "pending", the order shows that until the webhook brings the result. The shop also asks Razorpay once an hour. A failed refund notifies staff, who can try again from the order page.
- Refunds made in the Razorpay dashboard are taken over when their webhook arrives.
- For cash on delivery the money goes back outside the system, for example by bank transfer. Recording it here keeps the order and the figures right.

## Cash on delivery

| Step | Who |
|---|---|
| The order is placed with status Pending, and stock is held | Customer |
| It is confirmed with the signed link in the email, the button on the order page, or by phone | Customer, or staff |
| Without confirmation it is cancelled after 48 hours (`COD_CONFIRM_HOURS`) | System |
| It is packed and shipped | Staff |
| On delivery, staff must record whether the courier collected the cash. Only then does it count as paid | Staff |

The limit per order is `COD_MAX_AMOUNT` (₹50,000). `COD_ENABLED=false` turns the method off.

## What has been tested

`apps/api/test/payments.int.test.ts` runs against the sandbox. It covers the cases in the table above except a database outage, and also forged signatures, repeated and simultaneous webhooks, and parallel refunds. `tests/e2e/specs/checkout.spec.ts` pays, declines and retries in a real browser.

Not tested, because it needs your account: Razorpay's own servers, their payment window with real methods, and settlement to a bank account. Do the steps under [Razorpay test mode](#razorpay-test-mode) before going live.
