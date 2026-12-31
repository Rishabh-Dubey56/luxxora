import { Badge, type Tone } from '../ui/bits';

const PAYMENT: Record<string, [string, Tone]> = {
  CREATED: ['Waiting', 'warn'], CAPTURED: ['Received', 'good'], FAILED: ['Failed', 'bad'], CANCELLED: ['Cancelled', 'plain'], REFUNDED: ['Refunded', 'plain'], PARTIALLY_REFUNDED: ['Partly refunded', 'plain'],
};
export function PaymentState({ status }: { status: string }) {
  const [text, tone] = PAYMENT[status] ?? [status, 'plain'];
  return <Badge tone={tone}>{text}</Badge>;
}

export const PRODUCT_STATUS: Record<'DRAFT' | 'ACTIVE' | 'ARCHIVED', [string, Tone]> = { DRAFT: ['Draft', 'warn'], ACTIVE: ['On sale', 'good'], ARCHIVED: ['Archived', 'plain'] };
export const ProductState = ({ status }: { status: keyof typeof PRODUCT_STATUS }) => <Badge tone={PRODUCT_STATUS[status][1]}>{PRODUCT_STATUS[status][0]}</Badge>;
export const Active = ({ on, yes = 'Active', no = 'Hidden' }: { on: boolean; yes?: string; no?: string }) => <Badge tone={on ? 'good' : 'plain'}>{on ? yes : no}</Badge>;
