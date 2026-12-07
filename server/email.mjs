import nodemailer from 'nodemailer';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const money = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
const dateTime = value => new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value));

function receiptContent(order) {
  const storeName = order.store?.storeName || 'CALCR Coffee';
  const itemLines = order.items.map(item => {
    const options = item.size === 'Standard' ? 'Porsi standar' : [item.size, item.milk, item.sugar].filter(Boolean).join(' · ');
    return `${item.quantity} × ${item.name} (${options}) — ${money(item.lineTotal)}`;
  });
  const totals = [
    `Subtotal: ${money(order.totals.subtotal)}`,
    ...(order.totals.discount ? [`Diskon: −${money(order.totals.discount)}`] : []),
    `Pajak: ${money(order.totals.tax)}`,
    `Total dibayar: ${money(order.payment.amount)}`
  ];
  const paymentMethod = order.payment.method === 'qris' ? 'QRIS' : 'Tunai';
  const text = [
    `Terima kasih, ${order.customer.name}!`,
    `Pembayaran pesanan ${order.code} berhasil dikonfirmasi.`,
    '',
    `Waktu: ${dateTime(order.payment.at)}`,
    `Meja: ${order.table}`,
    `Metode pembayaran: ${paymentMethod}`,
    '',
    'Rincian pesanan:',
    ...itemLines,
    '',
    ...totals,
    '',
    order.store?.receiptFooter || 'Terima kasih telah memesan di CALCR Coffee.'
  ].join('\n');
  const rows = order.items.map(item => {
    const options = item.size === 'Standard' ? 'Porsi standar' : [item.size, item.milk, item.sugar].filter(Boolean).join(' · ');
    return `<tr><td style="padding:10px 0;border-bottom:1px solid #e9e4dc"><strong>${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}</strong><br><span style="color:#6e6a62;font-size:13px">${escapeHtml(options)}</span></td><td style="padding:10px 0;border-bottom:1px solid #e9e4dc;text-align:right;white-space:nowrap">${escapeHtml(money(item.lineTotal))}</td></tr>`;
  }).join('');
  const totalRows = [
    ['Subtotal', money(order.totals.subtotal)],
    ...(order.totals.discount ? [['Diskon', `−${money(order.totals.discount)}`]] : []),
    ['Pajak', money(order.totals.tax)],
    ['Total dibayar', money(order.payment.amount)]
  ].map(([label, amount], index, values) => `<tr><td style="padding:${index === values.length - 1 ? '14px 0 0' : '6px 0'};${index === values.length - 1 ? 'border-top:1px solid #d9d2c8;font-weight:700' : ''}">${escapeHtml(label)}</td><td style="padding:${index === values.length - 1 ? '14px 0 0' : '6px 0'};text-align:right;white-space:nowrap;${index === values.length - 1 ? 'border-top:1px solid #d9d2c8;font-weight:700' : ''}">${escapeHtml(amount)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="id"><body style="margin:0;background:#f5f2ec;font-family:Arial,sans-serif;color:#292720"><main style="max-width:600px;margin:24px auto;padding:32px 24px;background:#fff;border-radius:16px"><p style="margin:0;color:#65745f;font-size:12px;font-weight:700;letter-spacing:2px">${escapeHtml(storeName)}</p><h1 style="margin:12px 0 6px;font-size:24px">Pembayaran berhasil</h1><p style="margin:0 0 24px;color:#6e6a62">Terima kasih, ${escapeHtml(order.customer.name)}. Berikut riwayat pesananmu.</p><div style="padding:16px;background:#f5f2ec;border-radius:10px"><strong>${escapeHtml(order.code)}</strong><p style="margin:8px 0 0;color:#6e6a62;font-size:14px">${escapeHtml(dateTime(order.payment.at))} · Meja ${escapeHtml(order.table)}<br>${escapeHtml(paymentMethod)}</p></div><h2 style="margin:24px 0 8px;font-size:17px">Rincian pesanan</h2><table style="width:100%;border-collapse:collapse">${rows}</table><table style="width:100%;margin-top:14px;border-collapse:collapse">${totalRows}</table><p style="margin:28px 0 0;color:#6e6a62;font-size:13px;line-height:1.6">${escapeHtml(order.store?.receiptFooter || 'Terima kasih telah memesan di CALCR Coffee.')}</p></main></body></html>`;
  return { subject: `Struk CALCR Coffee — ${order.code}`, text, html };
}

export function createReceiptSender({ env = process.env, transport, fetchImpl = globalThis.fetch } = {}) {
  const appsScriptUrl = env.GMAIL_APPS_SCRIPT_URL?.trim();
  const appsScriptSecret = env.GMAIL_APPS_SCRIPT_SECRET?.trim();
  if (appsScriptUrl || appsScriptSecret) {
    if (!appsScriptUrl || !appsScriptSecret) return async () => ({ status: 'not_configured' });
    return async order => {
      if (!order.customer?.email) return { status: 'no_email' };
      const response = await fetchImpl(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: appsScriptSecret, to: order.customer.email, ...receiptContent(order) })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(result?.error || 'Gmail Apps Script gagal mengirim email.');
      return { status: 'sent' };
    };
  }

  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS;
  const from = env.SMTP_FROM?.trim() || user;
  if (!host || !from) return async () => ({ status: 'not_configured' });

  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT harus berupa nomor port yang valid.');
  const client = transport || nodemailer.createTransport({
    host,
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE.toLowerCase() === 'true' : port === 465,
    ...(user && pass ? { auth: { user, pass } } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
  });

  return async order => {
    if (!order.customer?.email) return { status: 'no_email' };
    const content = receiptContent(order);
    await client.sendMail({ from, to: order.customer.email, ...content });
    return { status: 'sent' };
  };
}
