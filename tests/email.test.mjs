import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReceiptSender } from '../server/email.mjs';

const order = {
  code: 'CAL-20261205-0001',
  customer: { name: 'Rani <pelanggan>', email: 'rani@example.com' },
  table: 'Indoor-A2',
  store: { storeName: 'CALCR Coffee', receiptFooter: 'Sampai jumpa!' },
  items: [{ name: 'Salted Caramel', size: 'Large', milk: 'Almond', sugar: 'No Sugar', quantity: 2, lineTotal: 68000 }],
  totals: { subtotal: 68000, discount: 0, tax: 2040 },
  payment: { method: 'qris', amount: 70040, at: '2026-12-05T10:30:00.000Z' }
};

test('receipt sender builds and sends an escaped order summary using SMTP settings', async () => {
  const messages = [];
  const sender = createReceiptSender({
    env: { SMTP_HOST: 'smtp.example.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'shop@example.com', SMTP_PASS: 'test-secret', SMTP_FROM: 'CALCR Coffee <shop@example.com>' },
    transport: { async sendMail(message) { messages.push(message); } }
  });

  assert.deepEqual(await sender(order), { status: 'sent' });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, order.customer.email);
  assert.match(messages[0].subject, /CAL-20261205-0001/);
  assert.match(messages[0].text, /Salted Caramel/);
  assert.match(messages[0].text, /Rp.70\.040/);
  assert.match(messages[0].html, /Rani &lt;pelanggan&gt;/);
  assert.doesNotMatch(messages[0].html, /<pelanggan>/);
});

test('receipt sender reports when SMTP is not configured', async () => {
  const sender = createReceiptSender({ env: {} });
  assert.deepEqual(await sender(order), { status: 'not_configured' });
});

test('receipt sender delivers through Gmail Apps Script without SMTP credentials', async () => {
  const requests = [];
  const sender = createReceiptSender({
    env: { GMAIL_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/test/exec', GMAIL_APPS_SCRIPT_SECRET: 'local-test-secret' },
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, async json() { return { ok: true }; } };
    }
  });

  assert.deepEqual(await sender(order), { status: 'sent' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://script.google.com/macros/s/test/exec');
  assert.equal(requests[0].options.method, 'POST');
  const payload = JSON.parse(requests[0].options.body);
  assert.equal(payload.secret, 'local-test-secret');
  assert.equal(payload.to, order.customer.email);
  assert.match(payload.subject, /CAL-20261205-0001/);
  assert.match(payload.text, /Salted Caramel/);
});

test('Apps Script errors are reported as delivery failures', async () => {
  const sender = createReceiptSender({
    env: { GMAIL_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/test/exec', GMAIL_APPS_SCRIPT_SECRET: 'wrong-secret' },
    fetchImpl: async () => ({ ok: true, async json() { return { ok: false, error: 'Permintaan email tidak terotorisasi.' }; } })
  });
  await assert.rejects(sender(order), /tidak terotorisasi/);
});
