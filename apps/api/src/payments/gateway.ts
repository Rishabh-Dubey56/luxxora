/** What the store needs from a payment provider. Amounts are in paise. */
export interface GatewayPayment {
  id: string;
  orderId: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  method: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface GatewayRefund {
  id: string;
  paymentId: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly code: string,
    /** True when trying again later could work: network trouble, rate limits and provider outages. */
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export abstract class PaymentGateway {
  abstract readonly mode: 'live' | 'test' | 'sandbox' | 'off';
  abstract readonly keyId: string;
  abstract createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  abstract payment(id: string): Promise<GatewayPayment>;
  abstract paymentsForOrder(orderId: string): Promise<GatewayPayment[]>;
  abstract capture(id: string, amount: number, currency: string): Promise<GatewayPayment>;
  abstract refund(paymentId: string, input: { amount: number; idempotencyKey: string; notes: Record<string, string> }): Promise<GatewayRefund>;
  abstract refundById(id: string): Promise<GatewayRefund>;
  /** Checks the signature Checkout hands to the browser. */
  abstract isCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
  /** Checks a webhook against the exact bytes that were received. */
  abstract isWebhookSignature(raw: Buffer, signature: string): boolean;
}
