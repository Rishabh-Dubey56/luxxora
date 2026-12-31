# API endpoints

Generated from the code by `pnpm --filter @luxora/api openapi`. Do not edit by hand. 135 operations, all under `/api/v1`.

"Access" names the permission staff need. "confirmed" means the password or code was entered again in the last few minutes.
Request and response rules are in [api.md](api.md). Bodies and parameters are in [openapi.json](openapi.json), or at `/api/docs` on a development server.

## Operations

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/health` | anyone | The process is running |
| GET | `/health/ready` | anyone | The process, PostgreSQL and Redis can serve traffic |
| GET | `/metrics` | anyone | Prometheus metrics, for whoever sends METRICS_TOKEN as a bearer token |

## Notifications

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/notifications` | signed in | List notifications, newest first |
| POST | `/notifications/read-all` | signed in | Mark every notification as read |
| POST | `/notifications/{id}/read` | signed in | Mark one notification as read |

## Authentication

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/auth/csrf` | anyone | Get the CSRF token to send with every change |
| POST | `/auth/register` | anyone | Create an account and email a verification link. The answer is the same for a known address |
| POST | `/auth/login` | anyone | Sign in with email and password. Answers mfa_required when a second step is on |
| POST | `/auth/login/mfa` | anyone | Finish signing in with an authenticator or recovery code |
| POST | `/auth/refresh` | anyone | Swap the refresh cookie for a new pair of tokens |
| POST | `/auth/logout` | anyone | End this session |
| POST | `/auth/logout-all` | signed in | End every session of this account |
| GET | `/auth/me` | signed in | The signed-in person with roles and permissions |
| POST | `/auth/verify-email` | anyone | Confirm an email address with the emailed token |
| POST | `/auth/resend-verification` | anyone | Send the verification link again |
| POST | `/auth/forgot-password` | anyone | Email a password reset link. The answer is the same for an unknown address |
| POST | `/auth/reset-password` | anyone | Set a new password with the emailed token and end every session |
| POST | `/auth/change-password` | signed in | Change the password and end the other sessions |
| POST | `/auth/step-up` | signed in | Confirm it is you, with a password or code, before a sensitive action |
| POST | `/auth/mfa/setup` | signed in, confirmed | Start setting up an authenticator app |
| POST | `/auth/mfa/enable` | signed in | Turn on two-step sign-in and receive recovery codes |
| POST | `/auth/mfa/disable` | signed in, confirmed | Turn off two-step sign-in |
| GET | `/auth/google/start` | anyone | Send the browser to Google to sign in |
| GET | `/auth/google/callback` | anyone | Where Google sends the browser back |

## Products

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/products` | anyone | Search, filter, sort and page through the catalogue |
| POST | `/products` | products:write | Add a product with its variants and images |
| GET | `/products/suggest` | anyone | Suggestions for the search box |
| GET | `/products/sitemap` | anyone | Every public product address, for the sitemap |
| GET | `/products/{slug}` | anyone | One product with variants, images, specifications and live stock |
| GET | `/products/{slug}/related` | anyone | Products that go with this one |
| PATCH | `/products/{id}` | products:write | Change a product. Fields that are left out stay as they are |
| DELETE | `/products/{id}` | products:write | Delete a product, or archive it when it was ever ordered |

## Categories

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/categories` | anyone | The active category tree with product counts |
| POST | `/categories` | categories:write | Add a category or subcategory |
| GET | `/categories/all` | categories:write or products:read | Every category, also inactive ones |
| GET | `/categories/{slug}` | anyone | One category with its subcategories |
| PATCH | `/categories/{id}` | categories:write | Change a category |
| DELETE | `/categories/{id}` | categories:write | Delete an empty category |

## Brands

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/brands` | anyone | Active brands with product counts |
| POST | `/brands` | products:write | Add a brand |
| GET | `/brands/all` | products:read | Every brand, also inactive ones |
| PATCH | `/brands/{id}` | products:write | Change a brand |
| DELETE | `/brands/{id}` | products:write | Delete a brand without products |

