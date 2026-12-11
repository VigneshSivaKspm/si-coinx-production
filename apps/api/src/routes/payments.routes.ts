import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { RazorpayService, toPaise } from '../lib/razorpay';
import { checkoutToken, fulfilBuyOrder, isCheckoutToken, markPaymentFailed, verifyAndFulfil } from '../lib/payments';
import { renderCheckoutPage } from '../lib/checkoutPage';
import { webBaseUrl } from '../lib/urls';
import { AppError } from '../lib/errors';

export const paymentsRouter = Router();

/**
 * POST /api/v1/payments/webhook
 * Razorpay calls this, so coins are credited even if the customer closes the page.
 * Every request must carry a valid signature made with RAZORPAY_WEBHOOK_SECRET.
 */
paymentsRouter.post('/webhook', async (req: Request, res: Response) => {
  const signature = req.headers['x-razorpay-signature'];
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  if (typeof signature !== 'string' || !raw || !RazorpayService.verifyWebhookSignature(raw, signature)) {
    return res.status(400).json({ status: 'invalid_signature' });
  }

  try {
    const event: string = req.body?.event;
    const payment = req.body?.payload?.payment?.entity;
    const order = payment?.order_id
      ? await prisma.buyOrder.findFirst({ where: { gatewayOrderId: payment.order_id } })
      : null;

    if ((event === 'payment.captured' || event === 'order.paid') && order) {
      if (payment.amount === toPaise(order.totalInr)) await fulfilBuyOrder(order, payment.id);
      else console.error(`Webhook amount mismatch for order ${order.orderNumber}`);
    } else if (event === 'payment.failed' && order) {
      await markPaymentFailed(order, payment.error_description || 'Payment failed');
    }
    return res.json({ status: 'ok' });
  } catch (error) {
    console.error('Webhook processing error:', error);
    // A non-2xx answer makes Razorpay retry.
    return res.status(500).json({ status: 'error' });
  }
});

async function checkoutOrder(id: string, token: unknown) {
  if (!isCheckoutToken(id, token)) throw new AppError('This payment link is not valid.', 403);
  const order = await prisma.buyOrder.findUnique({ where: { id }, include: { user: true } });
  if (!order) throw new AppError('Order not found.', 404);
  return order;
}

/** GET /api/v1/payments/checkout/:id?t=…&client=app|web: the hosted payment page. */
paymentsRouter.get('/checkout/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await checkoutOrder(req.params.id, req.query.t);
    if (order.status === 'REFUNDED') throw new AppError('This order was refunded.', 409);
    RazorpayService.assertEnabled();

    const client = req.query.client === 'app' ? 'app' : 'web';
    // The return address is fixed by the server: a link cannot send the customer somewhere else.
    const returnUrl = client === 'app' ? 'sicoinx://history' : `${webBaseUrl()}/dashboard/payments`;

    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'strict-origin');
    // Some banks open their verification step in a popup that must be able to report back.
    res.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    return res.type('html').send(
      renderCheckoutPage({
        order,
        token: checkoutToken(order.id),
        client,
        returnUrl,
        customer: { name: order.user.name, email: order.user.email },
      }),
    );
  } catch (error) {
    next(error);
  }
});

const completeSchema = z.object({
  token: z.string(),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});

/** POST /api/v1/payments/checkout/:id/complete: result from the hosted payment page. */
paymentsRouter.post('/checkout/:id/complete', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = completeSchema.parse(req.body);
    const order = await checkoutOrder(req.params.id, input.token);
    await verifyAndFulfil(order, input);
    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/payments
 * User's payment records
 */
paymentsRouter.get('/', authenticateToken, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const payments = await prisma.paymentRecord.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return res.json({ success: true, data: payments });
  } catch (error) {
    next(error);
  }
});
