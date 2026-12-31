import { Inject, Injectable } from '@nestjs/common';
import type { Order, OrderItem, Shipment } from '@luxora/database';
import { signValue } from '../common/crypto.js';
import { formatInr, type Dec } from '../common/money.js';
import type { Db } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { EmailService } from '../notifications/email.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import type { OrderEmail } from '../notifications/templates.js';

type OrderWithItems = Order & { items: OrderItem[] };
type OrderRef = Pick<Order, 'id' | 'number' | 'userId' | 'customerName' | 'customerEmail'>;
/** Orders loaded for a status change also carry the member's delivery-update preference. */
type OrderWithPreference = OrderRef & { user: { emailOrderUpdates: boolean } };

export const COD_PURPOSE = 'cod-confirm';
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export function addressLine(address: unknown): string {
  const a = address as Record<string, string | null | undefined>;
  return [a.fullName, a.line1, a.line2, a.landmark, a.city, `${a.state ?? ''} ${a.postalCode ?? ''}`.trim()].filter(Boolean).join(', ');
}

/** Every message about an order. Each has a fixed dedupe key, so replays never send twice. */
@Injectable()
export class OrderMailer {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly email: EmailService,
    private readonly notifications: NotificationService,
  ) {}

  private url(id: string) {
    return `${this.env.WEB_URL}/account/orders/${id}`;
  }

  private body(o: OrderWithItems): OrderEmail {
    return {
      name: o.customerName,
      number: o.number,
      url: this.url(o.id),
      total: formatInr(o.total),
      items: o.items.map((i) => ({ name: i.productName, variant: i.variantLabel, quantity: i.quantity, total: formatInr(i.lineTotal) })),
      address: addressLine(o.shippingAddress),
      payment: o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Paid online',
      delivery: o.estimatedFrom && o.estimatedTo ? `${day.format(o.estimatedFrom)} to ${day.format(o.estimatedTo)}` : 'We will confirm the date soon',
    };
  }

  private notify(tx: Db, o: OrderRef, type: 'order' | 'payment' | 'refund' | 'return', title: string, body: string) {
    return this.notifications.notify(tx, o.userId, { type, title, body, link: `/account/orders/${o.id}` });
  }

  async codPlaced(tx: Db, o: OrderWithItems) {
    const token = signValue(this.env.CSRF_SECRET, COD_PURPOSE, o.id, o.reservationExpiresAt ?? undefined);
    const confirmUrl = `${this.env.WEB_URL}/orders/confirm-cod?token=${encodeURIComponent(token)}`;
    await this.email.enqueue(tx, { dedupeKey: `cod-confirm:${o.id}`, to: o.customerEmail, template: 'codConfirm', data: { ...this.body(o), confirmUrl, hours: this.env.COD_CONFIRM_HOURS } });
    await this.notify(tx, o, 'order', `Confirm order ${o.number}`, `Use the link we emailed you within ${this.env.COD_CONFIRM_HOURS} hours to confirm cash on delivery.`);
  }

  async confirmed(tx: Db, o: OrderWithItems) {
    await this.email.enqueue(tx, { dedupeKey: `order-confirmed:${o.id}`, to: o.customerEmail, template: 'orderConfirmed', data: this.body(o) });
    await this.notify(tx, o, 'order', `Order ${o.number} is confirmed`, 'We are getting it ready.');
  }

  async paid(tx: Db, o: OrderRef, amount: Dec, reference: string) {
    await this.email.enqueue(tx, {
      dedupeKey: `payment:${reference}`,
      to: o.customerEmail,
      template: 'paymentReceived',
      data: { name: o.customerName, number: o.number, url: this.url(o.id), amount: formatInr(amount), reference },
    });
  }

  async paymentFailed(tx: Db, o: OrderRef) {
    await this.notify(tx, o, 'payment', `Payment for ${o.number} did not go through`, 'Nothing was charged. You can try again from the order page.');
  }

  async shipped(tx: Db, o: OrderWithPreference, s: Shipment) {
    if (o.user.emailOrderUpdates)
      await this.email.enqueue(tx, {
        dedupeKey: `shipped:${s.id}`,
        to: o.customerEmail,
        template: 'orderShipped',
        data: { name: o.customerName, number: o.number, url: this.url(o.id), carrier: s.carrier, tracking: s.trackingNumber, trackingUrl: s.trackingUrl },
      });
    await this.notify(tx, o, 'order', `Order ${o.number} has shipped`, `${s.carrier}, tracking ${s.trackingNumber}.`);
  }

  async outForDelivery(tx: Db, o: OrderRef) {
    await this.notify(tx, o, 'order', `Order ${o.number} arrives today`, 'It is out for delivery.');
  }

  async delivered(tx: Db, o: OrderWithPreference) {
    if (o.user.emailOrderUpdates) await this.email.enqueue(tx, { dedupeKey: `delivered:${o.id}`, to: o.customerEmail, template: 'orderDelivered', data: { name: o.customerName, number: o.number, url: this.url(o.id) } });
    await this.notify(tx, o, 'order', `Order ${o.number} was delivered`, 'Tell others what you think with a review.');
  }

  async cancelled(tx: Db, o: OrderRef, reason: string, refund: Dec | null) {
    await this.email.enqueue(tx, {
      dedupeKey: `cancelled:${o.id}`,
      to: o.customerEmail,
      template: 'orderCancelled',
      data: { name: o.customerName, number: o.number, url: this.url(o.id), reason, refund: refund ? formatInr(refund) : null },
    });
    await this.notify(tx, o, 'order', `Order ${o.number} was cancelled`, reason);
  }

  async refunded(tx: Db, o: OrderRef, refundId: string, amount: Dec) {
    await this.email.enqueue(tx, { dedupeKey: `refund:${refundId}`, to: o.customerEmail, template: 'refundProcessed', data: { name: o.customerName, number: o.number, url: this.url(o.id), amount: formatInr(amount) } });
    await this.notify(tx, o, 'refund', `${formatInr(amount)} refunded`, `Your refund for order ${o.number} was processed.`);
  }

  /** The answer to a question the customer asked, so it does not depend on their delivery-update preference. */
  async cancelDeclined(tx: Db, o: OrderRef, answer: string) {
    const headline = 'We could not cancel your order';
    await this.email.enqueue(tx, { dedupeKey: `cancel-declined:${o.id}`, to: o.customerEmail, template: 'orderUpdate', data: { name: o.customerName, number: o.number, url: this.url(o.id), headline, detail: answer } });
    await this.notify(tx, o, 'order', headline, `Order ${o.number}: ${answer}`);
  }

  async returnUpdate(tx: Db, o: OrderWithPreference, key: string, headline: string, detail: string) {
    if (o.user.emailOrderUpdates)
      await this.email.enqueue(tx, { dedupeKey: `return:${key}`, to: o.customerEmail, template: 'orderUpdate', data: { name: o.customerName, number: o.number, url: this.url(o.id), headline, detail } });
    await this.notify(tx, o, 'return', headline, `Order ${o.number}`);
  }
}