## Cart

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/cart` | guest or signed in | The cart, priced from current database values |
| POST | `/cart/items` | guest or signed in | Add a variant to the cart |
| PATCH | `/cart/items/{id}` | guest or signed in | Change the quantity of a line |
| DELETE | `/cart/items/{id}` | guest or signed in | Remove a line |
| POST | `/cart/coupon` | guest or signed in | Apply a coupon |
| DELETE | `/cart/coupon` | guest or signed in | Remove the coupon |

## Wishlist

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/wishlist` | guest or signed in | The wishlist |
| POST | `/wishlist` | guest or signed in | Add a product to the wishlist |
| DELETE | `/wishlist/{productId}` | guest or signed in | Remove a product from the wishlist |

## Checkout

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/checkout/validate` | signed in | Check address, stock, coupon and delivery, and return the exact total |

## Orders

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/orders` | signed in | Create an order from the cart. Repeating an Idempotency-Key returns the first order |
| GET | `/orders` | signed in | List your orders |
| POST | `/orders/confirm-cod` | anyone | Confirm a cash on delivery order with the emailed link |
| GET | `/orders/{id}` | signed in | One order with its timeline, tracking, payments and returns |
| POST | `/orders/{id}/cancel` | signed in | Cancel an order that is not packed yet, with a refund if it was paid. Later, ask staff to cancel it |
| POST | `/orders/{id}/confirm-cod` | signed in | Confirm your own cash on delivery order |
| POST | `/orders/{id}/returns` | signed in | Ask to return or exchange delivered items |
| GET | `/orders/{id}/invoice` | signed in | Download the invoice as a PDF |

## Admin: orders

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/admin/orders` | orders:read | List and search orders |
| GET | `/admin/orders/{id}` | orders:read | One order with payments, refunds, returns and internal notes |
| GET | `/admin/orders/{id}/invoice` | orders:read | Download the invoice of any order |
| PATCH | `/admin/orders/{id}/status` | orders:write | Move an order to its next status |
| POST | `/admin/orders/{id}/decline-cancel` | orders:write | Tell a customer who asked to cancel that it is not possible |
| POST | `/admin/orders/{id}/notes` | orders:write or support:write | Add an internal note |
| POST | `/admin/refunds/{id}/retry` | orders:refund, confirmed | Try a failed refund again |
| GET | `/admin/returns` | orders:read | List return and exchange requests |
| PATCH | `/admin/returns/{id}` | orders:write | Approve, reject, receive or complete a return |

## Payments

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/payments/create` | signed in | Open a Razorpay order for an unpaid order |
| POST | `/payments/verify` | signed in | Check the signed result from Razorpay Checkout and confirm the order |
| POST | `/payments/webhook` | anyone | Called by Razorpay. The signature over the raw body is checked, and each event counts once |
| POST | `/payments/{id}/refund` | orders:refund, confirmed | Refund part or all of an order. `id` is the order |

## Account

| Method | Path | Access | What it does |
|---|---|---|---|
| PATCH | `/account/profile` | signed in | Change name and phone number |
| PATCH | `/account/preferences` | signed in | Change notification and payment preferences |
| GET | `/account/addresses` | signed in | List saved addresses |
| POST | `/account/addresses` | signed in | Save an address |
| PATCH | `/account/addresses/{id}` | signed in | Change a saved address |
| DELETE | `/account/addresses/{id}` | signed in | Remove a saved address |
| GET | `/account/sessions` | signed in | List the devices that are signed in |
| DELETE | `/account/sessions/{id}` | signed in | Sign one device out |

## Reviews

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/products/{slug}/reviews` | guest or signed in | Approved reviews of a product with the rating summary |
| POST | `/products/{slug}/reviews` | signed in | Review a product that was delivered to you. Shown after approval |
| GET | `/products/{slug}/reviews/eligibility` | guest or signed in | Whether the caller can review this product, and why not |
| POST | `/reviews/{id}/helpful` | signed in | Mark a review as helpful, or take the vote back |
| GET | `/admin/reviews` | reviews:write | List reviews to moderate |
| PATCH | `/admin/reviews/{id}` | reviews:write | Approve, reject or feature a review |

## Media

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/admin/media/images` | products:write or categories:write or content:write | Upload a catalogue image. It is decoded and saved again as WebP |
| POST | `/admin/media/models` | products:write | Upload a 3D model (.glb) |
| POST | `/reviews/photos` | signed in | Upload a photo for a review |

