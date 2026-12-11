import { BuyOrder } from '@prisma/client';
import { RazorpayService, toPaise } from './razorpay';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** JSON that is safe to place inside a <script> tag. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * The payment page both the website and the mobile app open. It runs Razorpay Checkout (UPI, cards, net banking),
 * sends the result to the server for verification, then returns the customer to where they came from.
 */
export function renderCheckoutPage(params: {
  order: BuyOrder;
  token: string;
  client: 'app' | 'web';
  returnUrl: string;
  customer: { name: string; email: string };
}): string {
  const { order, token, client, returnUrl, customer } = params;
  const sandbox = RazorpayService.sandboxPayment(order.gatewayOrderId!);
  const method = order.paymentMethod.replace('RAZORPAY_', '').toLowerCase(); // upi | card | netbanking

  const config = {
    completeUrl: `/api/v1/payments/checkout/${order.id}/complete`,
    token,
    returnUrl,
    paid: order.status === 'COMPLETED',
    sandbox: sandbox
      ? { razorpayOrderId: order.gatewayOrderId, razorpayPaymentId: sandbox.paymentId, razorpaySignature: sandbox.signature }
      : null,
    razorpay: {
      key: RazorpayService.keyId(),
      order_id: order.gatewayOrderId,
      amount: toPaise(order.totalInr),
      currency: 'INR',
      name: 'SIcoinX',
      description: `${order.coinAmount} SI (${order.orderNumber})`,
      prefill: { name: customer.name, email: customer.email, method },
      theme: { color: '#175CFF' },
    },
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Pay securely · SIcoinX</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F7FAFF;color:#10213A;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
  main{width:100%;max-width:400px;background:#fff;border:1px solid #DFE8F5;border-radius:20px;padding:28px;text-align:center}
  h1{font-size:22px;margin:0 0 4px}
  .amount{font-size:40px;font-weight:800;margin:18px 0 4px}
  .muted{color:#64748B;font-size:14px}
  button,a.button{display:block;width:100%;box-sizing:border-box;margin-top:18px;padding:14px;border:0;border-radius:14px;background:#175CFF;color:#fff;font-size:16px;font-weight:700;text-decoration:none;cursor:pointer}
  button:disabled{opacity:.6;cursor:default}
  #status{margin-top:16px;font-size:14px;line-height:1.5}
  .ok{color:#15803D}.err{color:#DC2626}
  .test{background:#FEF3C7;color:#92400E;border-radius:10px;padding:10px;font-size:13px;margin-top:14px}
</style>
</head>
<body>
<main>
  <h1>SIcoinX</h1>
  <div class="muted">Order ${escapeHtml(order.orderNumber)}</div>
  <div class="amount">₹${escapeHtml(order.totalInr)}</div>
  <div class="muted">for ${escapeHtml(order.coinAmount)} SI</div>
  ${sandbox ? '<div class="test">Test mode: no real money is charged.</div>' : ''}
  <button id="pay">${sandbox ? 'Simulate successful payment' : 'Pay with UPI, card or net banking'}</button>
  <div id="status" role="status" aria-live="polite"></div>
  <a id="back" class="button" href="${escapeHtml(returnUrl)}" style="display:none">${client === 'app' ? 'Return to the app' : 'Back to SIcoinX'}</a>
</main>
${sandbox ? '' : '<script src="https://checkout.razorpay.com/v1/checkout.js"></script>'}
<script>
(function () {
  var c = ${scriptJson(config)};
  var pay = document.getElementById('pay');
  var status = document.getElementById('status');
  var back = document.getElementById('back');
  function show(text, cls) { status.textContent = text; status.className = cls || ''; }
  function done() {
    pay.style.display = 'none';
    back.style.display = 'block';
    show('Payment successful. Your coins are in your wallet.', 'ok');
    setTimeout(function () { window.location.href = c.returnUrl; }, 1500);
  }
  function complete(result) {
    pay.disabled = true;
    show('Verifying your payment…');
    fetch(c.completeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ token: c.token }, result))
    }).then(function (r) { return r.json(); }).then(function (body) {
      if (body.success) return done();
      throw new Error(body.error && body.error.message);
    }).catch(function (e) {
      pay.disabled = false;
      back.style.display = 'block';
      show((e && e.message) || 'We could not confirm the payment yet. If money was deducted, it will be applied automatically.', 'err');
    });
  }
  function open() {
    if (c.sandbox) return complete(c.sandbox);
    if (!window.Razorpay) return show('The payment window could not load. Check your connection and reload.', 'err');
    var options = Object.assign({}, c.razorpay, {
      handler: function (r) {
        complete({ razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature });
      },
      modal: { ondismiss: function () { back.style.display = 'block'; show('Payment not completed. You can try again.'); } }
    });
    var rzp = new window.Razorpay(options);
    rzp.on('payment.failed', function (r) { show((r.error && r.error.description) || 'Payment failed.', 'err'); });
    rzp.open();
  }
  pay.addEventListener('click', open);
  if (c.paid) done(); else if (!c.sandbox) open();
})();
</script>
</body>
</html>`;
}
