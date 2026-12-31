import { notFound } from 'next/navigation';

/** Catches every address nothing else answers, so the 404 page keeps the shop's header and footer. */
export default function MissingPage() {
  notFound();
}
