import crypto from 'crypto';
import { BuyOrder } from '@prisma/client';
import { prisma } from './prisma';
import { AppError } from './errors';
import { GatewayPayment, RazorpayService, toPaise } from './razorpay';
import { moneyTransaction, WalletService } from './walletService';

/**
 * Buy order lifecycle: PENDING -> COMPLETED, or PENDING -> FAILED (a later successful retry still completes it).
 *
 * Coins are credited exactly once, however many times the payment page, the app and the webhook report the same
 * payment: the order's status is claimed and the coins are credited in one database transaction.
 */

/** Unguessable key that lets the hosted payment page act for one order without a sign-in. */
export function checkoutToken(buyOrderId: string): string {
  const secret = process.env.JWT_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!secret) throw new Error('Set JWT_SECRET.');
  return crypto.createHmac('sha256', secret).update(`checkout:${buyOrderId}`).digest('hex');
}

export function isCheckoutToken(buyOrderId: string, token: unknown): boolean {
  if (typeof token !== 'string') return false;
  const expected = Buffer.from(checkoutToken(buyOrderId));
  const given = Buffer.from(token);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export async function fulfilBuyOrder(order: BuyOrder, paymentId: string, signature?: string) {
  try {
    return await moneyTransaction(async (tx) => {
      const claimed = await tx.buyOrder.updateMany({
        where: { id: order.id, status: { in: ['PENDING', 'FAILED'] } },
        data: { status: 'COMPLETED', gatewayPaymentId: paymentId, failureReason: null },
      });
      if (claimed.count === 0) return { alreadyProcessed: true as const };

      const { transaction } = await WalletService.credit(tx, {
        userId: order.userId,
        amount: order.coinAmount,
        type: 'BUY_COIN',
        referenceId: order.id,
        description: `Purchase of ${order.coinAmount} SIcoinX via Razorpay (${order.orderNumber})`,
        fiatAmount: `${order.totalInr} INR`,
        metadata: { orderNumber: order.orderNumber, receiptNumber: order.receiptNumber, paymentId },
      });
      await tx.paymentRecord.updateMany({
        where: { buyOrderId: order.id },
        data: { status: 'CAPTURED', gatewayPaymentId: paymentId, gatewaySignature: signature, failureMessage: null },
      });
      await tx.notification.create({
        data: {
          userId: order.userId,
          title: 'Coins Purchased Successfully!',
          message: `Your payment of ₹${order.totalInr} was verified. ${order.coinAmount} SIcoinX credited to your wallet.`,
          type: 'SUCCESS',
          linkUrl: '/dashboard/transactions',
        },
      });
      return { alreadyProcessed: false as const, transaction };
    });
  } catch (error) {
    // The customer has paid but the coins could not be credited (e.g. frozen wallet). Record that the money arrived,
    // so an administrator can see it and refund it.
    const reason = error instanceof Error ? error.message : 'Unknown error';
    await prisma.paymentRecord.updateMany({
      where: { buyOrderId: order.id, status: { in: ['CREATED', 'FAILED'] } },
      data: { status: 'CAPTURED', gatewayPaymentId: paymentId, failureMessage: `Paid, coins not credited: ${reason}` },
    });
    throw error;
  }
}

/** Confirms with Razorpay that this payment really paid this order in full. */
async function confirmWithGateway(order: BuyOrder, payment: GatewayPayment) {
  const amount = toPaise(order.totalInr);
  if (payment.order_id !== order.gatewayOrderId || payment.amount !== amount) {
    throw new AppError('This payment does not match the order.', 400, 'PAYMENT_MISMATCH');
  }
  let status = payment.status;
  if (status === 'authorized') status = (await RazorpayService.capturePayment(payment.id, amount)).status;
  if (status !== 'captured') {
    throw new AppError('The payment has not been completed yet.', 409, 'PAYMENT_NOT_CAPTURED');
  }
}

/** Checks what the checkout returned, then credits the coins. */
export async function verifyAndFulfil(
  order: BuyOrder,
  input: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string },
) {
  RazorpayService.assertEnabled();
  // The signature proves the payment belongs to razorpayOrderId, so that must be THIS order's gateway order.
  // Otherwise paying a small order would complete a large one.
  const valid =
    input.razorpayOrderId === order.gatewayOrderId &&
    RazorpayService.verifyPaymentSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
    });
  if (!valid) throw new AppError('Payment verification failed.', 400, 'INVALID_SIGNATURE');

  if (order.status === 'REFUNDED') throw new AppError('This order was refunded.', 409);
  if (order.status !== 'COMPLETED' && RazorpayService.mode() === 'razorpay') {
    await confirmWithGateway(order, await RazorpayService.fetchPayment(input.razorpayPaymentId));
  }
  return fulfilBuyOrder(order, input.razorpayPaymentId, input.razorpaySignature);
}

export async function markPaymentFailed(order: BuyOrder, reason: string) {
  await prisma.$transaction(async (tx) => {
    const changed = await tx.buyOrder.updateMany({
      where: { id: order.id, status: 'PENDING' },
      data: { status: 'FAILED', failureReason: reason },
    });
    if (changed.count === 0) return;
    await tx.paymentRecord.updateMany({
      where: { buyOrderId: order.id, status: 'CREATED' },
      data: { status: 'FAILED', failureMessage: reason },
    });
  });
}

/** Asks Razorpay what happened to an order (e.g. the customer paid but closed the page) and applies it. */
export async function syncBuyOrder(order: BuyOrder): Promise<void> {
  if (order.status !== 'PENDING' && order.status !== 'FAILED') return;
  if (RazorpayService.mode() !== 'razorpay' || !order.gatewayOrderId) return;

  const payments = await RazorpayService.fetchOrderPayments(order.gatewayOrderId);
  const paid = payments.find((p) => p.status === 'captured' || p.status === 'authorized');
  if (paid) {
    await confirmWithGateway(order, paid);
    await fulfilBuyOrder(order, paid.id);
  }
}
