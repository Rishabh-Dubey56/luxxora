import { BRAND } from '@luxora/shared-types';

export interface OrderEmail {
  name: string;
  number: string;
  url: string;
  total: string;
  items: { name: string; variant: string; quantity: number; total: string }[];
  address: string;
  payment: string;
  delivery: string;
}

/** Data each template needs. Adding a template means adding it here and in `render`. */
export interface Templates {
  verifyEmail: { name: string; url: string };
  accountExists: { name: string; url: string };
  welcome: { name: string; url: string };
  resetPassword: { name: string; url: string };
  passwordChanged: { name: string; url: string };
  orderConfirmed: OrderEmail;
  codConfirm: OrderEmail & { confirmUrl: string; hours: number };
  paymentReceived: { name: string; number: string; url: string; amount: string; reference: string };
  orderShipped: { name: string; number: string; url: string; carrier: string; tracking: string; trackingUrl: string | null };
  orderDelivered: { name: string; number: string; url: string };
  orderCancelled: { name: string; number: string; url: string; reason: string; refund: string | null };
  refundProcessed: { name: string; number: string; url: string; amount: string };
  orderUpdate: { name: string; number: string; url: string; headline: string; detail: string };
  newsletterConfirm: { url: string };
  ticketReceived: { name: string; number: string; subject: string };
  ticketReply: { name: string; number: string; subject: string; body: string };
}
export type TemplateName = keyof Templates;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const p = (html: string) => `<p style="margin:0 0 16px;color:#c9c5d6;font-size:16px;line-height:1.6">${html}</p>`;
const strong = (v: string) => `<strong style="color:#f8fafc">${esc(v)}</strong>`;
const button = (label: string, url: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:999px;background:#8b5cf6"><a href="${esc(url)}" style="display:inline-block;padding:14px 28px;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${esc(label)}</a></td></tr></table>`;
const fallback = (url: string) =>
  `<p style="margin:0 0 16px;color:#a1a1aa;font-size:13px;line-height:1.5">If the button does not work, open this link:<br><a href="${esc(url)}" style="color:#c084fc;word-break:break-all">${esc(url)}</a></p>`;

function orderTable(o: OrderEmail): string {
  const rows = o.items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-bottom:1px solid #2a2440;color:#f8fafc;font-size:15px">${esc(i.name)}<br><span style="color:#a1a1aa;font-size:13px">${esc(i.variant)} · Qty ${i.quantity}</span></td><td align="right" style="padding:10px 0;border-bottom:1px solid #2a2440;color:#f8fafc;font-size:15px;white-space:nowrap">${esc(i.total)}</td></tr>`,
    )
    .join('');
  const fact = (k: string, v: string) => `<p style="margin:0 0 8px;color:#a1a1aa;font-size:14px;line-height:1.5">${k}<br><span style="color:#f8fafc">${esc(v)}</span></p>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${rows}<tr><td style="padding:14px 0;color:#f8fafc;font-size:16px;font-weight:600">Total</td><td align="right" style="padding:14px 0;color:#f8fafc;font-size:16px;font-weight:600">${esc(o.total)}</td></tr></table>${fact('Payment', o.payment)}${fact('Delivering to', o.address)}${fact('Estimated delivery', o.delivery)}`;
}

