/** Browser half of the sandbox. Exposes the same `window.Razorpay` interface as the real checkout.js. */
export const checkoutScript = (base: string) => `(() => {
  class Razorpay {
    constructor(options) { this.options = options; this.handlers = {}; }
    on(event, fn) { this.handlers[event] = fn; }
    close() { this.root?.remove(); this.root = null; document.removeEventListener('keydown', this.onKey); }
    open() {
      const o = this.options;
      const amount = (o.amount / 100).toLocaleString('en-IN', { style: 'currency', currency: o.currency || 'INR' });
      const root = this.root = document.createElement('div');
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', 'Razorpay sandbox');
      root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(4,3,10,.72);font:16px/1.5 system-ui,sans-serif;padding:16px';
      root.innerHTML = '<div style="width:min(380px,100%);background:#fff;color:#1b1a22;border-radius:14px;padding:24px;box-shadow:0 30px 80px rgba(0,0,0,.5)">' +
        '<p style="margin:0 0 12px;padding:8px 12px;border-radius:8px;background:#fff3cd;color:#5f4700;font-size:14px;font-weight:600">Sandbox. No real money moves.</p>' +
        '<p data-name style="margin:0;font-weight:600"></p><p data-amount style="margin:2px 0 16px;font-size:26px;font-weight:700"></p>' +
        '<p data-error role="alert" style="margin:0 0 12px;color:#b42318;font-size:14px"></p>' +
        '<button data-act="capture" style="all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;text-align:center;background:#5b34d6;color:#fff;border-radius:10px;padding:13px;font-weight:600">Pay successfully</button>' +
        '<button data-act="fail" style="all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;text-align:center;border:1px solid #c9c5d6;border-radius:10px;padding:12px;margin-top:10px">Decline the payment</button>' +
        '<button data-act="close" style="all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;text-align:center;padding:12px;margin-top:4px;color:#5c5869">Close without paying</button></div>';
      root.querySelector('[data-name]').textContent = (o.name || 'Store') + ', ' + (o.description || '');
      root.querySelector('[data-amount]').textContent = amount;
      const dismiss = () => { this.close(); o.modal?.ondismiss?.(); };
      this.onKey = (e) => { if (e.key === 'Escape') dismiss(); };
      document.addEventListener('keydown', this.onKey);
      root.addEventListener('click', async (e) => {
        const act = e.target.closest?.('[data-act]')?.dataset.act;
        if (!act) return;
        if (act === 'close') return dismiss();
        const r = await fetch('${base}/sandbox/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order_id: o.order_id, outcome: act }) });
        const result = await r.json();
        if (act === 'fail') {
          root.querySelector('[data-error]').textContent = 'The bank declined this payment. Try again.';
          this.handlers['payment.failed']?.({ error: { code: 'BAD_REQUEST_ERROR', description: result.payment.error_description, metadata: { order_id: o.order_id, payment_id: result.payment.id } } });
          return;
        }
        this.close();
        o.handler?.(result.response);
      });
      document.body.append(root);
      root.querySelector('[data-act="capture"]').focus();
    }
  }
  window.Razorpay = Razorpay;
})();
`;
