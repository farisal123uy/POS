(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const money = value => `Rp ${new Intl.NumberFormat('id-ID').format(value || 0)}`;
  const number = value => new Intl.NumberFormat('id-ID').format(value || 0);
  const core = window.CALCR_POS_CORE;
  const uid = () => window.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const dateText = value => value ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
  const timeText = value => value ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) : '—';
  const paths = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', bag: '<path d="M4 7h16l1 14H3zM8 8V5a4 4 0 0 1 8 0v3"/>',
    cup: '<path d="M4 8h13v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M7 2v3m4-3v3m4-3v3"/>',
    table: '<path d="M3 7h18v5H3zM5 12v9m14-9v9M2 3h20"/>', menu: '<path d="M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', chart: '<path d="M3 3v18h18M7 16v-5m5 5V6m5 10v-8"/>',
    history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2"/>', settings: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>', wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8V5l14-3v3m4 7h-6v5h6"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>', check: '<path d="m4 12 5 5L20 6"/>', print: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17 10h1"/>',
    user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>', stock: '<path d="m3 7 9-4 9 4-9 4zM3 7v11l9 4 9-4V7M12 11v11"/>',
    qr: '<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h-3zm3 3h3v3h-3zM12 3v9H3m9 3v6m3-9h6"/>',
    edit: '<path d="m15 4 5 5M4 20l1-6L17 2l5 5-12 12z"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>',
    receipt: '<path d="M5 3h14v19l-3-2-4 2-4-2-3 2zM8 7h8M8 11h8M8 15h4"/>',
    takeaway: '<path d="M6 7h12l2 14H4zM9 8V5a3 3 0 0 1 6 0v3"/>',
    note: '<path d="M14 3H4v18h16V9M14 3v6h6M14 3l6 6M8 13h8M8 17h5"/>',
    discount: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="m5 19 14-14"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    save: '<path d="M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8"/>',
    back: '<path d="m10 5-7 7 7 7M3 12h18"/>',
  };
  const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.menu}</svg>`;
  const statusLabels = { new: 'Menunggu pembayaran', queued: 'Antre racik', processing: 'Sedang diracik', ready: 'Siap disajikan', completed: 'Diantar / selesai', cancelled: 'Dibatalkan', refunded: 'Direfund' };
  const paymentLabels = { unpaid: 'Belum dibayar', paid: 'Lunas', refunded: 'Direfund' };
  const categoryNames = { all: 'Semua menu', coffee: 'Coffee', 'non-coffee': 'Non coffee', food: 'Makanan', snack: 'Cemilan' };
  const navigation = [
    ['pos', 'Kasir', 'plus'], ['orders', 'Pesanan', 'bag'], ['tables', 'Meja', 'table'], ['catalog', 'Menu', 'menu'], ['reports', 'Laporan', 'chart'],
  ];
  const blankDraft = () => ({ requestKey: uid(), items: [], customer: { name: '', phone: '' }, service: 'dinein', table: 'Outdoor-A5', note: '', method: 'cash', discountType: 'amount', discountValue: 0 });
  let restored;
  try { restored = JSON.parse(localStorage.getItem('calcr-pos-draft-v1')); } catch { /* Fresh draft. */ }
  const S = { user: null, data: null, setup: false, view: location.hash.slice(1) || 'pos', posPanel: 'catalog', search: '', category: 'all', orderFilter: 'active', settingsTab: 'store', settingsDirty: false, draft: restored && Array.isArray(restored.items) && restored.customer ? restored : blankDraft(), custom: null, dialog: null, report: null, from: '', to: '', reportSearch: '', page: 1 };
  let source; let refreshTimer; let toastTimer; let loading; let poll;

  async function api(path, input, method) {
    const response = await fetch(path, { method: method || (input ? 'POST' : 'GET'), credentials: 'same-origin', headers: input ? { 'Content-Type': 'application/json' } : {}, body: input ? JSON.stringify(input) : undefined });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(value.error || 'Server belum dapat dihubungi.'); error.status = response.status; throw error; }
    return value;
  }
  function toast(message, error = false) { const target = $('#pos-toast'); target.textContent = message; target.className = `toast show${error ? ' error' : ''}`; clearTimeout(toastTimer); toastTimer = setTimeout(() => target.classList.remove('show'), 4500); }
  function saveDraft() { try { localStorage.setItem('calcr-pos-draft-v1', JSON.stringify(S.draft)); } catch { /* Server holds completed transactions. */ } }
  const product = productId => S.data.products.find(value => value.id === productId);
  const admin = () => S.user?.role === 'admin';
  const sectionFor = view => ({ kitchen: 'orders', runner: 'orders', stock: 'catalog', history: 'reports', shifts: 'pos' })[view] || view;
  function normalizeView() {
    if (S.view === 'dashboard') S.view = 'reports';
    if (!['pos', 'orders', 'kitchen', 'runner', 'tables', 'catalog', 'stock', 'reports', 'history', 'shifts', 'settings'].includes(S.view) || (S.view === 'settings' && !admin())) S.view = 'pos';
  }
  const field = (label, name, value = '', attributes = '', type = 'text') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attributes} /></label>`;
  const badge = (value, type = 'status') => {
    const color = ['paid', 'ready', 'completed'].includes(value) ? 'green' : ['new', 'unpaid'].includes(value) ? 'orange' : ['cancelled', 'refunded'].includes(value) ? 'red' : 'blue';
    return `<span class="badge ${color}">${type === 'payment' ? paymentLabels[value] : statusLabels[value]}</span>`;
  };
  const empty = (title, description, image = 'cup') => `<div class="empty">${icon(image)}<h3>${title}</h3><p>${description}</p></div>`;
  function heading(title, description, actions = '') { return `<header class="page-heading"><div><p class="eyebrow">CALCR WORKSPACE</p><h1>${title}</h1><p>${description}</p></div><div class="page-heading-actions">${actions}</div></header>`; }
  function stat(label, value, subtitle, glyph = 'chart') { return `<article class="stat-card"><div class="stat-card-top"><span>${label}</span><span class="stat-icon">${icon(glyph)}</span></div><strong>${value}</strong><small>${subtitle}</small></article>`; }
  function bill(value, showTotal = true) { return `<div class="bill"><div class="bill-row"><span>Subtotal (${value.count} item)</span><span>${money(value.subtotal)}</span></div>${value.discount ? `<div class="bill-row"><span>Diskon${value.discountType === 'percent' ? ` ${value.discountInput}%` : ''}</span><span>−${money(value.discount)}</span></div>` : ''}<div class="bill-row"><span>Pajak ${number(value.taxRate * 100)}%</span><span>${money(value.tax)}</span></div>${showTotal ? `<div class="bill-row total"><span>Total pembayaran</span><strong>${money(value.total)}</strong></div>` : ''}</div>`; }
  function optionsLabel(item) { return item.size === 'Standard' ? 'Porsi standar' : [item.size, item.milk, item.sugar].join(' · '); }
  function modalItems(order) { return order.items.map(item => `<div class="modal-item"><div><strong>${item.quantity} × ${esc(item.name)}</strong><small>${esc(optionsLabel(item))}</small><small>${money(item.unitPrice)} / item</small></div><strong>${money(item.lineTotal)}</strong></div>`).join(''); }

  async function bootstrap() {
    try {
      if (location.protocol === 'file:') throw new Error('Gunakan server CALCR.');
      const status = await api('/api/auth/status'); S.setup = status.needsSetup;
      $('#server-help').hidden = true;
      if (status.user) { S.user = status.user; await enterWorkspace(); return; }
      $('#workspace').hidden = true; $('#auth-screen').hidden = false; $('#auth-form').hidden = false;
      $('#setup-name-field').hidden = !S.setup; $('#setup-name-field input').required = S.setup;
      $('#auth-title').textContent = S.setup ? 'Siapkan workspace-mu.' : 'Selamat datang kembali.';
      $('#auth-description').textContent = S.setup ? 'Buat akun admin pertama untuk mulai mengelola CALCR. Data transaksi akan disimpan di server.' : 'Masuk untuk mengelola pesanan dan aktivitas hari ini.';
      $('#auth-submit').innerHTML = `${S.setup ? 'Buat akun admin' : 'Masuk ke workspace'} <span aria-hidden="true">→</span>`;
      $('#auth-form [name="password"]').autocomplete = S.setup ? 'new-password' : 'current-password';
    } catch {
      $('#workspace').hidden = true; $('#auth-screen').hidden = false; $('#auth-form').hidden = true; $('#server-help').hidden = false;
      $('#auth-title').textContent = 'Workspace kasir CALCR.'; $('#auth-description').textContent = 'Sistem kasir menggunakan server bersama agar pesanan pelanggan terhubung langsung.';
    }
  }
  function resetSessionState() {
    source?.close(); clearInterval(poll);
    S.user = null; S.data = null; S.report = null; S.from = ''; S.to = ''; S.afterShift = null; S.settingsDirty = false;
  }
  async function enterWorkspace() {
    $('#auth-screen').hidden = true; $('#workspace').hidden = false;
    await loadState();
    connect();
    // Keep a short polling fallback: some proxies/tunnels can leave an SSE connection
    // open while delaying or dropping its change events.
    clearInterval(poll); poll = setInterval(() => { if (!document.hidden) loadState().catch(() => {}); }, 4000);
  }
  function connect() {
    source?.close(); source = new EventSource('/api/pos/events');
    source.addEventListener('ready', () => { $('#connection-status').textContent = 'Terhubung'; $('#connection-status').classList.remove('offline'); });
    source.addEventListener('change', () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => loadState().catch(handleFailure), 200); });
    source.addEventListener('auth', () => { resetSessionState(); $('#pos-dialog').close(); bootstrap(); });
    source.onerror = () => { $('#connection-status').textContent = 'Menghubungkan ulang'; $('#connection-status').classList.add('offline'); };
  }
  function handleFailure(error) {
    if (error.status === 401) { resetSessionState(); $('#pos-dialog').close(); bootstrap(); }
    else toast(error.message || 'Permintaan belum berhasil.', true);
  }
  async function loadState() {
    if (loading) return loading;
    loading = (async () => {
      const next = await api('/api/pos/state');
      const changed = !S.data || next.revision !== S.data.revision;
      S.data = next; S.user = S.data.user;
      if (!changed) return;
      normalizeView();
      if (!S.from) S.from = S.to = S.data.todayDate;
      if (['reports', 'history'].includes(S.view) && S.from && S.to) S.report = await api(`/api/pos/reports?from=${S.from}&to=${S.to}`);
      renderChrome();
      if (!(S.view === 'settings' && S.settingsDirty)) renderPage();
    })();
    try { await loading; } finally { loading = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.user) loadState().catch(() => {});
  });
  function renderChrome() {
    const pending = S.data.orders.filter(order => order.status === 'new').length;
    $('#workspace-nav').innerHTML = navigation.map(([view, label, glyph]) => {
      const active = sectionFor(S.view) === view;
      const count = view === 'orders' ? pending : 0;
      return `<a href="#${view}" class="nav-item${active ? ' active' : ''}" aria-label="${label}" title="${label}"${active ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span>${count ? `<span class="nav-badge">${count}</span>` : ''}</a>`;
    }).join('');
    $('#workspace-admin').innerHTML = admin() ? `<a href="#settings" class="nav-item${S.view === 'settings' ? ' active' : ''}" aria-label="Pengaturan" title="Pengaturan"${S.view === 'settings' ? ' aria-current="page"' : ''}>${icon('settings')}<span>Pengaturan</span></a>` : '';
    $('#pending-count').textContent = pending;
    $('#staff-avatar').textContent = S.user.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    $('#staff-name').textContent = S.user.name; $('#staff-role').textContent = admin() ? 'Admin / Owner' : 'Kasir';
    $('#store-location').textContent = S.data.settings.address || 'Bogor';
    const shiftPill = $('#topbar-shift');
    if (shiftPill) {
      shiftPill.className = `shift-pill ${S.data.activeShift ? 'open' : 'closed'}`;
      shiftPill.textContent = S.data.activeShift ? 'Shift aktif' : 'Buka shift';
      shiftPill.title = S.data.activeShift ? `Kelola shift · ${S.data.activeShift.openedBy}` : 'Buka shift kasir';
    }
    $('#footer-shift').textContent = S.data.activeShift ? `Shift aktif · ${S.data.activeShift.openedBy} · ${timeText(S.data.activeShift.openedAt)}` : 'Shift belum dibuka';
  }
  function renderPage() {
    if (!S.data) return;
    const current = document.activeElement; const focusId = current?.closest('#pos-main') ? current.id : '';
    const cursor = current instanceof HTMLInputElement || current instanceof HTMLTextAreaElement ? current.selectionStart : null;
    const scrollPositions = ['.catalog-grid', '.cart-lines'].map(selector => { const element = $(selector); const visible = Boolean(element?.clientHeight); return { selector, visible, top: element?.scrollTop || 0, bottom: visible && element.scrollHeight - element.clientHeight - element.scrollTop < 20 }; });
    const pages = { pos: posPage, orders: ordersPage, kitchen: kitchenPage, runner: runnerPage, tables: tableDirectoryPage, catalog: catalogPage, stock: stockPage, shifts: shiftsPage, reports: reportsPage, history: historyPage, settings: settingsPage };
    $('#pos-main').classList.toggle('is-pos', S.view === 'pos');
    $('#workspace').classList.toggle('is-selling', S.view === 'pos');
    $('#workspace').classList.toggle('ticket-view', S.view === 'pos' && S.posPanel === 'ticket');
    $('#pos-main').innerHTML = pages[S.view]();
    for (const { selector, visible, top, bottom } of scrollPositions) { const element = $(selector); if (element && visible) element.scrollTop = selector === '.cart-lines' && bottom ? element.scrollHeight : top; }
    document.title = `${({ kitchen: 'Bar & Kitchen', runner: 'Runner', stock: 'Pergerakan stok', shifts: 'Shift kasir', history: 'Riwayat transaksi', settings: 'Pengaturan' })[S.view] || navigation.find(([key]) => key === S.view)?.[1] || 'Kasir'} — CALCR POS`;
    if (focusId) { const next = document.getElementById(focusId); if (next) { next.focus({ preventScroll: true }); if (cursor !== null && (next instanceof HTMLTextAreaElement || ['text', 'search', 'tel'].includes(next.type))) next.setSelectionRange(cursor, cursor); } }
  }
  function go(view) { $('#workspace').classList.remove('sidebar-open'); if (location.hash === `#${view}`) { S.view = view; normalizeView(); renderChrome(); renderPage(); } else location.hash = view; }
  function ordersTable(orders, receipt = false) {
    if (!orders.length) return empty('Belum ada transaksi.', 'Pesanan dan pembayaran yang tercatat akan tampil di sini.', 'bag');
    return `<div class="table-scroll"><table class="data-table"><thead><tr><th>Pesanan</th><th>Pelanggan</th><th>Meja</th><th>Total</th><th>Pembayaran</th><th></th></tr></thead><tbody>${orders.map(order => `<tr><td><strong>${esc(order.code)}</strong><small>${dateText(order.payment?.at || order.createdAt)} · ${timeText(order.payment?.at || order.createdAt)}</small></td><td>${esc(order.customer.name)}</td><td>${esc(order.table)}</td><td><strong>${money(order.totals.total)}</strong></td><td>${badge(order.paymentStatus, 'payment')}</td><td><button class="text-button" data-action="${receipt ? 'receipt' : 'order'}" data-id="${order.id}">${receipt ? 'Struk' : 'Lihat'} ${icon('arrow')}</button></td></tr>`).join('')}</tbody></table></div>`;
  }

  function draftProductQty(productId, excludeIndex = null) {
    return S.draft.items.reduce((sum, item, index) => index !== excludeIndex && item.productId === productId ? sum + item.quantity : sum, 0);
  }
  function draftQuote() {
    const items = S.draft.items.map(item => core.priceItem(product(item.productId), item, S.data.settings.options));
    return { items, totals: items.length ? core.calculate(items, S.data.settings.taxRate, { type: S.draft.discountType, value: Number(S.draft.discountValue) || 0 }) : { subtotal: 0, discount: 0, tax: 0, total: 0, count: 0, taxRate: S.data.settings.taxRate } };
  }
  function posPage() {
    const activeProducts = S.data.products.filter(p => p.active);
    const categories = Object.entries(categoryNames).filter(([key]) => key === 'all' || activeProducts.some(p => p.category === key));
    if (!categories.some(([key]) => key === S.category)) S.category = 'all';
    const matches = activeProducts.filter(p => (S.category === 'all' || p.category === S.category) && `${p.name} ${p.description}`.toLowerCase().includes(S.search.toLowerCase()));
    const tables = S.data.settings.tables.filter(table => table.active);
    if (tables.length && !tables.some(table => table.id === S.draft.table)) { S.draft.table = tables[0].id; saveDraft(); }
    const totalCount = S.draft.items.reduce((sum, item) => sum + item.quantity, 0);
    let quote, error;
    try { quote = draftQuote(); } catch (failure) { error = failure.message; quote = { items: [], totals: { subtotal: 0, discount: 0, tax: 0, total: 0, count: 0, taxRate: S.data.settings.taxRate } }; }
    if (!error) {
      for (const item of S.draft.items) {
        const p = product(item.productId);
        if (p?.stockTracked && draftProductQty(p.id) > p.stock) { error = `Stok ${p.name} tersisa ${p.stock}. Sesuaikan jumlah pesanan.`; break; }
      }
    }
    const categoryCount = key => key === 'all' ? activeProducts.length : activeProducts.filter(p => p.category === key).length;
    const categoryIcons = { all: 'grid', coffee: 'cup', 'non-coffee': 'takeaway', food: 'menu', snack: 'bag' };
    const canSubmit = S.draft.items.length > 0 && !error;
    return `<div class="pos-page">
      <div class="pos-shell${S.posPanel === 'ticket' ? ' show-ticket' : ''}">
        <section class="pos-cart" aria-labelledby="ticket-heading">
          <header class="cart-title">
            <div class="cart-title-label"><span class="ticket-mark">${icon('receipt')}</span><div><h2 id="ticket-heading" tabindex="-1">Pesanan baru</h2><small>Draf transaksi <span>·</span> ${totalCount} item</small></div></div>
            <button type="button" class="icon-button ticket-reset" data-action="clear-draft" aria-label="Kosongkan tiket" title="Kosongkan tiket" ${!totalCount && !S.draft.customer.name && !S.draft.customer.phone && !S.draft.note && !S.draft.discountValue ? 'disabled' : ''}>${icon('trash')}</button>
          </header>
          <div class="cart-service-bar">
            <div class="service-toggle" role="group" aria-label="Jenis pesanan">
              <button type="button" class="service-btn${S.draft.service === 'dinein' ? ' active' : ''}" aria-pressed="${S.draft.service === 'dinein'}" data-action="set-service" data-service="dinein">${icon('table')}Dine-in</button>
              <button type="button" class="service-btn${S.draft.service === 'takeaway' ? ' active' : ''}" aria-pressed="${S.draft.service === 'takeaway'}" data-action="set-service" data-service="takeaway">${icon('takeaway')}Takeaway</button>
            </div>
            <label class="ticket-table">${icon('table')}<select id="draft-table" class="ticket-select" data-draft="table" aria-label="Pilih meja" ${S.draft.service === 'takeaway' || !tables.length ? 'disabled' : ''}>${S.draft.service === 'takeaway' ? '<option value="Takeaway">Bawa pulang</option>' : tables.length ? tables.map(table => `<option value="${esc(table.id)}" ${S.draft.table === table.id ? 'selected' : ''}>${esc(table.name)}</option>`).join('') : '<option value="">Tanpa meja</option>'}</select></label>
          </div>
          <button type="button" class="ticket-customer" data-action="draft-customer">
            <span class="customer-icon">${icon('user')}</span><span><strong>${esc(S.draft.customer.name || 'Pelanggan (opsional)')}</strong>${S.draft.customer.phone ? `<small>${esc(S.draft.customer.phone)}</small>` : ''}</span><span class="customer-edit">${icon('edit')}</span>
          </button>
          <div class="ticket-columns" aria-hidden="true"><span>Menu pesanan</span><span>Jumlah</span><span>Total</span></div>
          <div class="cart-lines" tabindex="0" aria-label="Daftar item pesanan">${S.draft.items.map((item, index) => {
            const p = product(item.productId);
            let unit = 0; try { unit = core.priceItem(p, item, S.data.settings.options).unitPrice; } catch {}
            return `<article class="pos-line">
              <div class="pos-line-info"><button type="button" class="pos-line-name" data-action="edit-draft" data-index="${index}" title="Ubah pilihan ${esc(p?.name)}">${esc(p?.name || 'Menu tidak tersedia')}${icon('edit')}</button><p>${esc(optionsLabel(item))}</p><small>${money(unit)} / item</small></div>
              <div class="line-qty"><button type="button" data-action="draft-qty" data-index="${index}" data-step="-1" aria-label="Kurangi ${esc(p?.name)}">−</button><span>${item.quantity}</span><button type="button" data-action="draft-qty" data-index="${index}" data-step="1" aria-label="Tambah ${esc(p?.name)}" ${item.quantity >= 99 ? 'disabled' : ''}>+</button></div>
              <div class="pos-line-price"><strong>${money(unit * item.quantity)}</strong><button type="button" data-action="remove-draft" data-index="${index}" aria-label="Hapus ${esc(p?.name)}" title="Hapus item">${icon('close')}</button></div>
            </article>`;
          }).join('') || `<div class="cart-empty"><span class="empty-ticket-mark">${icon('receipt')}</span><h3>Belum ada item</h3><p>Pilih menu untuk mulai transaksi.</p></div>`}</div>
          ${S.draft.note ? `<button type="button" class="ticket-note" data-action="draft-note">${icon('note')}<span>${esc(S.draft.note)}</span>${icon('edit')}</button>` : ''}
          <div class="ticket-tools" aria-label="Aksi tiket">
            <button type="button" data-action="draft-discount" class="${quote.totals.discount ? 'has-value' : ''}" ${!totalCount ? 'disabled' : ''}>${icon('discount')}<span>${quote.totals.discount ? 'Ubah diskon' : 'Diskon'}</span></button>
            <button type="button" data-action="draft-note" class="${S.draft.note ? 'has-value' : ''}">${icon('note')}<span>Catatan</span></button>
            <button type="button" data-action="save-order" ${!canSubmit ? 'disabled' : ''}>${icon('save')}<span>Simpan tiket</span></button>
          </div>
          <footer class="cart-footer">
            <div id="draft-bill">${bill(quote.totals, false)}${error ? `<p class="form-error">${esc(error)}</p>` : ''}</div>
            <div class="cart-buttons"><button type="button" class="checkout-button" data-action="create-pay" ${!canSubmit ? 'disabled' : ''}><span><small>Total pembayaran</small><strong>${money(quote.totals.total)}</strong></span><span class="checkout-label">Bayar ${icon('arrow')}</span></button></div>
            <p class="cart-autosave"><span></span> Draf tersimpan otomatis <span class="payment-types">TUNAI / QRIS</span></p>
          </footer>
          <button type="button" class="back-to-menu" data-action="pos-panel" data-panel="catalog">${icon('back')} Kembali ke menu</button>
        </section>
        <section class="pos-catalog" aria-labelledby="catalog-heading">
          <div class="catalog-toolbar">
            <header class="catalog-heading"><div><h1 id="catalog-heading" tabindex="-1">Pilih menu</h1><p>${matches.length} menu${S.search ? ' ditemukan' : ' aktif'}</p></div></header>
            <label class="search pos-search">${icon('search')}<input id="pos-menu-search" type="search" placeholder="Cari menu…" aria-label="Cari menu kasir" value="${esc(S.search)}" data-search="pos" /><kbd>/</kbd></label>
          </div>
          ${categories.length > 2 ? `<div class="pos-categories" role="group" aria-label="Kategori menu">${categories.map(([key, name]) => `<button type="button" class="category-button${S.category === key ? ' active' : ''}" data-category="${key}" aria-pressed="${S.category === key}">${icon(categoryIcons[key])}<span>${name}</span><b>${categoryCount(key)}</b></button>`).join('')}</div>` : ''}
          <div class="catalog-grid" tabindex="0" aria-label="Daftar menu">${matches.map(p => {
            const soldOut = p.stockTracked && p.stock <= 0;
            const inCart = draftProductQty(p.id);
            const customDrink = p.customizable !== false && !['food', 'snack'].includes(p.category);
            return `<article class="catalog-card${inCart ? ' in-cart' : ''}${soldOut ? ' sold-out' : ''}">
              <button type="button" class="catalog-card-main" data-action="customize" data-id="${esc(p.id)}" aria-label="Pilih varian ${esc(p.name)}" ${soldOut ? 'disabled' : ''}>
                <div class="catalog-thumb"><img src="${esc(p.image)}" alt="${esc(p.name)}" draggable="false" />${inCart ? `<span class="catalog-qty-badge">${icon('check')}${inCart} di tiket</span>` : ''}${p.stockTracked ? `<span class="catalog-stock-badge${p.stock <= p.lowStock ? ' low' : ''}">${soldOut ? 'Habis' : `Stok ${p.stock}`}</span>` : ''}</div>
                <div class="catalog-card-content"><h3>${esc(p.name)}</h3><div class="catalog-card-bottom"><strong>${money(p.price)}</strong></div></div>
              </button>
              <button type="button" class="catalog-quick-add" data-action="quick-add" data-id="${esc(p.id)}" ${soldOut ? 'disabled' : ''} aria-label="Tambah cepat ${esc(p.name)}" title="Tambah 1 (${customDrink ? 'pilihan standar' : 'porsi standar'})">${icon('plus')}</button>
            </article>`;
          }).join('') || `<div class="catalog-no-results">${empty('Belum menemukan yang dicari?', 'Coba kata kunci lain atau pilih kategori Semua menu.', 'search')}<button type="button" class="button secondary" data-action="reset-menu-search">Tampilkan semua menu</button></div>`}</div>
        </section>
      </div>
      <div class="mobile-ticket-bar${!totalCount || S.posPanel === 'ticket' ? ' is-hidden' : ''}"><span>${totalCount} item<strong>${money(quote.totals.total)}</strong></span><button type="button" data-action="pos-panel" data-panel="ticket">Lihat pesanan ${icon('arrow')}</button></div>
    </div>`;
  }

  function orderCard(order, kitchen = false, runner = false) {
    const next = { queued: ['processing', 'Mulai racik'], processing: ['ready', 'Tandai siap'], ready: ['completed', runner ? 'Tandai diantar' : 'Sajikan / selesai'] }[order.status];
    const shortCode = order.code.split('-').pop();
    if (kitchen) {
      return `<article class="order-card kds-card kds-${order.status}">
        <div class="kds-head">
          <div><strong class="kds-number">#${esc(shortCode)}</strong><small>${esc(order.code)} · ${timeText(order.createdAt)}</small></div>
          <span class="badge ${order.source === 'customer' ? 'blue' : ''}">${order.source === 'customer' ? 'Online' : 'Kasir'}</span>
        </div>
        <div class="kds-meta"><strong>${esc(order.customer.name)}</strong><span>${esc(order.table)} · ${order.service === 'takeaway' ? 'Takeaway' : 'Dine-in'}</span></div>
        <ul class="kitchen-items">${order.items.map(item => `<li><span class="kds-qty">${item.quantity}×</span><div><strong>${esc(item.name)}</strong><div class="variant-chips">${(item.size === 'Standard' ? ['Porsi standar'] : [item.size, item.milk, item.sugar]).map(m => `<span class="variant-chip">${esc(m)}</span>`).join('')}</div></div></li>`).join('')}</ul>
        ${order.note ? `<p class="order-note">Catatan: ${esc(order.note)}</p>` : ''}
        <div class="order-card-actions"><button class="button secondary" data-action="order" data-id="${order.id}">Rincian</button>${next ? `<button class="button primary" data-action="progress" data-id="${order.id}" data-status="${next[0]}">${next[1]}</button>` : ''}</div>
      </article>`;
    }
    return `<article class="order-card"><div class="order-card-top"><div><strong>${esc(order.code)}</strong><small>${dateText(order.createdAt)} · ${timeText(order.createdAt)}</small></div><span class="badge ${order.source === 'customer' ? 'blue' : ''}">${order.source === 'customer' ? 'Online' : 'Kasir'}</span></div><h3>${esc(order.customer.name)}</h3><p class="order-table">${esc(order.table)} · ${order.service === 'takeaway' ? 'Takeaway' : 'Dine-in'}</p><div class="order-items-preview">${order.items.slice(0, 2).map(item => `${item.quantity} × ${esc(item.name)}`).join('<br />')}${order.items.length > 2 ? `<br />+ ${order.items.length - 2} menu lainnya` : ''}</div><div class="order-card-bottom"><strong>${money(order.totals.total)}</strong>${badge(order.paymentStatus, 'payment')}</div><div style="margin-top:12px">${badge(order.status)}</div><div class="order-card-actions"><button class="button secondary" data-action="order" data-id="${order.id}">Rincian</button>${order.paymentStatus === 'unpaid' && order.status !== 'cancelled' ? `<button class="button primary" data-action="pay-order" data-id="${order.id}">Terima pembayaran</button>` : next && order.paymentStatus === 'paid' ? `<button class="button primary" data-action="progress" data-id="${order.id}" data-status="${next[0]}">${next[1]}</button>` : ''}</div></article>`;
  }
  function ordersPage() {
    const accepts = (order, filter) => filter === 'all' || (filter === 'active' ? ['new', 'queued', 'processing', 'ready'].includes(order.status) : order.status === filter);
    const matches = S.data.orders.filter(order => accepts(order, S.orderFilter) && `${order.code} ${order.customer.name} ${order.table}`.toLowerCase().includes(S.search.toLowerCase()));
    return `${heading('Pesanan', 'Terima pembayaran dan kelola pesanan pelanggan.', `<button class="button primary" data-action="new-pos">Pesanan baru${icon('plus')}</button>`)}
      ${orderTabs()}
      <div class="toolbar"><div class="tabs">${[['active', 'Aktif'], ['completed', 'Selesai'], ['all', 'Semua']].map(([value, label]) => `<button type="button" class="tab${S.orderFilter === value ? ' active' : ''}" data-order-filter="${value}" aria-pressed="${S.orderFilter === value}">${label}<span>${S.data.orders.filter(order => accepts(order, value)).length}</span></button>`).join('')}</div><label class="search">${icon('search')}<input id="order-search" type="search" data-search="orders" placeholder="Cari nama, meja, atau kode…" value="${esc(S.search)}" aria-label="Cari pesanan" /></label></div>
      ${matches.length ? `<div class="order-grid">${matches.map(value => orderCard(value)).join('')}</div>` : `<section class="panel">${empty('Belum ada pesanan di sini.', 'Pesanan pelanggan dan transaksi kasir akan tampil secara otomatis.', 'bag')}</section>`}`;
  }
  function orderTabs() { return `<nav class="section-tabs" aria-label="Tampilan pesanan"><a href="#orders"${S.view === 'orders' ? ' aria-current="page"' : ''}>Daftar pesanan</a><a href="#kitchen"${S.view === 'kitchen' ? ' aria-current="page"' : ''}>Bar &amp; Kitchen</a><a href="#runner"${S.view === 'runner' ? ' aria-current="page"' : ''}>Runner</a></nav>`; }
  function kitchenPage() {
    return `${heading('Pesanan', 'Pantau pesanan yang sedang disiapkan.')}${orderTabs()}<div class="kitchen-grid">${[['queued', 'Antre racik'], ['processing', 'Sedang diracik'], ['ready', 'Siap disajikan']].map(([status, label]) => { const orders = S.data.orders.filter(value => value.status === status && value.paymentStatus === 'paid').sort((a, b) => a.createdAt.localeCompare(b.createdAt)); return `<section class="kitchen-column"><h2>${label}<span>${orders.length} pesanan</span></h2>${orders.map(value => orderCard(value, true)).join('') || empty('Antrean kosong.', 'Pesanan yang sudah dibayar akan tampil di sini.','cup')}</section>`; }).join('')}</div>`;
  }
  function runnerPage() {
    const orders = S.data.orders.filter(value => value.status === 'ready' && value.paymentStatus === 'paid').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    return `${heading('Runner', 'Ambil pesanan yang sudah siap, antar ke meja, lalu tandai sudah diantar.')}${orderTabs()}${orders.length ? `<div class="runner-grid">${orders.map(value => orderCard(value, true, true)).join('')}</div>` : `<section class="panel">${empty('Belum ada pesanan siap diantar.', 'Pesanan akan muncul di sini setelah Bar & Kitchen menandainya siap.','cup')}</section>`}`;
  }
  function tablesPage() {
    return `<div class="panel-header"><div><h2>Meja & area</h2><p>Atur meja dan cetak QR pemesanan pelanggan.</p></div><button class="button primary" data-action="edit-table">Tambah meja${icon('plus')}</button></div><div class="table-grid">${S.data.settings.tables.map(table => { const orders = S.data.orders.filter(order => order.table === table.id && !['completed', 'cancelled', 'refunded'].includes(order.status)); return `<article class="table-card${orders.length ? ' occupied' : ''}"><div class="table-card-head">${icon('table')}<span class="badge ${orders.length ? 'green' : ''}">${!table.active ? 'Nonaktif' : orders.length ? 'Terisi' : 'Tersedia'}</span></div><h3>${esc(table.name)}</h3><p>${table.capacity} kursi · ${orders.length} pesanan aktif</p>${orders.slice(0, 3).map(order => `<button class="table-order-link" data-action="order" data-id="${order.id}">${esc(order.customer.name)} · ${money(order.totals.total)} →</button>`).join('')}<div class="section-tools"><button class="text-button" data-action="table-order" data-id="${esc(table.id)}">Pesan${icon('plus')}</button><button class="text-button" data-action="table-qr" data-id="${esc(table.id)}">QR meja</button><button class="text-button" data-action="edit-table" data-id="${esc(table.id)}">Ubah</button></div></article>`; }).join('')}</div>`;
  }
  function tableDirectoryPage() {
    const tables = S.data.settings.tables.filter(table => table.active).map(table => ({
      table,
      orders: S.data.orders.filter(order => order.table === table.id && !['completed', 'cancelled', 'refunded'].includes(order.status)),
    })).sort((a, b) => Number(a.orders.length > 0) - Number(b.orders.length > 0) || a.table.name.localeCompare(b.table.name, 'id'));
    const available = tables.filter(entry => !entry.orders.length).length;
    const actions = admin() ? `<button class="button secondary" data-action="manage-tables">Kelola meja${icon('settings')}</button><button class="button primary" data-action="edit-table">Tambah meja${icon('plus')}</button>` : '';
    const cards = tables.map(({ table, orders }) => {
      const url = tableOrderUrl(table.id);
      const image = tableQrImage(url);
      return `<article class="table-card table-directory-card${orders.length ? ' occupied' : ''}">
        <div class="table-card-head">${icon('table')}<span class="badge ${orders.length ? 'orange' : 'green'}">${orders.length ? 'Terisi' : 'Tersedia'}</span></div>
        <h3>${esc(table.name)}</h3><p>${table.capacity} kursi · ${orders.length} pesanan aktif</p>
        ${orders.slice(0, 2).map(order => `<button class="table-order-link" data-action="order" data-id="${order.id}">${esc(order.customer.name)} · ${money(order.totals.total)} →</button>`).join('')}
        <div class="table-booking-link"><span>Link pemesanan pelanggan</span><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></div>
        <img class="table-card-qr" src="${image}" alt="Barcode QR pemesanan ${esc(table.name)}" width="190" height="190" />
        <div class="section-tools"><button class="button secondary small" data-action="table-qr" data-id="${esc(table.id)}">Cetak QR${icon('print')}</button><button class="button primary small" data-action="table-order" data-id="${esc(table.id)}">Buat pesanan kasir${icon('plus')}</button>${admin() ? `<button class="text-button" data-action="edit-table" data-id="${esc(table.id)}">Ubah meja</button>` : ''}</div>
      </article>`;
    }).join('');
    return `${heading('Meja', 'Lihat meja yang tersedia, buka tautan pemesanan, atau bagikan QR kepada pelanggan.', actions)}
      <div class="table-overview"><div><span>Meja tersedia</span><strong>${available}</strong></div><div><span>Meja terisi</span><strong>${tables.length - available}</strong></div><div><span>Total meja aktif</span><strong>${tables.length}</strong></div></div>
      ${cards ? `<div class="table-grid table-directory-grid">${cards}</div>` : `<section class="panel">${empty('Belum ada meja aktif.', admin() ? 'Tambahkan meja agar pelanggan dapat memesan melalui tautan atau QR.' : 'Hubungi admin untuk mengaktifkan meja pemesanan.', 'table')}${admin() ? '<div class="empty-action"><button class="button primary" data-action="edit-table">Tambah meja</button></div>' : ''}</section>`}`;
  }
  const catalogTabs = () => `<div class="tabs"><a class="tab${S.view === 'catalog' ? ' active' : ''}" href="#catalog">Daftar menu</a><a class="tab${S.view === 'stock' ? ' active' : ''}" href="#stock">Pergerakan stok</a></div>`;
  function catalogPage() {
    const matches = S.data.products.filter(p => `${p.name} ${categoryNames[p.category]}`.toLowerCase().includes(S.search.toLowerCase()));
    return `${heading('Menu & stok', 'Kelola harga, ketersediaan, dan stok setiap menu.', admin() ? `<button class="button primary" data-action="edit-product">Tambah menu${icon('plus')}</button>` : '')}<div class="toolbar">${catalogTabs()}<label class="search">${icon('search')}<input id="catalog-search" type="search" data-search="catalog" value="${esc(S.search)}" placeholder="Cari menu…" aria-label="Cari daftar menu" /></label></div><section class="panel"><div class="table-scroll"><table class="data-table"><thead><tr><th>Menu</th><th>Kategori</th><th>Harga dasar</th><th>HPP</th><th>Stok</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${matches.map(p => `<tr><td><div class="product-cell"><img src="${esc(p.image)}" alt="" /><div><strong>${esc(p.name)}</strong><small>${esc(p.description)}</small></div></div></td><td>${categoryNames[p.category]}</td><td><strong>${money(p.price)}</strong></td><td>${money(p.cost)}</td><td><span class="stock-number${p.stockTracked && p.stock <= p.lowStock ? ' low' : ''}">${p.stockTracked ? p.stock : '∞'}</span><small>${p.stockTracked ? 'Batas rendah: ' + p.lowStock : 'Tidak dipantau'}</small></td><td><span class="badge ${p.active ? 'green' : 'red'}">${p.active ? 'Aktif' : 'Nonaktif'}</span></td><td>${admin() ? `<div class="section-tools"><button class="text-button" data-action="edit-product" data-id="${p.id}">Ubah</button><button class="text-button" data-action="stock" data-id="${p.id}">Stok</button></div>` : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function stockPage() {
    return `${heading('Pergerakan stok', 'Reservasi pesanan, pembatalan, dan penyesuaian tercatat otomatis.')}<div class="toolbar">${catalogTabs()}<span class="badge">100 PERGERAKAN TERAKHIR</span></div><section class="panel">${S.data.stockMovements.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Waktu</th><th>Menu</th><th>Perubahan</th><th>Sisa</th><th>Keterangan</th><th>Dicatat oleh</th></tr></thead><tbody>${S.data.stockMovements.map(move => `<tr><td>${dateText(move.at)}<small>${timeText(move.at)}</small></td><td><strong>${esc(move.productName)}</strong></td><td><span class="badge ${move.delta >= 0 ? 'green' : 'orange'}">${move.delta > 0 ? '+' : ''}${move.delta}</span></td><td>${move.balance}</td><td>${esc(move.reason)}</td><td>${esc(move.actor)}</td></tr>`).join('')}</tbody></table></div>` : empty('Belum ada pergerakan stok.', 'Aktifkan pemantauan stok pada menu, lalu tambahkan persediaan awal.','stock')}</section>`;
  }
  function shiftsPage() {
    const shift = S.data.activeShift;
    const movements = S.data.cashMovements.filter(move => move.shiftId === shift?.id);
    return `${heading('Shift & kas', 'Modal awal, penjualan tunai, mutasi, hingga rekonsiliasi.', `<button class="button ${shift ? 'secondary' : 'primary'}" data-action="${shift ? 'close-shift' : 'open-shift'}">${shift ? 'Tutup shift' : 'Buka shift'}${icon('wallet')}</button>`)}<div class="shift-layout"><section class="shift-card"><p class="eyebrow">${shift ? 'SHIFT SEDANG BERJALAN' : 'SIAP UNTUK SHIFT BERIKUTNYA'}</p><h2>${shift ? esc(shift.openedBy) : 'Shift belum dibuka'}</h2><p>${shift ? `Dibuka ${dateText(shift.openedAt)} pukul ${timeText(shift.openedAt)} · ${shift.transactions} transaksi dibayar` : 'Catat uang modal di laci kas untuk memulai penerimaan pembayaran.'}</p>${shift ? `<div class="bill"><div class="bill-row"><span>Modal awal</span><strong>${money(shift.openingCash)}</strong></div><div class="bill-row"><span>Penjualan tunai</span><strong>${money(shift.cashSales)}</strong></div><div class="bill-row"><span>Kas masuk / keluar</span><strong>${money(shift.cashIn)} / ${money(shift.cashOut)}</strong></div><div class="bill-row"><span>Refund tunai</span><strong>−${money(shift.cashRefunds)}</strong></div><div class="bill-row total"><span>Kas seharusnya</span><strong>${money(shift.expectedCash)}</strong></div><div class="bill-row"><span>Penjualan QRIS (di luar laci)</span><strong>${money(shift.qrisSales)}</strong></div></div><div class="section-tools"><button class="button primary" data-action="cash-in">Kas masuk${icon('plus')}</button><button class="button secondary" data-action="cash-out">Kas keluar</button></div>` : `<button class="button primary" data-action="open-shift" style="margin-top:24px">Buka shift${icon('arrow')}</button>`}</section><section class="panel"><div class="panel-header"><div><h2>Mutasi kas shift aktif</h2><p>Selain penjualan dan pengembalian dana.</p></div>${icon('wallet')}</div>${movements.length ? `<div class="rank-list">${movements.map(move => `<div class="rank-item"><span>${move.direction === 'in' ? '+' : '−'}</span><div><strong>${esc(move.reason)}</strong><small>${timeText(move.at)} · ${esc(move.by)}</small></div><b>${money(move.amount)}</b></div>`).join('')}</div>` : empty('Belum ada mutasi.', 'Catat tambahan modal atau pengeluaran dari laci kas.','wallet')}</section></div><section class="panel"><div class="panel-header"><div><h2>Riwayat shift</h2><p>Kas terhitung dibandingkan kas seharusnya.</p></div></div>${S.data.shifts.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Dibuka</th><th>Kasir</th><th>Ditutup</th><th>Seharusnya</th><th>Terhitung</th><th>Selisih</th></tr></thead><tbody>${S.data.shifts.map(value => `<tr><td>${dateText(value.openedAt)}<small>${timeText(value.openedAt)}</small></td><td>${esc(value.openedBy)}</td><td>${value.closedAt ? `${dateText(value.closedAt)}<small>${timeText(value.closedAt)} · ${esc(value.closedBy)}</small>` : '<span class="badge green">Masih aktif</span>'}</td><td>${value.closedAt ? money(value.expectedCash) : '—'}</td><td>${value.closedAt ? money(value.closingCash) : '—'}</td><td>${value.closedAt ? `<span class="badge ${value.variance === 0 ? 'green' : 'orange'}">${value.variance > 0 ? '+' : ''}${money(value.variance)}</span>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : empty('Riwayat shift masih kosong.', 'Shift yang dibuka dan ditutup akan tersimpan di sini.','clock')}</section>`;
  }

  function reportFilters() { return `<nav class="section-tabs" aria-label="Tampilan laporan"><a href="#reports"${S.view === 'reports' ? ' aria-current="page"' : ''}>Ringkasan penjualan</a><a href="#history"${S.view === 'history' ? ' aria-current="page"' : ''}>Riwayat transaksi</a></nav><form id="report-filter-form" class="report-filters"><label class="field"><span>Dari tanggal</span><input type="date" name="from" value="${S.from}" required /></label><label class="field"><span>Sampai tanggal</span><input type="date" name="to" value="${S.to}" required /></label><button type="submit" class="button primary">Tampilkan laporan</button></form>`; }
  function currentReport() { return S.report && S.report.from === S.from && S.report.to === S.to ? S.report : S.from === S.data.todayDate && S.to === S.data.todayDate ? S.data.today : null; }
  function reportsPage() {
    const report = currentReport();
    return `${heading('Laporan penjualan', 'Ringkasan pembayaran tercatat, diskon, pajak, dan refund.', `<button class="button secondary" data-action="export-csv">Ekspor CSV${icon('download')}</button><button class="button secondary" data-action="print-report">Cetak${icon('print')}</button>`)}${reportFilters()}${!report ? `<section class="panel">${empty('Pilih rentang laporan.', 'Tekan Tampilkan laporan untuk memuat data pada rentang tanggal pilihan.','chart')}</section>` : `<div class="stat-grid">${stat('Penjualan bersih', money(report.net), 'Pembayaran dikurangi refund', 'wallet')}${stat('Transaksi dibayar', report.transactions, dateText(`${report.from}T00:00:00+07:00`) + ' – ' + dateText(`${report.to}T00:00:00+07:00`), 'bag')}${stat('Total pajak', money(report.tax), 'Pajak dari transaksi dibayar', 'chart')}${stat('Refund tercatat', money(report.refunds), 'Pengembalian pada rentang ini', 'history')}</div><div class="grid-two"><section class="panel"><div class="panel-header"><div><h2>Metode pembayaran</h2><p>Pembayaran yang sudah dicatat kasir.</p></div></div><div class="method-list">${report.methods.map(method => `<div class="method-row"><span class="method-icon">${icon(method.method === 'cash' ? 'wallet' : 'qr')}</span><div><strong>${method.method === 'cash' ? 'Tunai' : 'QRIS'}</strong><p>${method.count} transaksi</p></div><b>${money(method.amount)}</b></div>`).join('')}</div><hr class="divider"/><div class="bill-row"><span>Total diskon diberikan</span><strong>${money(report.discount)}</strong></div><div class="bill-row" style="margin-top:15px"><span>Subtotal sebelum diskon & pajak</span><strong>${money(report.subtotal)}</strong></div></section><section class="panel"><div class="panel-header"><div><h2>Menu terlaris</h2><p>Jumlah terjual sebelum pengembalian.</p></div></div>${report.topProducts.length ? `<div class="rank-list">${report.topProducts.slice(0, 5).map((entry, index) => `<div class="rank-item"><span>${index + 1}</span><div><strong>${esc(entry.name)}</strong><small>${money(entry.revenue)}</small></div><b>${entry.quantity} item</b></div>`).join('')}</div>` : empty('Belum ada menu terjual.', 'Coba rentang tanggal lain.','cup')}</section></div><section class="panel" style="margin-top:23px"><div class="panel-header"><div><h2>Transaksi pada rentang ini</h2><p>${report.transactions} pembayaran · Waktu Asia/Jakarta</p></div></div>${ordersTable(report.orders, true)}</section>${report.refundedOrders?.length ? `<section class="panel" style="margin-top:23px"><div class="panel-header"><div><h2>Refund pada rentang ini</h2><p>${report.refundedOrders.length} pengembalian dana tercatat</p></div></div>${ordersTable(report.refundedOrders, true)}</section>` : ''}`}`;
  }
  function historyPage() {
    const report = currentReport(); const all = report?.orders || [];
    const matches = all.filter(order => `${order.code} ${order.customer.name} ${order.table} ${order.payment.method}`.toLowerCase().includes(S.reportSearch.toLowerCase()));
    const pages = Math.max(1, Math.ceil(matches.length / 20)); S.page = Math.min(S.page, pages);
    return `${heading('Riwayat transaksi', 'Cari pembayaran, cetak ulang struk, dan lihat rincian transaksi.', `<button class="button secondary" data-action="export-csv">Ekspor CSV${icon('download')}</button>`)}${reportFilters()}<section class="panel"><div class="panel-header"><div><h2>${matches.length} transaksi ditemukan</h2><p>Transaksi yang dibatalkan sebelum dibayar tersedia di halaman Pesanan.</p></div><label class="search">${icon('search')}<input id="history-search" type="search" data-search="history" value="${esc(S.reportSearch)}" placeholder="Kode, nama, atau metode…" aria-label="Cari riwayat transaksi" /></label></div>${ordersTable(matches.slice((S.page - 1) * 20, S.page * 20), true)}${pages > 1 ? `<div class="pagination"><button class="button secondary small" data-action="page-prev" ${S.page <= 1 ? 'disabled' : ''}>Sebelumnya</button><span>${S.page} / ${pages}</span><button class="button secondary small" data-action="page-next" ${S.page >= pages ? 'disabled' : ''}>Berikutnya</button></div>` : ''}</section>`;
  }

  function settingsPage() {
    const config = S.data.settings;
    const tabs = [['store', 'Toko & struk'], ['tables', 'Meja'], ['pricing', 'Biaya pilihan'], ['staff', 'Akun staf'], ['backup', 'Cadangan data'], ['audit', 'Aktivitas']];
    let content = '';
    if (S.settingsTab === 'tables') content = tablesPage();
    if (S.settingsTab === 'store') content = `<section class="panel settings-panel"><h2>Pengaturan toko</h2><p>Informasi untuk pelanggan, struk, dan penerimaan pesanan online.</p><form id="settings-form" class="form-stack"><div class="form-grid">${field('Nama toko', 'storeName', config.storeName, 'required maxlength="80"')}${field('Nomor telepon', 'phone', config.phone, 'maxlength="30"', 'tel')}<label class="field span-all"><span>Alamat toko</span><input name="address" value="${esc(config.address)}" maxlength="200" /></label>${field('Tarif pajak (%)', 'taxPercent', String(Math.round(config.taxRate * 10000) / 100), 'required min="0" max="100" step="0.01"', 'number')}${field('Alamat web pelanggan / QR meja', 'publicUrl', config.publicUrl || '', `placeholder="${esc(location.origin)}" maxlength="200"`)}<label class="field span-all"><span>Pesan di bagian bawah struk</span><textarea name="receiptFooter" maxlength="250">${esc(config.receiptFooter)}</textarea></label><label class="check-label span-all"><input type="checkbox" name="acceptingOrders" ${config.acceptingOrders ? 'checked' : ''} />Terima pesanan dari halaman pelanggan</label></div><p class="muted" style="font-size:11px;line-height:1.7">Gunakan alamat IP server yang bisa diakses ponsel untuk QR meja, misalnya http://192.168.1.10:3000.</p><div class="form-actions"><button class="button primary" type="submit">Simpan pengaturan${icon('check')}</button></div></form></section>`;
    if (S.settingsTab === 'pricing') content = `<section class="panel settings-panel"><h2>Biaya tambahan pilihan</h2><p>Biaya dihitung per item dan berlaku untuk pesanan baru. Harga pada transaksi yang sudah disimpan tetap mengikuti rincian awalnya.</p><form id="pricing-form"><div class="options-settings">${Object.entries(config.options).map(([key, values]) => `<div><h3>${{ size: 'Ukuran', milk: 'Jenis susu', sugar: 'Tingkat gula' }[key]}</h3>${values.map(option => field(option.value, `${key}:${option.value}`, option.price, 'required min="0" step="1"', 'number')).join('')}</div>`).join('')}</div><div class="form-actions"><button type="submit" class="button primary">Simpan biaya pilihan${icon('check')}</button></div></form></section>`;
    if (S.settingsTab === 'staff') content = `<section class="panel"><div class="panel-header"><div><h2>Akun workspace</h2><p>Admin mengelola data dan refund; kasir mengelola transaksi dan operasional.</p></div><button class="button primary small" data-action="edit-staff">Tambah staf${icon('plus')}</button></div><div class="table-scroll"><table class="data-table"><thead><tr><th>Nama</th><th>Nama pengguna</th><th>Peran</th><th>Status</th><th></th></tr></thead><tbody>${S.data.staff.map(user => `<tr><td><strong>${esc(user.name)}</strong></td><td>${esc(user.username)}</td><td>${user.role === 'admin' ? 'Admin / Owner' : 'Kasir'}</td><td><span class="badge ${user.active ? 'green' : 'red'}">${user.active ? 'Aktif' : 'Nonaktif'}</span></td><td><button class="text-button" data-action="edit-staff" data-id="${user.id}">Ubah akun</button></td></tr>`).join('')}</tbody></table></div></section>`;
    if (S.settingsTab === 'backup') content = `<section class="panel settings-panel"><h2>Cadangan data bisnis</h2><p>Ekspor menu, pesanan, pembayaran, shift, stok, mutasi kas, dan catatan aktivitas ke JSON. Akun dan sesi masuk dikelola terpisah dari cadangan bisnis.</p><div class="settings-backup-actions"><button class="button primary" data-action="backup">Unduh cadangan${icon('download')}</button><label class="button secondary" for="backup-file">Pilih file untuk dipulihkan</label><input id="backup-file" type="file" accept="application/json,.json" hidden /></div><p class="notice">Pemulihan mengganti data bisnis dengan isi cadangan. Tutup shift yang sedang berjalan terlebih dahulu. Akses pelacakan pelanggan lama akan diganti saat cadangan dipulihkan.</p></section>`;
    if (S.settingsTab === 'audit') content = `<section class="panel"><div class="panel-header"><div><h2>Aktivitas workspace</h2><p>100 aktivitas terakhir, termasuk perubahan harga dan pencatatan pembayaran.</p></div></div><div class="audit-list">${S.data.audit.map(entry => `<div class="audit-row"><span>${icon(entry.action.startsWith('payment') ? 'wallet' : entry.action.startsWith('stock') ? 'stock' : 'history')}</span><div><strong>${esc(auditName(entry.action))}</strong><p>${esc(entry.actor)}${entry.detail?.code ? ' · ' + esc(entry.detail.code) : ''}${entry.detail?.amount !== undefined ? ' · ' + money(entry.detail.amount) : ''}${entry.detail?.reason ? ' · ' + esc(entry.detail.reason) : ''}</p></div><small>${dateText(entry.at)} · ${timeText(entry.at)}</small></div>`).join('') || empty('Belum ada aktivitas.', 'Aktivitas operasional akan dicatat otomatis.','history')}</div></section>`;
    return `${heading('Pengaturan workspace', 'Kelola toko dan tim di balik setiap cangkir CALCR.')}<div class="tabs settings-tabs">${tabs.map(([key, label]) => `<button class="tab${S.settingsTab === key ? ' active' : ''}" data-settings-tab="${key}">${label}</button>`).join('')}</div>${content}`;
  }
  function auditName(action) { return ({ 'system.setup': 'Workspace disiapkan', 'order.created': 'Pesanan dibuat', 'order.cancelled': 'Pesanan dibatalkan', 'order.processing': 'Pesanan mulai diracik', 'order.ready': 'Pesanan siap disajikan', 'order.completed': 'Pesanan diantar', 'payment.received': 'Pembayaran diterima', 'payment.refunded': 'Refund dicatat', 'product.created': 'Menu ditambahkan', 'product.updated': 'Menu diperbarui', 'stock.adjusted': 'Stok disesuaikan', 'shift.opened': 'Shift dibuka', 'shift.closed': 'Shift ditutup', 'cash.movement': 'Mutasi kas dicatat', 'settings.updated': 'Pengaturan diperbarui', 'staff.updated': 'Akun staf diperbarui', 'table.updated': 'Meja diperbarui', 'backup.restored': 'Cadangan dipulihkan' })[action] || action; }

  function showDialog({ title, eyebrow = 'CALCR WORKSPACE', description = '', content, footer = '', kind = '', wide = false }) {
    const dialog = $('#pos-dialog'); dialog.classList.toggle('wide', wide);
    $('#modal-content').innerHTML = `${kind ? `<form id="modal-form" data-kind="${kind}">` : ''}<header class="modal-header"><div><p class="eyebrow">${eyebrow}</p><h2 id="modal-title">${title}</h2>${description ? `<p>${description}</p>` : ''}</div><button type="button" class="icon-button" data-action="close-dialog" aria-label="Tutup dialog">${icon('close')}</button></header><div class="modal-body">${content}<p id="modal-error" class="form-error" role="alert" hidden style="margin-top:15px"></p></div>${footer ? `<footer class="modal-footer">${footer}</footer>` : ''}${kind ? '</form>' : ''}`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function closeDialog() { $('#pos-dialog').close(); S.dialog = null; S.custom = null; }
  const cancelButton = '<button type="button" class="button secondary" data-action="close-dialog">Batal</button>';
  function formFooter(label = 'Simpan') { return `${cancelButton}<button type="submit" class="button primary">${label}${icon('check')}</button>`; }
  function editDraftInfo(kind) {
    S.dialog = { type: kind };
    if (kind === 'draft-customer') showDialog({ title: 'Siapa yang kita layani?', description: 'Tambahkan nama pelanggan untuk memudahkan penyajian pesanan.', kind, content: `<div class="form-stack">${field('Nama pelanggan (opsional)', 'name', S.draft.customer.name, 'id="draft-name" maxlength="80" placeholder="Pelanggan umum" autocomplete="name"')}${field('Nomor ponsel (opsional)', 'phone', S.draft.customer.phone, 'id="draft-phone" maxlength="20" placeholder="08…" autocomplete="tel"', 'tel')}</div>`, footer: formFooter('Simpan pelanggan') });
    if (kind === 'draft-discount') showDialog({ title: 'Sedikit lebih menyenangkan.', description: 'Diskon berlaku untuk seluruh pesanan, sebelum perhitungan pajak.', kind, content: `<div class="form-stack"><div class="payment-amount"><span>Subtotal pesanan</span><strong>${money(draftQuote().totals.subtotal)}</strong></div><label class="field"><span>Jenis diskon</span><select id="draft-discount-type" name="discountType"><option value="amount" ${S.draft.discountType === 'amount' ? 'selected' : ''}>Nominal Rupiah (Rp)</option><option value="percent" ${S.draft.discountType === 'percent' ? 'selected' : ''}>Persentase (%)</option></select></label>${field('Nilai diskon', 'discountValue', S.draft.discountValue, 'id="draft-discount-value" required min="0" step="1" inputmode="numeric"', 'number')}<p class="muted">Isi 0 untuk menghapus diskon dari tiket.</p></div>`, footer: formFooter('Terapkan diskon') });
    if (kind === 'draft-note') showDialog({ title: 'Pesan kecil untuk barista.', description: 'Catatan ini akan disertakan pada tiket dan antrean barista.', kind, content: `<label class="field"><span>Catatan pesanan</span><textarea id="draft-note" name="note" maxlength="500" placeholder="Contoh: sajikan bersamaan, satu minuman tanpa es…">${esc(S.draft.note)}</textarea><small>Maksimal 500 karakter.</small></label>`, footer: formFooter('Simpan catatan') });
  }
  function quickAdd(productId) {
    const p = product(productId); if (!p || !p.active) throw new Error('Menu tidak tersedia.');
    if (p.stockTracked && draftProductQty(p.id) + 1 > p.stock) throw new Error(`Stok ${p.name} tersisa ${p.stock}.`);
    const customizable = p.customizable !== false && !['food', 'snack'].includes(p.category);
    const item = { productId, ...(customizable ? S.data.settings.defaults : { size: 'Standard', milk: '-', sugar: '-' }), quantity: 1 };
    const existing = S.draft.items.find(value => core.sameVariant(value, item));
    if (existing && existing.quantity >= 99) throw new Error('Maksimal 99 item untuk kombinasi menu yang sama.');
    if (existing) existing.quantity += 1; else S.draft.items.push(item);
    saveDraft(); renderPage();
  }
  function customize(productId, index = null) {
    const p = product(productId); if (!p || !p.active) throw new Error('Menu tidak tersedia.');
    S.custom = { ...(index === null ? { productId, ...S.data.settings.defaults, quantity: 1 } : S.draft.items[index]), index };
    const customizable = p.customizable !== false && !['food', 'snack'].includes(p.category);
    if (!customizable) Object.assign(S.custom, { size: 'Standard', milk: '-', sugar: '-' });
    const groups = customizable ? Object.entries(S.data.settings.options).map(([key, choices]) => `<fieldset class="option-group"><legend>${{ size: 'Ukuran minuman', milk: 'Jenis susu', sugar: 'Tingkat gula' }[key]}</legend><div class="option-grid">${choices.map(choice => `<label class="option-choice"><input type="radio" name="${key}" value="${choice.value}" ${choice.value === S.custom[key] ? 'checked' : ''} aria-label="${choice.value}" required /><span>${choice.value}<small>${choice.price ? '+' + money(choice.price) : 'Termasuk'}</small></span></label>`).join('')}</div></fieldset>`).join('') : '<p class="notice" style="margin-bottom:24px">Menu ini disajikan dalam porsi standar.</p>';
    S.dialog = { type: 'customize' };
    showDialog({ title: esc(p.name), description: `Harga dasar ${money(p.price)}${p.stockTracked ? ` · Stok tersedia ${p.stock}` : ''}`, wide: true, kind: 'customize', content: `<div class="customize-layout"><img class="customize-photo" src="${esc(p.detailImage || p.image)}" alt="${esc(p.name)}" /><div>${groups}<div class="customize-qty"><span>Jumlah</span><div class="line-qty"><button type="button" data-action="custom-qty" data-step="-1" aria-label="Kurangi jumlah">−</button><span id="custom-quantity">${S.custom.quantity}</span><button type="button" data-action="custom-qty" data-step="1" aria-label="Tambah jumlah">+</button></div></div></div></div>`, footer: `<div class="customize-total"><div>Total pilihan<strong id="custom-total"></strong></div><button type="submit" class="button primary">${index === null ? 'Tambah ke pesanan' : 'Simpan pilihan'}${icon('plus')}</button></div>` });
    updateCustom();
  }
  function updateCustom() {
    if (!S.custom) return;
    const form = $('#modal-form');
    for (const key of ['size', 'milk', 'sugar']) if (form.elements[key]) S.custom[key] = new FormData(form).get(key);
    const item = core.priceItem(product(S.custom.productId), S.custom, S.data.settings.options);
    $('#custom-quantity').textContent = item.quantity; $('#custom-total').textContent = money(item.lineTotal);
  }
  async function createPOSOrder(pay = false) {
    if (pay && !S.data.activeShift) { openShiftDialog(() => createPOSOrder(true)); return; }
    const quote = draftQuote();
    const result = await api('/api/pos/orders', { requestKey: S.draft.requestKey, customer: S.draft.customer, items: S.draft.items, service: S.draft.service, table: S.draft.service === 'takeaway' ? 'Takeaway' : S.draft.table, note: S.draft.note, paymentMethod: 'cash', discount: { type: S.draft.discountType, value: Number(S.draft.discountValue) || 0 }, expectedTotal: quote.totals.total });
    S.draft = blankDraft(); S.posPanel = 'catalog'; saveDraft(); await loadState();
    toast(`Pesanan ${result.order.code} tersimpan.`);
    if (pay) await openPaymentDialog(result.order.id); else await showOrder(result.order.id);
  }
  async function showOrder(orderId) {
    const { order } = await api(`/api/pos/orders/${orderId}`);
    S.dialog = { type: 'order', order };
    const next = { queued: ['processing', 'Mulai racik'], processing: ['ready', 'Tandai siap'], ready: ['completed', 'Selesaikan'] }[order.status];
    let footer = `<button type="button" class="button secondary" data-action="receipt" data-id="${order.id}">${icon('print')}${order.payment ? 'Struk' : 'Cetak tiket'}</button>`;
    if (order.paymentStatus === 'unpaid' && order.status !== 'cancelled') footer += `<button type="button" class="button danger" data-action="cancel-order" data-id="${order.id}">Batalkan</button><button type="button" class="button primary" data-action="pay-order" data-id="${order.id}">Terima pembayaran${icon('wallet')}</button>`;
    if (order.paymentStatus === 'paid') {
      if (admin()) footer += `<button type="button" class="button danger" data-action="refund-order" data-id="${order.id}">Catat refund</button>`;
      if (next) footer += `<button type="button" class="button primary" data-action="progress" data-id="${order.id}" data-status="${next[0]}">${next[1]}${icon('arrow')}</button>`;
    }
    const content = `<div class="detail-badges">${badge(order.status)}${badge(order.paymentStatus, 'payment')}<span class="badge">${order.source === 'customer' ? 'Pesanan pelanggan online' : 'Pesanan kasir'}</span></div><div class="detail-meta"><div><span>Pelanggan</span><strong>${esc(order.customer.name)}</strong></div><div><span>Meja / jenis</span><strong>${esc(order.table)} · ${order.service === 'takeaway' ? 'Takeaway' : 'Dine-in'}</strong></div><div><span>Nomor ponsel</span><strong>${esc(order.customer.phone || '—')}</strong></div><div><span>Dibuat pada</span><strong>${dateText(order.createdAt)} · ${timeText(order.createdAt)}</strong></div></div>${modalItems(order)}${order.note ? `<p class="order-note" style="margin-top:17px">${esc(order.note)}</p>` : ''}${bill(order.totals)}${order.payment ? `<hr class="divider"/><div class="detail-meta"><div><span>Pembayaran</span><strong>${order.payment.method === 'cash' ? 'Tunai' : 'QRIS'} · ${esc(order.payment.cashier)}</strong></div><div><span>Waktu pembayaran</span><strong>${dateText(order.payment.at)} · ${timeText(order.payment.at)}</strong></div>${order.payment.method === 'cash' ? `<div><span>Uang diterima</span><strong>${money(order.payment.tendered)}</strong></div><div><span>Kembalian</span><strong>${money(order.payment.change)}</strong></div>` : `<div class="span-all"><span>Referensi QRIS</span><strong>${esc(order.payment.reference || 'Verifikasi kasir')}</strong></div>`}</div>` : ''}${order.cancelReason ? `<p class="notice">Alasan pembatalan: ${esc(order.cancelReason)}</p>` : ''}${order.refund ? `<p class="notice">Refund ${money(order.refund.amount)} dicatat ${dateText(order.refund.at)} oleh ${esc(order.refund.by)}. ${esc(order.refund.reason)}</p>` : ''}`;
    showDialog({ title: esc(order.code), description: 'Rincian pesanan dan aktivitas pembayaran.', content, footer });
  }
  async function openPaymentDialog(orderId) {
    if (!S.data.activeShift) { openShiftDialog(() => openPaymentDialog(orderId)); return; }
    const info = await api(`/api/pos/orders/${orderId}`); const order = info.order;
    if (order.paymentStatus !== 'unpaid' || order.status === 'cancelled') { await showOrder(orderId); return; }
    const method = order.requestedMethod === 'qris' && info.qris ? 'qris' : 'cash';
    let qrImage = '';
    if (info.qris) {
      const local = window.CALCR_QRIS.createPayment(window.CALCR_QRIS_CONFIG, order.totals.total);
      if (local.payload !== info.qris.payload) throw new Error('Konfigurasi QRIS server berubah. Muat ulang workspace.');
      qrImage = local.dataUrl;
    }
    const due = order.totals.total;
    const bills = [...new Set([Math.ceil(due / 10000) * 10000, Math.ceil(due / 50000) * 50000, 50000, 100000, 200000].filter(value => value > due))].sort((a, b) => a - b).slice(0, 4);
    S.dialog = { type: 'pay', order, method };
    showDialog({ title: 'Terima pembayaran', description: `${esc(order.code)} · ${esc(order.customer.name)}`, kind: 'payment', content: `<div class="payment-amount"><span>Total pembayaran pesanan</span><strong>${money(due)}</strong></div><div class="payment-methods"><label><input type="radio" name="method" value="cash" ${method === 'cash' ? 'checked' : ''} /><span>${icon('wallet')}Tunai</span></label><label><input type="radio" name="method" value="qris" ${method === 'qris' ? 'checked' : ''} ${!info.qris ? 'disabled' : ''} /><span>${icon('qr')}QRIS</span></label></div><div id="cash-fields">${field('Uang diterima (Rp)', 'tendered', '', 'id="cash-tendered" min="0" step="1" inputmode="numeric"', 'number')}<div class="cash-shortcuts"><button type="button" data-cash="exact">Uang pas</button>${bills.map(value => `<button type="button" data-cash="${value}">${money(value)}</button>`).join('')}</div><div class="change-row"><span>Kembalian</span><strong id="cash-change">Rp 0</strong></div></div><div id="qris-fields" hidden>${info.qris ? `<img class="qris-image" src="${qrImage}" alt="QRIS ${money(due)}" /><p class="qris-merchant">Merchant penerima<strong>${esc(info.qris.merchant.name)}</strong>${esc(info.qris.merchant.city)}</p>` : ''}<label class="check-label qris-confirm"><input type="checkbox" name="confirmed" id="qris-confirmed" />Saya sudah memeriksa bahwa dana ${money(due)} masuk ke merchant QRIS.</label><div class="qris-reference">${field('Referensi transaksi QRIS (opsional)', 'reference', '', 'maxlength="100" placeholder="Nomor referensi dari aplikasi merchant"')}</div><p class="muted" style="margin-top:12px;font-size:11px;line-height:1.7">Pencatatan ini berdasarkan verifikasi kasir. Sistem tidak menarik dana atau mengecek saldo merchant secara otomatis.</p></div>`, footer: `${cancelButton}<button type="submit" class="button primary">Catat pembayaran lunas${icon('check')}</button>` });
    togglePayment();
  }
  function togglePayment() {
    if (S.dialog?.type !== 'pay') return;
    const method = new FormData($('#modal-form')).get('method'); S.dialog.method = method;
    $('#cash-fields').hidden = method !== 'cash'; $('#qris-fields').hidden = method !== 'qris';
    $('#cash-tendered').required = method === 'cash'; $('#cash-tendered').disabled = method !== 'cash';
    $('#qris-confirmed').required = method === 'qris'; $('#qris-confirmed').disabled = method !== 'qris';
    if (method === 'cash') updateChange();
  }
  function updateChange() { if ($('#cash-change')) { const amount = Number($('#cash-tendered').value) || 0; const due = S.dialog.order.totals.total; $('#cash-change').textContent = amount < due ? `Kurang ${money(due - amount)}` : money(amount - due); $('#cash-change').style.color = amount < due ? 'var(--red)' : ''; } }
  function openShiftDialog(after) {
    S.afterShift = typeof after === 'function' ? after : null; S.dialog = { type: 'open-shift' };
    showDialog({ title: 'Mulai shift yang baik.', description: 'Hitung dan catat uang modal yang ada di laci kas.', kind: 'open-shift', content: `<div class="form-stack">${field('Modal kas awal (Rp)', 'openingCash', 0, 'required min="0" step="1"', 'number')}${field('Catatan pembukaan (opsional)', 'note', '', 'maxlength="250"')}</div>`, footer: formFooter('Buka shift') });
  }
  function closeShiftDialog() {
    const shift = S.data.activeShift; if (!shift) throw new Error('Tidak ada shift yang terbuka.'); S.dialog = { type: 'close-shift' };
    showDialog({ title: 'Tutup & rekonsiliasi shift', description: `Shift ${esc(shift.openedBy)} · ${dateText(shift.openedAt)}`, kind: 'close-shift', content: `<div class="payment-amount"><span>Kas seharusnya di laci</span><strong>${money(shift.expectedCash)}</strong></div><div class="form-stack">${field('Kas aktual yang dihitung (Rp)', 'closingCash', '', 'required min="0" step="1"', 'number')}<label class="field"><span>Catatan penutupan / penjelasan selisih</span><textarea name="note" maxlength="250" placeholder="Catatan hasil penghitungan kas…"></textarea></label><p class="notice">Penjualan QRIS tidak termasuk uang tunai di laci kas. Pesanan yang belum dibayar tetap dapat dilanjutkan pada shift berikutnya.</p></div>`, footer: formFooter('Tutup shift') });
  }
  function cashDialog(direction) { S.dialog = { type: 'cash', direction }; showDialog({ title: direction === 'in' ? 'Catat kas masuk' : 'Catat kas keluar', description: 'Untuk mutasi laci di luar pembayaran pesanan.', kind: 'cash', content: `<div class="form-stack">${field('Nominal (Rp)', 'amount', '', 'required min="1" step="1"', 'number')}${field('Keterangan', 'reason', '', 'required maxlength="250" placeholder="Contoh: tambahan modal / beli perlengkapan"')}</div>`, footer: formFooter('Catat mutasi') }); }
  async function cancelOrderDialog(orderId) { const { order } = await api(`/api/pos/orders/${orderId}`); S.dialog = { type: 'cancel', order }; showDialog({ title: 'Batalkan pesanan', description: `${esc(order.code)} · ${esc(order.customer.name)}`, kind: 'cancel', content: `<p class="notice" style="margin-bottom:20px">Pembatalan hanya untuk pesanan yang belum dibayar. Stok yang direservasi akan dikembalikan otomatis.</p>${field('Alasan pembatalan', 'reason', '', 'required maxlength="250" placeholder="Tuliskan alasan pembatalan"')}`, footer: formFooter('Batalkan pesanan') }); }
  async function refundDialog(orderId) { const { order } = await api(`/api/pos/orders/${orderId}`); S.dialog = { type: 'refund', order }; showDialog({ title: 'Catat pengembalian dana', description: `${esc(order.code)} · ${money(order.totals.total)}`, kind: 'refund', content: `<div class="form-stack"><p class="notice">Catat setelah dana benar-benar dikembalikan kepada pelanggan. Web ini tidak melakukan transfer refund ke bank/e-wallet.</p><label class="field"><span>Dana dikembalikan melalui</span><select name="method"><option value="${order.payment.method}">${order.payment.method === 'cash' ? 'Tunai dari laci kas' : 'QRIS / transfer merchant'}</option><option value="${order.payment.method === 'cash' ? 'qris' : 'cash'}">${order.payment.method === 'cash' ? 'QRIS / transfer merchant' : 'Tunai dari laci kas'}</option></select></label>${field('Alasan refund', 'reason', '', 'required maxlength="250"')}<label class="check-label"><input type="checkbox" name="restock" />Kembalikan stok menu (jika barang belum digunakan).</label><label class="check-label"><input type="checkbox" name="confirmed" required />Dana ${money(order.totals.total)} sudah dikembalikan kepada pelanggan.</label></div>`, footer: formFooter('Catat refund') }); }
  function editProduct(productId) {
    const p = productId ? product(productId) : { name: '', description: '', category: 'coffee', price: '', cost: 0, image: 'img/element-aren-thumb.webp', detailImage: 'img/element-aren-detail.webp', lowStock: 5, active: true, stockTracked: false };
    S.dialog = { type: 'product', productId };
    const imagePaths = [...new Set([...S.data.products.flatMap(value => [value.image, value.detailImage]), ...Object.values(window.CALCR_MENU.assets).filter(value => value.startsWith('Element/'))])];
    showDialog({ title: productId ? 'Ubah menu' : 'Tambahkan menu baru', description: 'Harga dan stok baru diterapkan pada pesanan berikutnya.', kind: 'product', wide: true, content: `<div class="form-grid">${field('Nama menu', 'name', p.name, 'required maxlength="80"')}<label class="field"><span>Kategori</span><select name="category">${Object.entries(categoryNames).filter(([key]) => key !== 'all').map(([key, name]) => `<option value="${key}" ${p.category === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label>${field('Harga dasar (Rp)', 'price', p.price, 'required min="1" step="1"', 'number')}${field('HPP per item (opsional)', 'cost', p.cost, 'min="0" step="1"', 'number')}<label class="field span-all"><span>Deskripsi menu</span><textarea name="description" maxlength="300">${esc(p.description)}</textarea></label>${field('Gambar kartu menu', 'image', p.image, 'required list="image-paths" maxlength="300"')}${field('Gambar detail', 'detailImage', p.detailImage, 'required list="image-paths" maxlength="300"')}<datalist id="image-paths">${imagePaths.map(path => `<option value="${esc(path)}"></option>`).join('')}</datalist>${field('Batas peringatan stok', 'lowStock', p.lowStock, 'required min="0" step="1"', 'number')}<div class="form-stack"><label class="check-label"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} />Menu aktif dan tampil ke pelanggan</label><label class="check-label"><input type="checkbox" name="stockTracked" ${p.stockTracked ? 'checked' : ''} />Pantau stok menu ini</label></div><p class="notice span-all">Gunakan lokasi gambar dari folder img atau Element. Makanan/cemilan memakai porsi standar. Setelah menyimpan, gunakan tombol Stok untuk mengisi atau menyesuaikan persediaan.</p></div>`, footer: formFooter('Simpan menu') });
  }
  function stockDialog(productId) { const p = product(productId); S.dialog = { type: 'stock', productId }; showDialog({ title: 'Sesuaikan stok menu', description: `${esc(p.name)} · stok tercatat ${p.stock}`, kind: 'stock', content: `<div class="form-stack"><label class="field"><span>Jenis pergerakan</span><select name="type"><option value="in">Tambah persediaan</option><option value="out">Kurangi persediaan / rusak</option><option value="set">Setel stok hasil penghitungan</option></select></label>${field('Jumlah item', 'amount', '', 'required min="0" step="1"', 'number')}${field('Keterangan', 'reason', '', 'required maxlength="250" placeholder="Contoh: persediaan awal / stok opname"')}<p class="notice">Stok pesanan direservasi saat dibuat dan dikembalikan jika pesanan belum dibayar dibatalkan.</p></div>`, footer: formFooter('Simpan stok') }); }
  function editTable(tableId) { const table = S.data.settings.tables.find(value => value.id === tableId) || { id: '', name: '', capacity: 2, active: true }; S.dialog = { type: 'table', isNew: !tableId }; showDialog({ title: tableId ? 'Ubah meja' : 'Tambah meja', kind: 'table', content: `<div class="form-stack">${field('Kode meja / URL', 'id', table.id, `required maxlength="10" pattern="[a-zA-Z0-9_-]+" ${tableId ? 'readonly' : ''} placeholder="Indoor-A1"`)}${field('Nama tampilan', 'name', table.name, 'required maxlength="80" placeholder="Indoor · A1"')}${field('Jumlah kursi', 'capacity', table.capacity, 'required min="1" max="100" step="1"', 'number')}<label class="check-label"><input type="checkbox" name="active" ${table.active ? 'checked' : ''} />Meja aktif</label></div>`, footer: formFooter('Simpan meja') }); }
  function tableOrderUrl(tableId) {
    const base = (S.data.settings.publicUrl || location.origin).replace(/\/+$/, '');
    return `${base}/?meja=${encodeURIComponent(tableId)}`;
  }
  function tableQrImage(url) {
    const encoder = window.CalcrQrEncoder(0, 'M'); encoder.addData(url, 'Byte'); encoder.make(); return encoder.createDataURL(6, 24);
  }
  function tableQr(tableId) {
    const table = S.data.settings.tables.find(value => value.id === tableId); const url = tableOrderUrl(tableId); const image = tableQrImage(url);
    S.dialog = { type: 'table-qr', table, url, image };
    showDialog({ title: esc(table.name), description: 'Pindai untuk memulai pesanan dari meja ini.', content: `<img class="table-qr-image" src="${image}" alt="QR pemesanan meja ${esc(table.name)}" /><a class="table-url" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a><p class="notice" style="margin-top:18px">Pastikan alamat server ini dapat diakses ponsel pelanggan. Atur alamat web pelanggan pada Pengaturan → Toko & struk.</p>`, footer: `<button class="button primary" data-action="print-table" type="button">Cetak QR meja${icon('print')}</button>` });
  }
  function editStaff(userId) { const user = S.data.staff.find(value => value.id === userId) || { name: '', username: '', role: 'cashier', active: true }; S.dialog = { type: 'staff', userId }; showDialog({ title: userId ? 'Ubah akun staf' : 'Tambah akun staf', kind: 'staff', content: `<div class="form-stack">${field('Nama staf', 'name', user.name, 'required maxlength="80"')}${field('Nama pengguna', 'username', user.username, 'required minlength="3" maxlength="40" pattern="[a-zA-Z0-9._-]+"')}<label class="field"><span>Peran</span><select name="role"><option value="cashier" ${user.role === 'cashier' ? 'selected' : ''}>Kasir</option><option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin / Owner</option></select></label>${field(userId ? 'Sandi baru (kosongkan jika tetap)' : 'Sandi', 'password', '', `minlength="8" maxlength="200" autocomplete="new-password" ${userId ? '' : 'required'}`, 'password')}<label class="check-label"><input type="checkbox" name="active" ${user.active ? 'checked' : ''} />Akun aktif</label></div>`, footer: formFooter('Simpan akun') }); }

  function receiptHTML(order) {
    const config = order.store || S.data.settings;
    return `<article class="receipt-preview"><img src="img/calcr-wordmark.png" alt="CALCR Coffee" /><div class="receipt-center"><h3>${esc(config.storeName)}</h3><p>${esc(config.address)}</p>${config.phone ? `<p>${esc(config.phone)}</p>` : ''}<p>${order.payment ? 'STRUK PEMBAYARAN' : 'TIKET PESANAN · BELUM DIBAYAR'}</p></div><div class="receipt-meta"><div class="receipt-row"><span>No.</span><strong>${esc(order.code)}</strong></div><div class="receipt-row"><span>Tanggal</span><span>${dateText(order.payment?.at || order.createdAt)} ${timeText(order.payment?.at || order.createdAt)}</span></div><div class="receipt-row"><span>Kasir</span><span>${esc(order.payment?.cashier || order.createdBy)}</span></div><div class="receipt-row"><span>Pelanggan</span><span>${esc(order.customer.name)}</span></div><div class="receipt-row"><span>Meja</span><span>${esc(order.table)}</span></div></div><div class="receipt-items">${order.items.map(item => `<div class="receipt-item"><strong>${esc(item.name)}</strong><small>${esc(optionsLabel(item))}</small><div class="receipt-row"><span>${item.quantity} × ${money(item.unitPrice)}</span><strong>${money(item.lineTotal)}</strong></div></div>`).join('')}</div><div class="receipt-row"><span>Subtotal</span><span>${money(order.totals.subtotal)}</span></div>${order.totals.discount ? `<div class="receipt-row"><span>Diskon</span><span>−${money(order.totals.discount)}</span></div>` : ''}<div class="receipt-row"><span>Pajak ${number(order.totals.taxRate * 100)}%</span><span>${money(order.totals.tax)}</span></div><div class="receipt-total"><div class="receipt-row"><span>TOTAL</span><strong>${money(order.totals.total)}</strong></div></div>${order.payment ? `<div class="receipt-row"><span>${order.payment.method === 'cash' ? 'Tunai' : 'QRIS'}</span><span>${money(order.payment.tendered)}</span></div>${order.payment.method === 'cash' ? `<div class="receipt-row"><span>Kembalian</span><span>${money(order.payment.change)}</span></div>` : `<div class="receipt-row"><span>Referensi</span><span>${esc(order.payment.reference || 'Verifikasi kasir')}</span></div>`}` : ''}${order.refund ? `<p class="receipt-refund">DIREFUND / PENGEMBALIAN DANA<br />${dateText(order.refund.at)} · ${money(order.refund.amount)}</p>` : ''}${order.note ? `<p style="margin-top:14px">Catatan: ${esc(order.note)}</p>` : ''}<div class="receipt-footer">${esc(config.receiptFooter || 'Terima kasih. Good days, brewed.')}<p style="margin-top:8px">CALCR COFFEE</p></div></article>`;
  }
  async function showReceipt(orderId) { const { order } = await api(`/api/pos/orders/${orderId}`); S.dialog = { type: 'receipt', order }; showDialog({ title: order.payment ? 'Struk transaksi' : 'Tiket pesanan', description: esc(order.code), content: receiptHTML(order), footer: `<button type="button" class="button secondary" data-action="close-dialog">Tutup</button><button type="button" class="button primary" data-action="print-receipt">Cetak struk${icon('print')}</button>` }); }
  function print(html) { $('#print-area').innerHTML = html; window.print(); }
  async function loadReport() { S.report = await api(`/api/pos/reports?from=${S.from}&to=${S.to}`); renderPage(); }
  async function downloadFile(path, filename) { const response = await fetch(path, { credentials: 'same-origin' }); if (!response.ok) { const value = await response.json(); throw new Error(value.error); } const url = URL.createObjectURL(await response.blob()); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }

  async function execute(task, button) {
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try { await task(); }
    catch (error) {
      const output = $('#pos-dialog').open ? $('#modal-error') : null;
      if (output && error.status !== 401) { output.textContent = error.message; output.hidden = false; output.scrollIntoView({ block: 'nearest' }); }
      else handleFailure(error);
    } finally { if (button?.isConnected) button.disabled = false; }
  }
  document.addEventListener('click', event => {
    const category = event.target.closest('[data-category]');
    if (category) { S.category = category.dataset.category; renderPage(); return; }
    const filter = event.target.closest('[data-order-filter]');
    if (filter) { S.orderFilter = filter.dataset.orderFilter; renderPage(); return; }
    const tab = event.target.closest('[data-settings-tab]');
    if (tab) { S.settingsTab = tab.dataset.settingsTab; S.settingsDirty = false; renderPage(); return; }
    const cash = event.target.closest('[data-cash]');
    if (cash && S.dialog?.type === 'pay') { $('#cash-tendered').value = cash.dataset.cash === 'exact' ? S.dialog.order.totals.total : cash.dataset.cash; updateChange(); return; }
    const button = event.target.closest('[data-action]'); if (!button) return;
    const { action, id: entityId } = button.dataset;
    execute(async () => {
      if (action === 'retry-server') await bootstrap();
      if (action === 'toggle-sidebar') $('#workspace').classList.toggle('sidebar-open');
      if (action === 'close-sidebar') $('#workspace').classList.remove('sidebar-open');
      if (action === 'show-orders') go('orders');
      if (action === 'shift-shortcut') { if (S.data.activeShift) go('shifts'); else openShiftDialog(); }
      if (action === 'manage-tables') { S.settingsTab = 'tables'; go('settings'); }
      if (action === 'close-dialog') closeDialog();
      if (action === 'logout') { await api('/api/auth/logout', {}); resetSessionState(); await bootstrap(); }
      if (action === 'new-pos') go('pos');
      if (action === 'clear-draft') { S.draft = blankDraft(); saveDraft(); renderPage(); toast('Tiket pesanan baru siap diisi.'); }
      if (['draft-customer', 'draft-discount', 'draft-note'].includes(action)) editDraftInfo(action);
      if (action === 'pos-panel') { S.posPanel = button.dataset.panel; renderPage(); window.scrollTo({ top: 0, behavior: 'instant' }); (S.posPanel === 'ticket' ? $('#ticket-heading') : $('#catalog-heading'))?.focus(); }
      if (action === 'reset-menu-search') { S.search = ''; S.category = 'all'; renderPage(); }
      if (action === 'set-service') { S.draft.service = button.dataset.service; saveDraft(); renderPage(); }
      if (action === 'quick-add') quickAdd(entityId);
      if (action === 'customize') customize(entityId);
      if (action === 'edit-draft') { const index = Number(button.dataset.index); customize(S.draft.items[index].productId, index); }
      if (action === 'remove-draft') { S.draft.items.splice(Number(button.dataset.index), 1); saveDraft(); renderPage(); }
      if (action === 'draft-qty') { const index = Number(button.dataset.index); const item = S.draft.items[index]; const p = product(item.productId); const step = Number(button.dataset.step); if (step > 0 && p?.stockTracked && draftProductQty(p.id) >= p.stock) throw new Error(`Stok ${p.name} tersisa ${p.stock}.`); item.quantity = Math.min(99, item.quantity + step); if (!item.quantity) S.draft.items.splice(index, 1); saveDraft(); renderPage(); }
      if (action === 'custom-qty' && S.custom) { const p = product(S.custom.productId); const maxQty = p?.stockTracked ? Math.max(1, Math.min(99, p.stock - draftProductQty(p.id, S.custom.index))) : 99; S.custom.quantity = Math.max(1, Math.min(maxQty, S.custom.quantity + Number(button.dataset.step))); updateCustom(); }
      if (action === 'create-pay') await createPOSOrder(true);
      if (action === 'save-order') await createPOSOrder(false);
      if (action === 'order') await showOrder(entityId);
      if (action === 'pay-order') await openPaymentDialog(entityId);
      if (action === 'progress') { await api(`/api/pos/orders/${entityId}/status`, { status: button.dataset.status }); if ($('#pos-dialog').open) closeDialog(); await loadState(); toast('Status pesanan diperbarui.'); }
      if (action === 'cancel-order') await cancelOrderDialog(entityId);
      if (action === 'refund-order') await refundDialog(entityId);
      if (action === 'receipt') await showReceipt(entityId);
      if (action === 'print-receipt' && S.dialog?.order) print(receiptHTML(S.dialog.order));
      if (action === 'open-shift') openShiftDialog();
      if (action === 'close-shift') closeShiftDialog();
      if (action === 'cash-in') cashDialog('in');
      if (action === 'cash-out') cashDialog('out');
      if (action === 'table-order') { S.draft.table = entityId; S.draft.service = 'dinein'; saveDraft(); go('pos'); }
      if (action === 'table-qr') tableQr(entityId);
      if (action === 'print-table' && S.dialog?.type === 'table-qr') print(`<article class="receipt-preview receipt-center"><img src="img/calcr-wordmark.png" alt="CALCR Coffee" /><h3>${esc(S.dialog.table.name)}</h3><p>Scan, pesan, dan nikmati kopimu.</p><img class="table-qr-image" style="width:260px" src="${S.dialog.image}" alt="QR meja" /><p style="overflow-wrap:anywhere">${esc(S.dialog.url)}</p><p>Good days, brewed.</p></article>`);
      if (action === 'edit-table') editTable(entityId);
      if (action === 'edit-product') editProduct(entityId);
      if (action === 'stock') stockDialog(entityId);
      if (action === 'edit-staff') editStaff(entityId);
      if (action === 'page-prev') { S.page = Math.max(1, S.page - 1); renderPage(); }
      if (action === 'page-next') { S.page += 1; renderPage(); }
      if (action === 'export-csv') await downloadFile(`/api/pos/reports.csv?from=${S.from}&to=${S.to}`, `calcr-penjualan-${S.from}-${S.to}.csv`);
      if (action === 'backup') await downloadFile('/api/pos/backup', `calcr-cadangan-${S.data.todayDate}.json`);
      if (action === 'print-report') {
        const report = currentReport(); if (!report) throw new Error('Tampilkan laporan terlebih dahulu.');
        print(`<article class="report-print"><h1>${esc(S.data.settings.storeName)}</h1><h2>Laporan penjualan</h2><p>${S.from} – ${S.to} · Asia/Jakarta</p><hr/><p>Transaksi: ${report.transactions}</p><p>Subtotal: ${money(report.subtotal)}</p><p>Diskon: ${money(report.discount)}</p><p>Pajak: ${money(report.tax)}</p><p>Pembayaran: ${money(report.gross)}</p><p>Refund: ${money(report.refunds)}</p><p><strong>Bersih: ${money(report.net)}</strong></p><hr/>${report.methods.map(value => `<p>${value.method.toUpperCase()}: ${money(value.amount)} (${value.count} transaksi)</p>`).join('')}<hr/><table><thead><tr><th>Menu</th><th>Qty</th><th>Nilai</th></tr></thead><tbody>${report.topProducts.map(value => `<tr><td>${esc(value.name)}</td><td>${value.quantity}</td><td>${money(value.revenue)}</td></tr>`).join('')}</tbody></table><p>Dicetak oleh ${esc(S.user.name)} · ${dateText(new Date())}</p></article>`);
      }
    }, button);
  });
  document.addEventListener('input', event => {
    const target = event.target;
    if (target.dataset.search) { if (target.dataset.search === 'history') { S.reportSearch = target.value; S.page = 1; } else S.search = target.value; renderPage(); }
    if (target.dataset.draft) {
      const key = target.dataset.draft;
      if (key.startsWith('customer.')) S.draft.customer[key.split('.')[1]] = target.value;
      else S.draft[key] = key === 'discountValue' ? Number(target.value) : target.value;
      saveDraft();
    }
    if (target.id === 'cash-tendered') updateChange();
    if (target.closest('#settings-form, #pricing-form')) S.settingsDirty = true;
  });
  document.addEventListener('change', event => {
    const target = event.target;
    if (target.closest('#modal-form')?.dataset.kind === 'customize' && ['size', 'milk', 'sugar'].includes(target.name)) updateCustom();
    if (target.name === 'method' && S.dialog?.type === 'pay') togglePayment();
    if (target.dataset.draft) { const key = target.dataset.draft; if (!key.startsWith('customer.')) S.draft[key] = key === 'discountValue' ? Number(target.value) : target.value; saveDraft(); if (key === 'service') renderPage(); }
    if (target.id === 'backup-file' && target.files[0]) { const file = target.files[0]; target.value = ''; execute(async () => {
      if (file.size > 25 * 1024 * 1024) throw new Error('Cadangan maksimal 25 MB.');
      const backup = JSON.parse(await file.text()); if (backup.format !== 'calcr-backup' || backup.version !== 1) throw new Error('Format file cadangan tidak sesuai.');
      S.backup = backup; S.dialog = { type: 'restore' };
      showDialog({ title: 'Pulihkan cadangan bisnis', description: `Cadangan ${dateText(backup.exportedAt)} · ${backup.orders?.length || 0} pesanan`, kind: 'restore', content: `<div class="form-stack"><p class="notice">Isi file akan mengganti menu, transaksi, stok, shift, dan mutasi kas saat ini. Akun staf yang sedang digunakan tetap dipertahankan.</p><label class="check-label"><input type="checkbox" name="confirmed" required />Saya ingin mengganti data bisnis dengan cadangan ini.</label></div>`, footer: formFooter('Pulihkan cadangan') });
    }); }
  });
  document.addEventListener('submit', event => {
    const form = event.target; if (!['auth-form', 'modal-form', 'settings-form', 'pricing-form', 'report-filter-form'].includes(form.id)) return;
    event.preventDefault(); const data = new FormData(form); const input = Object.fromEntries(data); const button = form.querySelector('button[type="submit"]');
    execute(async () => {
      if (form.id === 'auth-form') {
        $('#auth-error').hidden = true;
        try { const result = await api(`/api/auth/${S.setup ? 'setup' : 'login'}`, input); S.user = result.user; form.elements.password.value = ''; await enterWorkspace(); }
        catch (error) { $('#auth-error').textContent = error.message; $('#auth-error').hidden = false; }
        return;
      }
      if (form.id === 'report-filter-form') { S.from = input.from; S.to = input.to; S.page = 1; await loadReport(); return; }
      if (form.id === 'settings-form') { await api('/api/pos/settings', { ...input, taxPercent: Number(input.taxPercent), acceptingOrders: data.has('acceptingOrders') }); S.settingsDirty = false; await loadState(); toast('Pengaturan toko tersimpan.'); return; }
      if (form.id === 'pricing-form') {
        const options = {}; for (const [key, values] of Object.entries(S.data.settings.options)) options[key] = values.map(value => ({ value: value.value, price: Number(data.get(`${key}:${value.value}`)) }));
        await api('/api/pos/settings', { ...S.data.settings, taxPercent: Math.round(S.data.settings.taxRate * 10000) / 100, options }); S.settingsDirty = false; await loadState(); toast('Biaya tambahan pilihan diperbarui.'); return;
      }
      const kind = form.dataset.kind; $('#modal-error').hidden = true;
      if (kind === 'draft-customer') {
        const phone = input.phone.trim(); const normalized = phone.replace(/[ ()-]/g, '');
        if (phone && (!/^[+0-9 ()-]{9,20}$/.test(phone) || !/^\+?\d{9,15}$/.test(normalized) || normalized.length > 15)) throw new Error('Nomor ponsel harus valid, maksimal 15 karakter setelah pemisah dihapus.');
        S.draft.customer = { ...S.draft.customer, name: input.name.trim(), phone: normalized };
        saveDraft(); closeDialog(); renderPage(); return;
      }
      if (kind === 'draft-discount') {
        const quote = draftQuote();
        core.calculate(quote.items, S.data.settings.taxRate, { type: input.discountType, value: Number(input.discountValue) });
        S.draft.discountType = input.discountType; S.draft.discountValue = Number(input.discountValue);
        saveDraft(); closeDialog(); renderPage(); return;
      }
      if (kind === 'draft-note') { S.draft.note = input.note.trim(); saveDraft(); closeDialog(); renderPage(); return; }
      if (kind === 'customize') {
        updateCustom(); const item = { productId: S.custom.productId, size: S.custom.size, milk: S.custom.milk, sugar: S.custom.sugar, quantity: S.custom.quantity }; const index = S.custom.index;
        const p = product(item.productId);
        if (p?.stockTracked && draftProductQty(p.id, index) + item.quantity > p.stock) throw new Error(`Stok ${p.name} tersisa ${p.stock}. Sesuaikan jumlah pesanan.`);
        const existing = S.draft.items.find((value, entryIndex) => entryIndex !== index && core.sameVariant(value, item));
        if (existing && existing.quantity + item.quantity > 99) throw new Error('Maksimal 99 item untuk kombinasi menu yang sama.');
        if (existing) { existing.quantity += item.quantity; if (index !== null) S.draft.items.splice(index, 1); }
        else if (index !== null) S.draft.items[index] = item; else S.draft.items.push(item);
        saveDraft(); closeDialog(); renderPage(); return;
      }
      if (kind === 'payment') { const order = S.dialog.order; const result = await api(`/api/pos/orders/${order.id}/pay`, { method: input.method, tendered: Number(input.tendered), reference: input.reference, confirmed: data.has('confirmed'), expectedTotal: order.totals.total }); closeDialog(); await loadState(); const emailNotice = result.email?.status === 'sent' ? ' Struk email terkirim.' : result.email?.status === 'failed' ? ' Struk email gagal dikirim.' : result.email?.status === 'not_configured' ? ' Pengiriman email belum dikonfigurasi.' : ''; toast(`Pembayaran dicatat. Pesanan masuk antrean barista.${emailNotice}`); await showReceipt(order.id); return; }
      if (kind === 'open-shift') { const after = S.afterShift; S.afterShift = null; await api('/api/pos/shifts/open', { openingCash: Number(input.openingCash), note: input.note }); closeDialog(); await loadState(); toast('Shift dibuka. Selamat bekerja!'); if (after) await after(); return; }
      if (kind === 'close-shift') { await api('/api/pos/shifts/close', { closingCash: Number(input.closingCash), note: input.note }); closeDialog(); await loadState(); toast('Shift ditutup dan hasil penghitungan tersimpan.'); return; }
      if (kind === 'cash') await api('/api/pos/cash', { direction: S.dialog.direction, amount: Number(input.amount), reason: input.reason });
      if (kind === 'cancel') await api(`/api/pos/orders/${S.dialog.order.id}/cancel`, { reason: input.reason });
      if (kind === 'refund') await api(`/api/pos/orders/${S.dialog.order.id}/refund`, { method: input.method, reason: input.reason, restock: data.has('restock'), confirmed: data.has('confirmed') });
      if (kind === 'product') await api('/api/pos/products', { ...input, id: S.dialog.productId, price: Number(input.price), cost: Number(input.cost), lowStock: Number(input.lowStock), active: data.has('active'), stockTracked: data.has('stockTracked') });
      if (kind === 'stock') await api(`/api/pos/products/${S.dialog.productId}/stock`, { type: input.type, amount: Number(input.amount), reason: input.reason });
      if (kind === 'table') { if (S.dialog.isNew && S.data.settings.tables.some(table => table.id === input.id.trim())) throw new Error('Kode meja sudah digunakan.'); await api('/api/pos/tables', { ...input, capacity: Number(input.capacity), active: data.has('active') }); }
      if (kind === 'staff') await api('/api/pos/staff', { ...input, id: S.dialog.userId, active: data.has('active') });
      if (kind === 'restore') { await api('/api/pos/backup/restore', S.backup); S.backup = null; S.report = null; }
      closeDialog(); await loadState(); toast('Data berhasil disimpan.');
    }, button);
  });
  $('#pos-dialog').addEventListener('close', () => { if (!$('#pos-dialog').open) { S.dialog = null; S.custom = null; } });
  window.addEventListener('hashchange', () => { S.search = ''; S.view = location.hash.slice(1) || 'pos'; S.settingsDirty = false; if (!S.data) return; normalizeView(); renderChrome(); renderPage(); $('#workspace').classList.remove('sidebar-open'); window.scrollTo(0, 0); if (['reports', 'history'].includes(S.view)) loadReport().catch(handleFailure); });
  document.addEventListener('keydown', event => { if (!S.user || $('#pos-dialog').open) return; if (event.key === 'F2') { event.preventDefault(); go('pos'); } if (event.key === 'F3') { event.preventDefault(); go('kitchen'); } if (event.key === 'F4') { event.preventDefault(); go('orders'); } if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) && S.view === 'pos') { event.preventDefault(); $('#pos-menu-search')?.focus(); } });
  bootstrap();
})();