const content: { [K in TemplateName]: (d: Templates[K]) => { subject: string; heading: string; body: string } } = {
  verifyEmail: (d) => ({
    subject: 'Verify your email address',
    heading: 'Verify your email',
    body: p(`Hi ${esc(d.name)}, confirm this address to finish creating your account. The link works once and lasts 24 hours.`) + button('Verify email', d.url) + fallback(d.url) + p('If you did not sign up, ignore this email.'),
  }),
  accountExists: (d) => ({
    subject: 'You already have an account',
    heading: 'You already have an account',
    body: p(`Hi ${esc(d.name)}, someone tried to register with this address. You already have an account, so nothing changed.`) + button('Sign in', d.url) + p('If that was not you, no action is needed.'),
  }),
  welcome: (d) => ({
    subject: `Welcome to ${BRAND.name}`,
    heading: `Welcome, ${esc(d.name.split(' ')[0] ?? d.name)}`,
    body: p('Your account is ready. Save favourites, track orders and check out faster.') + button('Start shopping', d.url),
  }),
  resetPassword: (d) => ({
    subject: 'Reset your password',
    heading: 'Reset your password',
    body: p(`Hi ${esc(d.name)}, use this link to choose a new password. It works once and lasts 45 minutes.`) + button('Choose a new password', d.url) + fallback(d.url) + p('If you did not ask for this, your password is unchanged.'),
  }),
  passwordChanged: (d) => ({
    subject: 'Your password was changed',
    heading: 'Your password was changed',
    body: p(`Hi ${esc(d.name)}, your password was just changed and your other devices were signed out.`) + p('If this was not you, reset your password now.') + button('Reset password', d.url),
  }),
  orderConfirmed: (d) => ({
    subject: `Order ${d.number} is confirmed`,
    heading: 'Your order is confirmed',
    body: p(`Thank you, ${esc(d.name)}. We are getting order ${strong(d.number)} ready.`) + orderTable(d) + button('View order', d.url),
  }),
  codConfirm: (d) => ({
    subject: `Confirm your cash on delivery order ${d.number}`,
    heading: 'Confirm your order',
    body: p(`Hi ${esc(d.name)}, confirm order ${strong(d.number)} within ${d.hours} hours and we will start packing. You pay ${strong(d.total)} when it arrives.`) + button('Confirm order', d.confirmUrl) + fallback(d.confirmUrl) + orderTable(d),
  }),
  paymentReceived: (d) => ({
    subject: `Payment received for ${d.number}`,
    heading: 'Payment received',
    body: p(`Hi ${esc(d.name)}, we received ${strong(d.amount)} for order ${strong(d.number)}.`) + p(`Payment reference: ${esc(d.reference)}`) + button('View order', d.url),
  }),
  orderShipped: (d) => ({
    subject: `Order ${d.number} has shipped`,
    heading: 'Your order is on its way',
    body: p(`Hi ${esc(d.name)}, order ${strong(d.number)} left our warehouse with ${esc(d.carrier)}.`) + p(`Tracking number: ${strong(d.tracking)}`) + button('Track order', d.trackingUrl ?? d.url),
  }),
  orderDelivered: (d) => ({
    subject: `Order ${d.number} was delivered`,
    heading: 'Delivered',
    body: p(`Hi ${esc(d.name)}, order ${strong(d.number)} has arrived. We hope you love it.`) + p('You can review your items or request a return from the order page.') + button('View order', d.url),
  }),
  orderCancelled: (d) => ({
    subject: `Order ${d.number} was cancelled`,
    heading: 'Your order was cancelled',
    body: p(`Hi ${esc(d.name)}, order ${strong(d.number)} was cancelled.`) + p(`Reason: ${esc(d.reason)}`) + (d.refund ? p(`A refund of ${strong(d.refund)} is on its way to your original payment method.`) : '') + button('View order', d.url),
  }),
  refundProcessed: (d) => ({
    subject: `Refund for ${d.number}`,
    heading: 'Your refund was processed',
    body: p(`Hi ${esc(d.name)}, we refunded ${strong(d.amount)} for order ${strong(d.number)}. Banks usually show it within 5 to 7 working days.`) + button('View order', d.url),
  }),
  orderUpdate: (d) => ({ subject: `${d.headline} (${d.number})`, heading: esc(d.headline), body: p(`Hi ${esc(d.name)},`) + p(esc(d.detail)) + button('View order', d.url) }),
  newsletterConfirm: (d) => ({
    subject: 'Confirm your subscription',
    heading: 'One more step',
    body: p('Confirm your address to hear about new arrivals and private offers.') + button('Confirm subscription', d.url) + fallback(d.url) + p('If you did not ask for this, ignore this email.'),
  }),
  ticketReceived: (d) => ({
    subject: `We got your message (${d.number})`,
    heading: 'We got your message',
    body: p(`Hi ${esc(d.name)}, thanks for writing about ${strong(d.subject)}. We reply within one working day.`) + p(`Your reference is ${strong(d.number)}.`),
  }),
  ticketReply: (d) => ({
    subject: `Re: ${d.subject} (${d.number})`,
    heading: 'A reply from our team',
    body: p(`Hi ${esc(d.name)},`) + p(esc(d.body).replace(/\n/g, '<br>')) + p(`Reference: ${strong(d.number)}`),
  }),
};

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export function render<K extends TemplateName>(template: K, data: Templates[K], webUrl: string): Rendered {
  const { subject, heading, body } = content[template](data);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#080711;font-family:Manrope,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#080711"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td align="center" style="padding:0 0 24px"><a href="${esc(webUrl)}"><img src="${esc(webUrl)}/brand/logo-email.png" width="180" alt="${BRAND.name}" style="display:block;border:0;width:180px;height:auto"></a></td></tr>
<tr><td style="background:#171326;border:1px solid #33264f;border-radius:20px;padding:32px 28px">
<h1 style="margin:0 0 16px;color:#f8fafc;font-size:26px;line-height:1.25;font-weight:600">${heading}</h1>
${body}
</td></tr>
<tr><td align="center" style="padding:24px 8px;color:#8b8798;font-size:13px;line-height:1.6">${BRAND.name}. ${BRAND.tagline}<br><a href="${esc(webUrl)}/support" style="color:#c084fc">Get help</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${heading}\n\n${body}`
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, '$2: $1')
    .replace(/<br>|<\/p>|<\/tr>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*/g, '\n\n')
    .trim();
  return { subject, html, text };
}
