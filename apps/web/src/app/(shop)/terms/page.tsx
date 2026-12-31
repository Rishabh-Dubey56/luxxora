import type { Metadata } from 'next';
import Link from 'next/link';
import { BRAND, type PublicConfig } from '@luxora/shared-types';
import { TextPage } from '@/components/layout/legal';
import { rupees } from '@/lib/format';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Terms', description: `The rules for buying from ${BRAND.name}.` };

export default async function TermsPage() {
  const { supportEmail, cod } = await serverApi<PublicConfig>('/content/config');
  return (
    <TextPage title="Terms" intro="The rules for using this store and buying from it." updated="31 December 2026">
      <h2>Your account</h2>
      <p>You need an account and a confirmed email address to order. Keep your password to yourself, and tell us if you think someone else has used your account. We may suspend accounts used for fraud or abuse.</p>
      <h2>Prices</h2>
      <p>Prices are in Indian rupees and include GST. Delivery is added at checkout. The amount you pay is the one shown on the final step, worked out from the prices at that moment. If a price or the stock changes while you are checking out, we show you before you pay.</p>
      <h2>When an order is binding</h2>
      <ul>
        <li>An online order is confirmed once Razorpay has verified your payment.</li>
        <li>A cash on delivery order is confirmed once you confirm it, by email link or on the order page.{cod.enabled && ` This way of paying is available up to ${rupees(cod.maxAmount)}.`}</li>
      </ul>
      <p>We hold your items for a short time while you pay. An order that is not paid or confirmed in time is cancelled, and the items return to your cart where possible.</p>
      <h2>Coupons</h2>
      <p>One coupon applies per order. Each has its own minimum, end date and limit, and may cover only some products. A coupon comes back to you if the order is cancelled before it ships.</p>
      <h2>Cancelling, returns and refunds</h2>
      <p>You can cancel until your order is packed, and return or exchange items within seven days of delivery. The details are on the <Link href="/returns">returns page</Link>, and the <Link href="/shipping">delivery page</Link> explains shipping.</p>
      <h2>Reviews</h2>
      <p>Only people who bought a product can review it. We read reviews before they appear and turn away those that are abusive, unrelated or fake. We do not remove a review because it is critical.</p>
      <h2>Product pictures</h2>
      <p>Pictures and 3D views show each product as closely as we can. Colours vary between screens.</p>
      <h2>Contact</h2>
      <p>Questions about these terms are welcome at <a href={`mailto:${supportEmail}`}>{supportEmail}</a>. These terms follow the laws of India, and nothing in them limits your rights as a consumer.</p>
    </TextPage>
  );
}
