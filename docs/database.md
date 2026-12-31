# Database

PostgreSQL 16, described in [`prisma/schema.prisma`](../prisma/schema.prisma) and created by the migrations in [`prisma/migrations`](../prisma/migrations). There are 43 models. Rules that Prisma cannot express are plain SQL at the end of the first migration.

- [The main tables](#the-main-tables)
- [Every table](#every-table)
- [Rules the database enforces](#rules-the-database-enforces)
- [Transactions and locks](#transactions-and-locks)
- [Indexes](#indexes)
- [What happens on delete](#what-happens-on-delete)
- [Secrets and personal data](#secrets-and-personal-data)
- [Changing the schema](#changing-the-schema)
- [Seeding](#seeding)
- [Backup and restore](#backup-and-restore)

## The main tables

```mermaid
erDiagram
  User ||--o{ UserRole : has
  Role ||--o{ UserRole : ""
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : ""
  User ||--o{ Session : "signs in"
  Session ||--o{ RefreshToken : rotates
  User ||--o{ Address : saves
  User ||--o| Cart : owns
  User ||--o| Wishlist : owns
  Cart ||--o{ CartItem : holds
  Wishlist ||--o{ WishlistItem : holds
  Category ||--o{ Category : contains
  Category ||--o{ Product : lists
  Brand ||--o{ Product : makes
  Product ||--o{ ProductVariant : "comes as"
  Product ||--o{ ProductImage : shows
  ProductVariant ||--|| Inventory : "is stocked"
  ProductVariant ||--o{ StockMovement : records
  ProductVariant ||--o{ CartItem : ""
  User ||--o{ Order : places
  Order ||--|{ OrderItem : "keeps a copy of"
  Order ||--o{ OrderEvent : timeline
  Order ||--o{ Shipment : ships
  Order ||--o{ ReturnRequest : ""
  ReturnRequest ||--|{ ReturnItem : ""
  Order ||--|{ Payment : "is paid by"
  Payment ||--o{ PaymentEvent : "audit trail"
  Payment ||--o{ Refund : "is returned by"
  Coupon ||--o{ CouponUsage : ""
  Order ||--o| CouponUsage : spends
  Product ||--o{ Review : receives
  User ||--o{ Review : writes
```

## Every table

| Area | Tables |
|---|---|
| People and access | `User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `Session`, `RefreshToken`, `AuthToken` (email, reset and second-step links), `Address` |
| Catalogue | `Category` (a tree), `Brand`, `Product`, `ProductVariant` (own SKU, price, stock, pictures, attributes), `ProductImage` |
| Stock | `Inventory`, `StockMovement` |
| Before the order | `Cart`, `CartItem`, `Wishlist`, `WishlistItem`, `Coupon`, `ShippingMethod` |
| Orders | `Order`, `OrderItem`, `OrderEvent`, `Shipment`, `ReturnRequest`, `ReturnItem`, `CouponUsage` |
| Money | `Payment`, `PaymentEvent`, `Refund`, `PaymentWebhookEvent` |
| Community | `Review`, `ReviewVote`, `SupportTicket`, `SupportMessage`, `NewsletterSubscriber` |
| Messages | `Notification`, `EmailMessage` (the outbox) |
| Storefront | `Banner`, `HomeSection` |
| Oversight | `AuditLog` |

Conventions: ids are UUID version 7, which sort by time. Money is `Decimal(12,2)` in Indian rupees, never a floating point number, and prices include GST. Times are stored in UTC. Tables that change have `createdAt` and `updatedAt`.

## Rules the database enforces

These hold even if the application has a bug:

| Rule | How |
|---|---|
| Stock is never negative, and never promised twice | `CHECK onHand >= 0 AND reserved >= 0 AND reserved <= onHand` |
| A cart line holds 1 to 10 pieces, and a variant appears once per cart | `CHECK`, unique pair |
| Prices are above zero, and the original price is not below the price | `CHECK` |
| Refunds never exceed the payment or the order | `CHECK refundedAmount <= amount`, `refundedTotal <= total` |
| A coupon is never used more often than its limit | `CHECK usedCount <= usageLimit` |
| Ratings are 1 to 5, and one review per person and product | `CHECK`, unique pair |
| A cart or wishlist belongs to one account or one guest | `CHECK num_nonnulls(...) = 1` |
| One order per idempotency key | unique `(userId, idempotencyKey)` |
| Each payment, refund and webhook event exists once | unique `receipt`, `providerOrderId`, `providerPaymentId`, `providerRefundId`, refund key, `(provider, eventId)` |
| Each email is written once | unique `dedupeKey` |
| The audit log cannot be changed or deleted, and payment events cannot be changed | triggers that raise an error |

## Transactions and locks

Everything that must agree happens in one transaction, and rows are always locked in the same order, so requests wait for each other and never deadlock.

- **Placing an order** locks the cart, reads prices again, holds stock, spends the coupon, writes the order with its items and payment, and empties the cart. If any step fails, none of it happened.
- **Changing stock** is a single conditional `UPDATE`. When two buyers race for the last piece, PostgreSQL's row lock decides: one wins, and the other gets a clear message. Lines are sorted by variant first.
- **Changing an order** starts with `SELECT … FOR UPDATE` on the order. A webhook, a customer and a staff member can act in the same second, and each sees the result of the one before.
- **Sending emails** claims rows with `FOR UPDATE SKIP LOCKED`, so several instances share the work without sending twice.

The tests in `apps/api/test/orders.int.test.ts` and `payments.int.test.ts` run these races against a real database.

`available = onHand - reserved`. An order first raises `reserved`. When it is confirmed, both numbers go down. Every change writes a `StockMovement` with the reason, the order and the person.

## Indexes

Foreign keys and every list in the dashboard have indexes that match their filter and order, such as `(status, createdAt DESC)` on orders. Product listings use one index per sort order, a GIN index on `searchVector` for full-text search and a trigram index on the name for typos. The trigger `product_search_vector` keeps the search vector current, with the name weighted highest, then brand, category and tags, then the text.

`Product` carries `minPrice`, `maxDiscountPct`, `inStock`, `ratingAvg`, `ratingCount` and `soldCount`. They are copies that make listings fast, and they are updated in the same transaction as their source.

## What happens on delete

| Deleting | Effect |
|---|---|
| A product that was sold | Not possible. The API archives it, and old orders keep their own copy |
| A product that was never sold | Its variants, pictures, stock and cart lines go with it |
| A category or brand in use | Refused |
| An account with orders | Refused. Accounts are suspended instead, because invoices must be kept |
| A coupon that was used | Switched off instead |
| An order or payment | The application never does this |

## Secrets and personal data

| Data | Stored as |
|---|---|
| Passwords | Argon2id hash |
| Refresh, email, reset and guest tokens | SHA-256 hash. The token itself exists only in the cookie or link |
| Two-step secrets | AES-256-GCM with `DATA_ENCRYPTION_KEY` |
| Recovery codes | Hash, each usable once |
| Contents of queued emails | AES-256-GCM, erased once sent |
| Card and bank details | Never reach the shop. Payments keep Razorpay's ids, the amount and the kind of instrument, such as `upi` |
| Webhook payloads | Only the fields that are used |

The hourly cleanup job deletes what is no longer needed:

| Data | Kept for |
|---|---|
| Ended sessions | 30 days |
| Used or expired links | 7 days after they expire |
| Guest carts and wishlists | 60 days after the last change |
| Unconfirmed newsletter requests | 30 days |
| Sent emails (address, kind and time) | 90 days |
| Notifications | 180 days |
| Processed webhook events | 180 days |

There is no button to erase an account. When a customer asks for it, delete an account without orders. For one with orders, replace the name, address, phone and email in `User` and `Address`, and keep the orders as long as tax law requires.

## Changing the schema

```bash
# edit prisma/schema.prisma, then:
pnpm db:migrate --name add_gift_notes     # writes and applies a migration on your development database
pnpm --filter @luxora/database build      # rebuilds the typed client
```

Commit the new folder in `prisma/migrations`. Never edit a migration that has been applied elsewhere. Production runs `pnpm db:deploy`, or `migrate` with the Docker image, once per release before the new version takes traffic.

During a release the old version still runs against the new schema for a moment. Add columns as optional first, move the code over, and remove old columns in a later release.

## Seeding

| Command | Adds |
|---|---|
| `pnpm db:seed` | Roles, delivery options, homepage sections, 35 products in 8 main categories, coupons, banners, demo accounts, orders and reviews |
| `SEED_DEMO=false pnpm db:seed` | The same without people, orders and reviews |
| `SEED_CATALOG=false pnpm db:seed` | Roles, delivery options and homepage sections only |

Existing rows are left alone, so it is safe to run again. With `NODE_ENV=production` demo people, orders and reviews are never created. The Docker command `migrate` also adds missing roles and settings, so a new shop is ready for its first administrator.

## Backup and restore

`infrastructure/scripts/backup.sh` writes one compressed file with `pg_dump`, checks that it can be read, and deletes files older than `KEEP_DAYS` (14). `restore.sh` loads one into an empty database and refuses to touch a database that already holds tables. Use a `pg_dump` of the same major version as the server, or a newer one.

[deployment.md](deployment.md#backups) shows how to schedule and test them.
