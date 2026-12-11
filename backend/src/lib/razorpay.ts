import crypto from 'crypto';
import Decimal from 'decimal.js';
import { AppError } from './errors';

/**
 * Razorpay gateway.
 *
 *  razorpay  RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set (test keys "rzp_test_..." or live keys "rzp_live_...").
 *  sandbox   No keys, and NODE_ENV=development. Payments are simulated: coins are credited without money.
 *  disabled  Neither. Buying is refused.
 *
 * A failure talking to Razorpay is always reported. It never falls back to a simulated result.
 */
export type PaymentsMode = 'razorpay' | 'sandbox' | 'disabled';

export interface GatewayPayment {
  id: string;
  order_id: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  amount: number; // paise
  error_description?: string;
}

export const toPaise = (amountInr: string) => new Decimal(amountInr).times(100).toDecimalPlaces(0).toNumber();

const apiBase = () => process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com/v1';
const hmac = (secret: string, data: string | Buffer) => crypto.createHmac('sha256', secret).update(data).digest('hex');
// New on every start, so simulated signatures cannot be forged from anything in the source code.
const sandboxSecret = crypto.randomBytes(32).toString('hex');

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export class RazorpayService {
  static mode(): PaymentsMode {
    const keyId = process.env.RAZORPAY_KEY_ID;
    if (keyId && !keyId.includes('demo') && process.env.RAZORPAY_KEY_SECRET) return 'razorpay';
    return process.env.NODE_ENV === 'development' ? 'sandbox' : 'disabled';
  }

  static assertEnabled() {
    if (this.mode() === 'disabled') {
      throw new AppError('Online payments are not available yet.', 503, 'PAYMENTS_UNAVAILABLE');
    }
  }

  static keyId(): string {
    return this.mode() === 'razorpay' ? process.env.RAZORPAY_KEY_ID! : 'rzp_sandbox';
  }

  private static keySecret(): string {
    this.assertEnabled();
    return this.mode() === 'razorpay' ? process.env.RAZORPAY_KEY_SECRET! : sandboxSecret;
  }

  private static async call<T>(path: string, body?: unknown): Promise<T> {
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    let response: globalThis.Response;
    try {
      response = await fetch(`${apiBase()}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error('[Razorpay] request failed:', error);
      throw new AppError('The payment gateway could not be reached. Please try again.', 502, 'GATEWAY_UNREACHABLE');
    }
    const data: any = await response.json().catch(() => null);
    if (!response.ok) {
      console.error('[Razorpay] error', response.status, data?.error);
      throw new AppError(
        `Payment gateway error: ${data?.error?.description || `HTTP ${response.status}`}`,
        502,
        'GATEWAY_ERROR',
      );
    }
    return data as T;
  }

  static async createOrder(params: { amountInr: string; receipt: string; notes?: Record<string, string> }) {
    this.assertEnabled();
    const amount = toPaise(params.amountInr);
    if (this.mode() === 'sandbox') {
      return { id: `order_sandbox_${crypto.randomBytes(8).toString('hex')}`, amount, currency: 'INR', keyId: this.keyId() };
    }
    const order = await this.call<{ id: string; amount: number; currency: string }>('/orders', {
      amount,
      currency: 'INR',
      receipt: params.receipt,
      notes: params.notes || {},
      payment_capture: 1,
    });
    return { id: order.id, amount: order.amount, currency: order.currency, keyId: this.keyId() };
  }

  /** Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
  static verifyPaymentSignature(params: { orderId: string; paymentId: string; signature: string }): boolean {
    if (this.mode() === 'disabled') return false;
    return safeEqual(hmac(this.keySecret(), `${params.orderId}|${params.paymentId}`), params.signature);
  }

  /** Webhook signature is computed over the exact bytes Razorpay sent. */
  static verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    return Boolean(secret) && safeEqual(hmac(secret!, rawBody), signature);
  }

  /** A simulated successful payment. Only exists in sandbox mode. */
  static sandboxPayment(orderId: string): { paymentId: string; signature: string } | null {
    if (this.mode() !== 'sandbox') return null;
    const paymentId = `pay_sandbox_${crypto.randomBytes(8).toString('hex')}`;
    return { paymentId, signature: this.generateTestSignature(orderId, paymentId) };
  }

  /** Used by sandbox payments and tests. */
  static generateTestSignature(orderId: string, paymentId: string): string {
    if (this.mode() !== 'sandbox') throw new AppError('Test signatures only exist in sandbox mode.', 403);
    return hmac(sandboxSecret, `${orderId}|${paymentId}`);
  }

  static fetchPayment(paymentId: string) {
    return this.call<GatewayPayment>(`/payments/${encodeURIComponent(paymentId)}`);
  }

  static async fetchOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    const data = await this.call<{ items?: GatewayPayment[] }>(`/orders/${encodeURIComponent(orderId)}/payments`);
    return data.items || [];
  }

  static capturePayment(paymentId: string, amount: number) {
    return this.call<GatewayPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, { amount, currency: 'INR' });
  }

  static async processRefund(params: {
    paymentId: string;
    amountInr?: string;
    notes?: Record<string, string>;
  }): Promise<{ refundId: string; status: string }> {
    this.assertEnabled();
    if (this.mode() === 'sandbox') {
      return { refundId: `rfnd_sandbox_${crypto.randomBytes(8).toString('hex')}`, status: 'processed' };
    }
    const data = await this.call<{ id: string; status: string }>(
      `/payments/${encodeURIComponent(params.paymentId)}/refund`,
      { amount: params.amountInr ? toPaise(params.amountInr) : undefined, notes: params.notes || {} },
    );
    return { refundId: data.id, status: data.status };
  }
}
