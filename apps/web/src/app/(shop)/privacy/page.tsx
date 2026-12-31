import type { Metadata } from 'next';
import Link from 'next/link';
import { BRAND, type PublicConfig } from '@luxora/shared-types';
import { TextPage } from '@/components/layout/legal';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Privacy', description: `What ${BRAND.name} stores about you, why, and how to have it removed.` };

export default async function PrivacyPage() {
  const { supportEmail } = await serverApi<PublicConfig>('/content/config');
  return (
    <TextPage title="Privacy" intro="What we store, why we store it, and what you can do about it." updated="31 December 2026">
      <h2>What we keep</h2>
      <ul>
        <li>Your name, email address and, if you give it, your phone number.</li>
        <li>Delivery addresses you save or use for an order.</li>
        <li>Your orders, returns, reviews, wishlist and cart.</li>
        <li>Messages you send to support.</li>
        <li>The devices you are signed in on, with their network address and the time of last use, so you can check them and sign them out.</li>
      </ul>
      <h2>What we do not keep</h2>
      <p>We never see or store card numbers, UPI PINs or bank passwords. Payments happen in a window run by Razorpay, which tells us only whether the payment succeeded, its reference and the method used. Your password is stored as a one-way hash that nobody can read back.</p>
      <h2>Who else handles your data</h2>
      <ul>
        <li>Razorpay, to take payments and send refunds.</li>
        <li>The courier that carries your parcel, who gets your name, address and phone number.</li>
        <li>Our email provider, to deliver receipts and updates.</li>
        <li>Google, only if you choose to sign in with Google.</li>
      </ul>
      <p>We do not sell your data, and there are no advertising trackers on this site.</p>
      <h2>Cookies</h2>
      <p>We use a small number of cookies that the shop needs to work: one to keep your cart, a few to keep you signed in, and one that protects forms against misuse. Your browser also remembers your recent searches, the products you looked at and whether you want animations. Those stay on your device.</p>
      <h2>Your choices</h2>
      <ul>
        <li>Turn offers and order updates on or off under <Link href="/account/notifications">Notifications</Link>, or with the link in any newsletter.</li>
        <li>Correct your details under <Link href="/account/profile">Profile</Link> and remove addresses under <Link href="/account/addresses">Addresses</Link>.</li>
        <li>Ask for a copy of your data, or for your account to be deleted, at <a href={`mailto:${supportEmail}`}>{supportEmail}</a>. We keep invoices for as long as tax law requires.</li>
      </ul>
    </TextPage>
  );
}
