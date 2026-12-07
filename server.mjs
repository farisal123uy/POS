import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, join, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, AppError } from './server/store.mjs';
import { createReceiptSender } from './server/email.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const cookieToken = request => /(?:^|;\s*)calcr_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
function send(response, status, value, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(value));
}
async function body(request, limit = 65536) {
  let size = 0; const chunks = [];
  for await (const chunk of request) { size += chunk.length; if (size > limit) throw new AppError('Ukuran data terlalu besar.', 413); chunks.push(chunk); }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw new AppError('Data permintaan bukan JSON yang valid.'); }
}
function csv(rows) {
  return '\ufeff' + rows.map(row => row.map(cell => {
    let value = String(cell ?? '');
    if (/^[=+\-@\t\r]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

export function createCalcrServer({ dbPath = process.env.CALCR_DB || join(root, 'data', 'calcr.sqlite'), rootDir = root, receiptSender = createReceiptSender() } = {}) {
  const streams = new Set(); const loginAttempts = new Map();
  const store = createStore({ dbPath, rootDir, onChange: () => { for (const stream of streams) stream.write(`event: change\ndata: ${Date.now()}\n\n`); } });
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('X-Frame-Options', 'SAMEORIGIN');
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      const path = decodeURIComponent(url.pathname);
      const method = request.method;
      if (path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(method) && request.headers.origin && request.headers.origin !== `http://${request.headers.host}` && request.headers.origin !== `https://${request.headers.host}`) throw new AppError('Asal permintaan tidak diizinkan.', 403);
        const actor = store.authenticate(cookieToken(request));
        const requireStaff = (admin = false) => { if (!actor) throw new AppError('Silakan masuk ke akun kasir.', 401); if (admin && actor.role !== 'admin') throw new AppError('Fitur ini hanya untuk admin.', 403); };
        if (path === '/api/health' && method === 'GET') return send(response, 200, { ok: true, app: 'calcr', version: 1 });
        if (path === '/api/catalog' && method === 'GET') return send(response, 200, store.catalog());
        if (path === '/api/auth/status' && method === 'GET') return send(response, 200, { needsSetup: store.needsSetup(), user: actor });
        if ((path === '/api/auth/login' || path === '/api/auth/setup') && method === 'POST') {
          const key = request.socket.remoteAddress || 'unknown'; const attempt = loginAttempts.get(key);
          if (attempt && attempt.count >= 10 && attempt.until > Date.now()) throw new AppError('Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.', 429);
          const input = await body(request);
          try {
            if (path.endsWith('/setup')) store.setup(input);
            const session = store.login(input.username, input.password);
            loginAttempts.delete(key);
            const secure = request.socket.encrypted ? '; Secure' : '';
            return send(response, 200, { user: session.user }, { 'Set-Cookie': `calcr_session=${session.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}` });
          } catch (error) { const previous = !attempt || attempt.until < Date.now() ? { count: 0, until: Date.now() + 10 * 60000 } : attempt; previous.count += 1; loginAttempts.set(key, previous); throw error; }
        }
        if (path === '/api/auth/logout' && method === 'POST') { store.logout(cookieToken(request)); return send(response, 200, { ok: true }, { 'Set-Cookie': 'calcr_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
        if (path === '/api/customer/orders' && method === 'POST') return send(response, 201, store.createOrder(await body(request)));
        const customerOrder = /^\/api\/customer\/orders\/([a-zA-Z0-9-]+)(\/cancel)?$/.exec(path);
        if (customerOrder) {
          const token = request.headers['x-order-token'];
          if (method === 'GET' && !customerOrder[2]) return send(response, 200, store.customerOrder(customerOrder[1], token));
          if (method === 'POST' && customerOrder[2]) { const input = await body(request); return send(response, 200, { order: store.cancelOrder(customerOrder[1], input.reason, null, token) }); }
        }
        if (path.startsWith('/api/pos/')) {
          requireStaff();
          if (path === '/api/pos/state' && method === 'GET') return send(response, 200, store.state(actor));
          if (path === '/api/pos/events' && method === 'GET') {
            response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
            response.write('event: ready\ndata: connected\n\n'); streams.add(response);
            const heartbeat = setInterval(() => {
              if (!store.authenticate(cookieToken(request))) { response.write('event: auth\ndata: expired\n\n'); response.end(); }
              else response.write(': heartbeat\n\n');
            }, 20000);
            request.on('close', () => { clearInterval(heartbeat); streams.delete(response); });
            return;
          }
          if (path === '/api/pos/orders' && method === 'POST') return send(response, 201, store.createOrder(await body(request), actor));
          const orderPath = /^\/api\/pos\/orders\/([a-zA-Z0-9-]+)(?:\/(pay|status|cancel|refund))?$/.exec(path);
          if (orderPath) {
            if (method === 'GET' && !orderPath[2]) return send(response, 200, store.orderDetail(orderPath[1]));
            if (method === 'POST') {
              const input = await body(request); let result;
              if (orderPath[2] === 'pay') {
                result = store.payOrder(orderPath[1], input, actor);
                let email = { status: 'not_applicable' };
                if (result.source === 'customer' && result.customer.email) {
                  try { email = await receiptSender(result); }
                  catch (error) { console.error(`Struk email untuk pesanan ${result.code} gagal dikirim:`, error.message); email = { status: 'failed' }; }
                }
                return send(response, 200, { order: result, email });
              }
              else if (orderPath[2] === 'status') result = store.progressOrder(orderPath[1], input.status, actor);
              else if (orderPath[2] === 'cancel') result = store.cancelOrder(orderPath[1], input.reason, actor);
              else if (orderPath[2] === 'refund') { requireStaff(true); result = store.refundOrder(orderPath[1], input, actor); }
              else throw new AppError('Aksi pesanan tidak ditemukan.', 404);
              return send(response, 200, { order: result });
            }
          }
          if (path === '/api/pos/products' && method === 'POST') { requireStaff(true); return send(response, 200, { product: store.saveProduct(await body(request), actor) }); }
          const stock = /^\/api\/pos\/products\/([a-zA-Z0-9-]+)\/stock$/.exec(path);
          if (stock && method === 'POST') { requireStaff(true); return send(response, 200, { product: store.adjustStock(stock[1], await body(request), actor) }); }
          if (path === '/api/pos/shifts/open' && method === 'POST') return send(response, 200, { shift: store.openShift(await body(request), actor) });
          if (path === '/api/pos/shifts/close' && method === 'POST') return send(response, 200, { shift: store.closeShift(await body(request), actor) });
          if (path === '/api/pos/cash' && method === 'POST') return send(response, 200, { movement: store.cashMovement(await body(request), actor) });
          if (path === '/api/pos/settings' && method === 'POST') { requireStaff(true); return send(response, 200, { settings: store.saveSettings(await body(request), actor) }); }
          if (path === '/api/pos/tables' && method === 'POST') { requireStaff(true); return send(response, 200, { table: store.saveTable(await body(request), actor) }); }
          if (path === '/api/pos/staff' && method === 'POST') { requireStaff(true); return send(response, 200, { user: store.saveStaff(await body(request), actor) }); }
          if (path === '/api/pos/reports' && method === 'GET') return send(response, 200, store.report(url.searchParams.get('from') || undefined, url.searchParams.get('to') || undefined));
          if (path === '/api/pos/reports.csv' && method === 'GET') {
            const report = store.report(url.searchParams.get('from') || undefined, url.searchParams.get('to') || undefined);
            const rows = [['No. Pesanan', 'Dibayar pada', 'Pelanggan', 'Meja', 'Kasir', 'Metode', 'Subtotal', 'Diskon', 'Pajak', 'Total', 'Status', 'Refund', 'Refund pada'], ...report.orders.map(value => [value.code, value.payment.at, value.customer.name, value.table, value.payment.cashier, value.payment.method, value.totals.subtotal, value.totals.discount, value.totals.tax, value.totals.total, value.paymentStatus, value.refund?.amount || 0, value.refund?.at || ''])];
            response.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="calcr-penjualan-${report.from}-${report.to}.csv"`, 'Cache-Control': 'no-store' }); return response.end(csv(rows));
          }
          if (path === '/api/pos/backup' && method === 'GET') { requireStaff(true); return send(response, 200, store.backup(), { 'Content-Disposition': 'attachment; filename="calcr-cadangan.json"' }); }
          if (path === '/api/pos/backup/restore' && method === 'POST') { requireStaff(true); return send(response, 200, store.restoreBackup(await body(request, 25 * 1024 * 1024), actor)); }
        }
        throw new AppError('Endpoint tidak ditemukan.', 404);
      }
      if (!['GET', 'HEAD'].includes(method)) throw new AppError('Metode tidak tersedia.', 405);
      const asset = path === '/' ? '/index.html' : path === '/kasir' ? '/kasir.html' : path;
      if (!/^\/(?:index\.html|kasir\.html|(?:css|js|img|Element)\/[^\0]+)$/.test(asset)) throw new AppError('Halaman tidak ditemukan.', 404);
      const absolute = resolve(rootDir, '.' + asset);
      if (!absolute.startsWith(resolve(rootDir) + sep) || asset.includes('..')) throw new AppError('Akses tidak diizinkan.', 403);
      let content;
      try { content = await readFile(absolute); } catch { throw new AppError('Berkas tidak ditemukan.', 404); }
      response.writeHead(200, { 'Content-Type': mime[extname(absolute)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      response.end(method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (response.headersSent) return response.end();
      send(response, error.status || 400, { error: error.message || 'Permintaan tidak dapat diproses.' });
    }
  });
  server.on('close', () => { for (const stream of streams) stream.end(); streams.clear(); store.close(); });
  return { server, store };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server } = createCalcrServer();
  const port = Number(process.env.PORT || 3000); const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => console.log(`CALCR Coffee\nPelanggan: http://localhost:${port}/\nKasir: http://localhost:${port}/kasir.html\nMendengarkan di ${host}:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(); server.closeAllConnections(); });
}