## Storefront content

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/content/home` | anyone | Everything the homepage shows |
| GET | `/content/shipping` | anyone | Delivery options and prices |
| GET | `/content/config` | anyone | Which payment and sign-in methods are on |
| POST | `/newsletter/subscribe` | anyone | Ask to join the newsletter. A link in an email confirms it |
| POST | `/newsletter/confirm` | anyone | Confirm a newsletter subscription |
| POST | `/newsletter/unsubscribe` | anyone | Leave the newsletter |

## Admin: content

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/admin/banners` | content:write | List homepage banners |
| POST | `/admin/banners` | content:write | Add a homepage banner |
| PATCH | `/admin/banners/{id}` | content:write | Change a homepage banner |
| DELETE | `/admin/banners/{id}` | content:write | Delete a homepage banner |
| GET | `/admin/home-sections` | content:write | List homepage sections |
| PATCH | `/admin/home-sections/{id}` | content:write | Change the title, order, products or visibility of a homepage section |
| GET | `/admin/shipping-methods` | content:write | List delivery options |
| POST | `/admin/shipping-methods` | content:write | Add a delivery option |
| PATCH | `/admin/shipping-methods/{id}` | content:write | Change a delivery option |
| GET | `/admin/subscribers` | content:write | List newsletter subscribers |
| GET | `/admin/subscribers/export` | content:write | Download confirmed subscribers as CSV |

## Support

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/support/tickets` | guest or signed in | Send a support request |
| GET | `/admin/tickets` | support:write | List support requests |
| GET | `/admin/tickets/{id}` | support:write | One support request with its messages |
| POST | `/admin/tickets/{id}/reply` | support:write | Answer a support request by email |
| POST | `/admin/tickets/{id}/resolve` | support:write | Close a support request |
| POST | `/admin/tickets/{id}/reopen` | support:write | Open a support request again |

## Admin

| Method | Path | Access | What it does |
|---|---|---|---|
| GET | `/admin/dashboard` | dashboard:read | Revenue, orders, customers, best sellers and recent transactions |
| GET | `/admin/analytics` | dashboard:read | The same figures for longer ranges |
| GET | `/admin/products` | products:read | List products, also drafts and archived ones |
| GET | `/admin/products/{id}` | products:read | One product as the editor needs it |
| GET | `/admin/inventory` | inventory:read | Stock levels by SKU, with a low-stock filter |
| GET | `/admin/inventory/movements` | inventory:read | Every stock movement |
| PATCH | `/admin/inventory/{variantId}` | inventory:write | Correct or receive stock, with a reason |
| GET | `/admin/customers` | customers:read | List and search customers |
| GET | `/admin/customers/{id}` | customers:read | One customer with orders and totals |
| POST | `/admin/customers/{id}/suspend` | customers:write, confirmed | Suspend an account and end its sessions |
| POST | `/admin/customers/{id}/restore` | customers:write | Restore a suspended account |
| DELETE | `/admin/customers/{id}/sessions` | customers:write | Sign a person out everywhere. For staff accounts this takes a Super Admin |
| GET | `/admin/staff` | staff:write | List staff with their roles and signed-in devices |
| POST | `/admin/staff` | staff:write, confirmed | Give an existing account staff roles |
| PUT | `/admin/staff/{id}/roles` | staff:write, confirmed | Replace the roles of a staff member |
| GET | `/admin/audit` | audit:read | Who changed what, and when |
| GET | `/admin/coupons` | coupons:write | List coupons with usage |
| POST | `/admin/coupons` | coupons:write | Add a coupon |
| PATCH | `/admin/coupons/{id}` | coupons:write | Change a coupon |
| DELETE | `/admin/coupons/{id}` | coupons:write | Delete a coupon, or switch it off when it was ever used |
