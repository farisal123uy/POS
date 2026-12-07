(async () => {
  'use strict';

  const customerService = window.CALCR_CUSTOMER;
  await customerService?.bootstrap();

  const app = document.querySelector('#app');
  const nav = document.querySelector('#bottom-nav');
  const desktopNav = document.querySelector('#desktop-nav');
  const siteHeader = document.querySelector('.site-header');
  const storageKey = 'calcr-order-v1';
  const money = value => `Rp ${new Intl.NumberFormat('id-ID').format(value)}`;
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const icon = (name, className = '') => `<svg class="icon ${className}" aria-hidden="true"><use href="#icon-${name}" /></svg>`;
  const { products, options, defaults, taxRate, maxQuantity, assets } = window.CALCR_MENU;
  const productById = id => products.find(product => product.id === id);
  const customizable = product => product?.customizable !== false && !['food', 'snack'].includes(product?.category);
  const newId = () => window.crypto?.randomUUID?.() || `item-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const sameVariant = (left, right) => left.productId === right.productId && Object.keys(options).every(name => left[name] === right[name]);
  const taxLabel = `Pajak (${new Intl.NumberFormat('id-ID', { style: 'percent' }).format(taxRate)})`;
  const categories = [{ id: 'coffee', name: 'COFFEE' }, { id: 'non-coffee', name: 'NON COFFEE' }, { id: 'food', name: 'MAKANAN' }, { id: 'snack', name: 'CEMILAN' }];
  const promotions = [
    { image: assets.promo, alt: 'Special Promo CALCR Coffee. Diskon 25% untuk semua menu di CALCR Cafe.' },
    { image: assets.bundle, alt: 'Kopi dan croissant CALCR di atas nampan, lengkap dengan struk pesanan.' },
    { image: assets.toast, alt: 'Cheesy Melt Toast dengan keju leleh dalam kemasan CALCR.', title: 'A little cheesy. A lot of happy.', description: 'Cheesy Melt Toast, teman hangat untuk coffee break-mu.', label: 'YOUR COFFEE COMPANION' },
    { image: assets.cookie, alt: 'Chocolate chip cookie dalam kemasan CALCR.', title: 'A sweet little coffee break.', description: 'Cookie dan kopi. Pasangan kecil untuk jeda yang menyenangkan.', label: 'SOMETHING SWEET' },
  ];
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { /* A fresh order also works when storage is unavailable. */ }
  const validCartItem = item => item && productById(item.productId) && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= maxQuantity && (!customizable(productById(item.productId)) || Object.entries(options).every(([name, values]) => values.some(option => option.value === item[name])));
  const restoredCart = [];
  if (Array.isArray(saved.cart)) saved.cart.filter(validCartItem).forEach(item => {
    const existing = restoredCart.find(entry => sameVariant(entry, item));
    if (existing) existing.quantity = Math.min(maxQuantity, existing.quantity + item.quantity);
    else restoredCart.push({ id: newId(), productId: item.productId, size: item.size, milk: item.milk, sugar: item.sugar, quantity: item.quantity });
  });
  // Preserve valid line IDs across reloads so saved edit links remain usable.
  restoredCart.forEach(item => {
    const original = saved.cart.find(entry => validCartItem(entry) && sameVariant(entry, item));
    if (typeof original.id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(original.id) && !restoredCart.some(other => other !== item && other.id === original.id)) item.id = original.id;
  });
  const state = {
    customer: saved.customer && typeof saved.customer === 'object' ? saved.customer : null,
    cart: restoredCart,
    note: typeof saved.note === 'string' ? saved.note : '',
    table: (new URLSearchParams(location.search).get('meja') || 'Outdoor-A5').slice(0, 60),
    category: 'coffee', search: '', promotion: 0, productFrom: 'menu', draft: null,
    payment: ['qris', 'cash'].includes(saved.payment) ? saved.payment : '', customerNext: 'home', lastRemoval: null,
  };
  let currentRoute = '';
  let toastTimer;
  let activePayment = null;
  let activeServerOrder = null;

  function resetPayment() {
    activePayment = null;
    activeServerOrder = null;
    const image = document.querySelector('#payment-qr');
    image.hidden = true;
    image.removeAttribute('src');
    image.alt = '';
    document.querySelector('#download-qris').disabled = true;
  }

  function closePayment() {
    document.querySelector('#payment-dialog').close();
    resetPayment();
  }

  function customerStatus(order) {
    return ({ new: 'Pesanan diterima kasir · Menunggu pembayaran', queued: 'Pembayaran lunas · Antre racik', processing: 'Kopimu sedang diracik', ready: 'Pesanan siap disajikan', completed: 'Pesanan telah diantar. Terima kasih!', cancelled: 'Pesanan dibatalkan', refunded: 'Pengembalian dana dicatat kasir' })[order.status] || 'Pesanan diterima kasir';
  }

  function updateOrderStatus(order) {
    const homeStatus = document.querySelector('#customer-order-state');
    if (homeStatus) homeStatus.textContent = customerStatus(order);
    if (order.paymentStatus === 'paid') {
      customerService?.startNew();
      state.cart = [];
      state.note = '';
      state.payment = '';
      persist();
      document.querySelector('.customer-order-card')?.remove();
      renderNav(currentRoute);
    }
    if (!document.querySelector('#payment-dialog').open || activeServerOrder?.id !== order.id) return;
    activeServerOrder = order;
    document.querySelector('.payment-status').textContent = customerStatus(order);
    document.querySelector('#start-new-order').hidden = order.paymentStatus === 'unpaid' && order.status !== 'cancelled';
    if (order.paymentStatus !== 'unpaid' || order.status === 'cancelled') {
      activePayment = null;
      const image = document.querySelector('#payment-qr'); image.hidden = true; image.removeAttribute('src');
      document.querySelector('.qris-panel').hidden = true;
      document.querySelector('#download-qris').disabled = true;
      document.querySelector('#payment-dialog').classList.add('no-qr');
      document.querySelector('#payment-title').textContent = 'Status pesananmu';
      document.querySelector('#payment-description').textContent = customerStatus(order);
    }
  }

  function showPayment(result = null) {
    const order = result?.order;
    const calculation = order?.totals || totals();
    const method = order?.requestedMethod || state.payment;
    const canPay = !order || (order.paymentStatus === 'unpaid' && order.status !== 'cancelled');
    const useQr = method === 'qris' && canPay;
    let payment = null;
    if (useQr) {
      if (!window.CALCR_QRIS) throw new Error('Pembuat QRIS belum tersedia. Muat ulang halaman.');
      payment = window.CALCR_QRIS.createPayment(window.CALCR_QRIS_CONFIG, calculation.total);
      if (result?.qris && result.qris.payload !== payment.payload) throw new Error('Konfigurasi QRIS berubah. Muat ulang halaman sebelum membayar.');
    }
    const name = order?.customer.name || state.customer.name;
    const table = order?.table || state.table;
    const note = order?.note ?? state.note;
    const tax = order ? `Pajak (${numberPercent(calculation.taxRate)})` : taxLabel;
    document.querySelector('#payment-summary').innerHTML = `<p>Meja: <strong>${escapeHTML(table)}</strong></p><p>Atas nama: <strong>${escapeHTML(name)}</strong></p>${orderLines(order?.items || state.cart)}${note ? `<p class="receipt-note">Catatan: ${escapeHTML(note)}</p>` : ''}<div class="total-row"><span>Subtotal</span><span>${money(calculation.subtotal)}</span></div>${calculation.discount ? `<div class="total-row"><span>Diskon</span><span>−${money(calculation.discount)}</span></div>` : ''}<div class="total-row"><span>${tax}</span><span>${money(calculation.tax)}</span></div><div class="total-row final"><span>Total pembayaran</span><strong>${money(calculation.total)}</strong></div>`;
    const dialog = document.querySelector('#payment-dialog');
    dialog.classList.toggle('no-qr', !payment);
    document.querySelector('.qris-panel').hidden = !payment;
    document.querySelector('#payment-title').textContent = payment ? 'Bayar dengan QRIS' : 'Pesananmu di CALCR';
    document.querySelector('#payment-description').textContent = payment ? 'Pindai lewat aplikasi bank atau e-wallet. Nominal pembayaran sudah terisi di dalam QR.' : order?.paymentStatus === 'paid' ? customerStatus(order) : 'Pesanan sudah diterima kasir. Silakan lakukan pembayaran di kasir agar pesanan mulai diracik.';
    document.querySelector('#payment-order-code').hidden = !order;
    document.querySelector('#payment-order-code').textContent = order?.code || '';
    document.querySelector('.payment-status').textContent = order ? customerStatus(order) : 'Menunggu pembayaran · Verifikasi oleh kasir';
    document.querySelector('.payment-help').textContent = order ? 'Status diperbarui dari kasir. Pembayaran QRIS dinyatakan lunas setelah dana masuk dan diverifikasi kasir.' : 'QRIS siap. Pesanan belum terhubung ke kasir; buka web melalui server CALCR untuk mengirim pesanan.';
    document.querySelector('#start-new-order').hidden = !order || (order.paymentStatus === 'unpaid' && order.status !== 'cancelled');
    if (payment) {
      const image = document.querySelector('#payment-qr'); image.src = payment.dataUrl; image.alt = `QRIS ${money(payment.amount)} untuk ${payment.merchant.name}`; image.hidden = false;
      document.querySelector('#payment-qr-amount').textContent = money(payment.amount);
      document.querySelector('#payment-merchant').textContent = payment.merchant.name;
      document.querySelector('#payment-merchant-city').textContent = payment.merchant.city;
      document.querySelector('#download-qris').disabled = false;
    }
    activePayment = payment; activeServerOrder = order || null;
    if (!dialog.open) dialog.showModal();
    if (order) updateOrderStatus(order);
  }
  const numberPercent = value => new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 2 }).format(value);

  function hasCustomerDetails(customer = state.customer) {
    const phone = typeof customer?.phone === 'string' ? customer.phone.trim().replace(/[ ()-]/g, '') : '';
    return typeof customer?.name === 'string' && customer.name.trim().length > 0
      && typeof customer.phone === 'string' && /^[+0-9 ()-]{9,20}$/.test(customer.phone.trim())
      && /^\+?\d{9,15}$/.test(phone) && phone.length <= 15;
  }

  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify({ customer: state.customer, cart: state.cart, note: state.note, payment: state.payment })); } catch { /* Ordering remains usable for this visit. */ }
  }

  function toast(message, undo = false) {
    const element = document.querySelector('#toast');
    element.replaceChildren(document.createTextNode(message));
    if (undo) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.action = 'undo-remove';
      button.textContent = 'Urungkan';
      element.append(button);
    }
    element.inert = false;
    element.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { element.classList.remove('visible'); element.inert = true; }, undo ? 6500 : 3200);
  }

  function priceParts(item) {
    const product = productById(item.productId);
    if (!customizable(product)) return [{ label: 'Harga dasar', price: product.price }];
    return [{ label: 'Harga dasar', price: product.price }, ...Object.entries(options).map(([name, values]) => {
      const option = values.find(value => value.value === item[name]);
      return { label: `${name === 'size' ? 'Ukuran' : name === 'milk' ? 'Susu' : 'Gula'} ${option.value}`, price: option.price };
    }).filter(option => option.price > 0)];
  }

  const unitPrice = item => priceParts(item).reduce((sum, part) => sum + part.price, 0);
  const priceRows = item => priceParts(item).map(part => `<div class="price-row"><span>${part.label}</span><span>${money(part.price)}</span></div>`).join('');

  function totals() {
    const subtotal = state.cart.reduce((sum, item) => sum + unitPrice(item) * item.quantity, 0);
    const tax = Math.round(subtotal * taxRate);
    return { subtotal, tax, total: subtotal + tax, count: state.cart.reduce((sum, item) => sum + item.quantity, 0) };
  }

  const header = (title, back = 'home') => `<header class="screen-header"><a href="#${back}" class="icon-button" aria-label="Kembali">${icon('back')}</a><h1>${title}</h1></header>`;
  const pickup = () => `<div class="pickup-banner">${icon('pin')}<span>CALCR · Bogor</span></div>`;

  function productCard(product) {
    return `<article class="product-card">
      <a href="#product/${product.id}" class="product-image-link" aria-label="Pilih ${product.name}"><picture><img src="${product.image}" alt="${product.name}" width="640" height="640" decoding="async" /></picture></a>
      <div class="product-info"><h3><a href="#product/${product.id}">${product.name}</a></h3><p>${product.description}</p><strong><small class="starting-price">Mulai</small> ${money(product.price)}</strong></div>
      ${product.stockTracked && product.stock <= 0 ? '<span class="stock-unavailable">Habis</span>' : `<a href="#product/${product.id}" class="add-product" aria-label="Tambah ${product.name}">${icon('plus')}</a>`}
    </article>`;
  }

  function renderNav(route) {
    const enabled = hasCustomerDetails() && !['welcome', 'customer'].includes(route);
    const visible = enabled && ['home', 'menu', 'bag', 'checkout', 'profile', 'register'].includes(route);
    siteHeader.hidden = !enabled;
    desktopNav.hidden = !enabled;
    nav.hidden = !visible;
    const active = route === 'checkout' ? 'bag' : route === 'register' ? 'profile' : route === 'product' ? 'menu' : route;
    const count = totals().count;
    const links = [
      { route: 'home', label: 'Beranda', icon: 'home' },
      { route: 'menu', label: 'Menu', icon: 'menu' },
      { route: 'bag', label: 'Keranjang', icon: 'bag' },
      { route: 'profile', label: 'Profil', icon: 'user' },
    ].map(item => `<a href="#${item.route}" class="nav-link${active === item.route ? ' active' : ''}"${active === item.route ? ' aria-current="page"' : ''}>${icon(item.icon)}<span>${item.label}</span>${item.route === 'bag' && count ? `<span class="bag-count" aria-label="${count} minuman di keranjang">${count}</span>` : ''}</a>`).join('');
    nav.innerHTML = visible ? links : '';
    desktopNav.innerHTML = enabled ? links : '';
    const preview = document.querySelector('#cart-preview');
    preview.hidden = !enabled || route !== 'menu' || !count;
    document.querySelector('.menu-screen')?.classList.toggle('has-cart', count > 0);
    if (!preview.hidden) preview.innerHTML = `<div>${icon('bag')}<div><span>${count} minuman · Subtotal</span><strong>${money(totals().subtotal)}</strong></div></div><a href="#bag">Lihat keranjang${icon('arrow')}</a>`;
  }

  function welcome() {
    return `<section class="screen welcome-screen" aria-label="Selamat datang di CALCR Coffee">
      <div class="welcome-copy">
        <h1 class="welcome-brand"><img src="${assets.logo}" alt="CALCR Coffee" width="180" height="140" /></h1>
        <div class="welcome-heading wide-only"><p class="eyebrow">A LITTLE COFFEE BREAK</p><h2>Good days,<br />brewed.</h2><p>Ambil jeda, temukan kopi favoritmu, dan nikmati hari. Kami seduh, kamu tinggal menikmati.</p></div>
        <a href="#customer" class="pill-button welcome-start">Mulai Pesan${icon('arrow')}</a>
      </div>
      <div class="welcome-visual wide-only"><img src="${assets.bundle}" alt="Kopi dan croissant CALCR untuk menemani harimu" width="1560" height="1008" /></div>
    </section>`;
  }

  function customer() {
    return `<section class="screen customer-screen">
      <header class="customer-header"><a href="#${state.customerNext === 'checkout' ? 'checkout' : 'welcome'}" class="icon-button" aria-label="Kembali">${icon('back')}</a><img class="customer-logo" src="${assets.wordmark}" alt="CALCR Coffee" width="150" height="44" /><span class="wide-only">Mulai pesananmu</span></header>
      <aside class="onboarding-intro wide-only"><p class="eyebrow">YOUR NEXT COFFEE BREAK</p><h2>Kopi yang baik.<br />Hari yang lebih baik.</h2><p>Kenalan sebentar, lalu pilih kopi yang paling kamu suka. Pesan langsung dari mejamu, tanpa perlu antre.</p><img class="intro-image" src="${assets.bundle}" alt="Kopi dan croissant CALCR di atas nampan" width="1560" height="1008" /></aside>
      <form id="customer-form" class="white-panel customer-panel">
        <h1>Informasi Pelanggan</h1>
        <div class="customer-fields">
          <label class="field"><span>Nama Lengkap<span class="required">*</span></span><span class="input-with-icon">${icon('user')}<input name="name" placeholder="Nama Lengkap" autocomplete="name" required maxlength="80" value="${escapeHTML(state.customer?.name)}" /></span></label>
          <label class="field"><span>Nomor Ponsel <span class="required">*</span></span><span class="input-with-icon">${icon('phone')}<input name="phone" type="tel" placeholder="Nomor Ponsel" autocomplete="tel" required pattern="[+0-9 ()-]{9,20}" title="Nomor ponsel 9–15 karakter setelah spasi dan pemisah dihapus." maxlength="20" value="${escapeHTML(state.customer?.phone)}" /></span></label>
          <label class="field"><span>Email <span class="required">*</span></span><span class="input-with-icon">${icon('mail')}<input name="email" type="email" placeholder="Email untuk struk pesanan" autocomplete="email" required maxlength="120" value="${escapeHTML(state.customer?.email)}" /></span></label>
          <div class="table-label">Meja: ${escapeHTML(state.table)}</div>
        </div>
        <p id="customer-error" class="form-message" role="status"></p>
        <button type="submit" class="pill-button dark">Lanjutkan${icon('arrow')}</button>
      </form>
    </section>`;
  }

  function home() {
    return `<section class="screen home-screen">
      <header class="home-header"><a href="#home" class="home-logo" aria-label="CALCR Coffee, Beranda"><img src="${assets.wordmark}" alt="CALCR Coffee" width="104" height="30" /></a><div class="pickup-mini">${icon('pin')}<div><p class="eyebrow">PICK UP AT</p><p>CALCR · Bogor</p></div></div></header>
      <div class="home-hero"><div class="home-intro"><p class="eyebrow wide-only">FRESHLY BREWED. JUST FOR YOU.</p><div class="home-tagline"><h1>Good days,<br class="wide-only" /> brewed.</h1><p>A LITTLE INDULGENCE. A WHOLE LOT OF COFFEE.</p></div><p class="home-description wide-only">Dari tegukan pertama sampai obrolan terakhir. Temukan teman terbaik untuk jeda harimu di sini.</p><a href="#menu" class="pill-button home-menu-link wide-only">Jelajahi menu${icon('arrow')}</a></div>
      <div class="promo-carousel" role="region" aria-label="Promo CALCR" aria-roledescription="carousel">
        <a id="promo-visual" class="promo-visual${promotions[state.promotion].title ? ' promo-feature' : ''}" href="#menu" aria-label="Lihat menu promo">${promotionSlide()}</a>
        <div class="promo-dots">${promotions.map((_, index) => `<button type="button" class="promo-dot${state.promotion === index ? ' active' : ''}" data-promotion="${index}" aria-label="Lihat promo ${index + 1}" aria-pressed="${state.promotion === index}"></button>`).join('')}</div>
      </div></div>
      ${customerService?.reference?.orderId ? `<section class="customer-order-card"><div><span>Pesanan saya</span><strong>${escapeHTML(customerService.reference.code || 'Pesanan terkirim')}</strong><p id="customer-order-state">${escapeHTML(customerService.order ? customerStatus(customerService.order) : 'Lihat status pesananmu di kasir.')}</p></div><button type="button" data-action="track-order">Lihat pesanan${icon('arrow')}</button></section>` : ''}<section class="favorites" aria-labelledby="favorites-title"><div class="section-heading"><div><h2 id="favorites-title">Menu Favorit</h2><p class="wide-only">Selalu jadi pilihan, selalu bikin nyaman.</p></div><a href="#menu" class="text-link wide-only">Lihat semua menu${icon('arrow')}</a></div><div class="product-list">${products.slice(0, 2).map(productCard).join('')}</div></section>
    </section>`;
  }

  function promotionSlide() {
    const promotion = promotions[state.promotion];
    return `<img id="promo-image" class="promo-image" src="${promotion.image}" alt="${promotion.alt}" width="1600" height="900" />${promotion.title ? `<div class="promo-copy"><p>${promotion.label}</p><h2>${promotion.title}</h2><span>${promotion.description}</span></div>` : ''}`;
  }

  function filteredProducts() {
    const matches = products.filter(product => product.category === state.category && `${product.name} ${product.description}`.toLowerCase().includes(state.search.toLowerCase().trim()));
    return matches.length ? matches.map(productCard).join('') : `<div class="empty-state">${icon('search')}<h2>${state.search ? 'Menu tidak ditemukan' : 'Segera hadir'}</h2><p>${state.search ? 'Coba kata kunci lain untuk menemukan minuman favoritmu.' : 'Pilihan menu untuk kategori ini sedang disiapkan. Yuk, lihat kopi favorit kami dulu.'}</p><button type="button" class="pill-button" data-action="reset-filter">Lihat semua kopi${icon('arrow')}</button></div>`;
  }

  function menu() {
    return `<section class="screen menu-screen${state.cart.length ? ' has-cart' : ''}">${header('The coffee menu')}<p class="page-description wide-only">Pilih favoritmu. Kami seduh sesuai seleramu.</p>
      <div class="menu-toolbar"><label class="search-field">${icon('search')}<input id="menu-search" type="search" placeholder="Search Menu" aria-label="Cari menu" value="${escapeHTML(state.search)}" autocomplete="off" /></label>
      <div class="categories" role="group" aria-label="Kategori menu">${categories.map(category => `<button type="button" class="category-button${state.category === category.id ? ' active' : ''}" data-category="${category.id}" aria-pressed="${state.category === category.id}">${category.name}</button>`).join('')}</div></div>
      <p id="menu-result-count" class="menu-result-count" aria-live="polite"></p><div id="menu-results" class="product-list">${filteredProducts()}</div>
    </section>`;
  }

  function optionGroup(name, title, selected) {
    return `<fieldset class="option-group"><legend>${title}</legend><div class="option-buttons">${options[name].map(option => `<label class="option-choice"><input type="radio" name="${name}" value="${option.value}" aria-label="${option.value}" ${option.value === selected ? 'checked' : ''} required /><span><b>${option.value}</b><small>${option.price ? `+${money(option.price)}` : name === 'sugar' ? 'Tanpa biaya' : 'Termasuk'}</small></span></label>`).join('')}</div></fieldset>`;
  }

  function productDetail(id, editingId) {
    const product = productById(id);
    if (!product) return `<section class="screen">${header('Menu tidak ditemukan', 'menu')}<div class="empty-state"><p>Minuman ini belum tersedia.</p><a class="pill-button" href="#menu">Kembali ke menu${icon('arrow')}</a></div></section>`;
    const original = editingId && state.cart.find(item => item.id === editingId && item.productId === id);
    if (editingId && !original) return `<section class="screen">${header('Pilihan sudah dihapus', 'bag')}<div class="empty-state"><p>Minuman ini sudah tidak ada di keranjang.</p><a class="pill-button" href="#bag">Lihat keranjang${icon('arrow')}</a></div></section>`;
    const key = `${id}/${editingId || 'new'}`;
    if (state.draft?.key !== key) state.draft = { key, productId: id, ...defaults, quantity: 1, ...(original || {}), editingId: editingId || null };
    const draft = state.draft;
    if (!customizable(product)) Object.assign(draft, { size: 'Standard', milk: '-', sugar: '-' });
    return `<section class="screen product-screen">${header(editingId ? 'Ubah pilihanmu' : 'Make it yours', editingId ? 'bag' : state.productFrom)}
      <div class="product-hero"><img src="${product.detailImage}" alt="${product.name}" width="210" height="210" /></div>
      <form id="product-form" data-product="${product.id}">
        <div class="white-panel product-options"><div class="product-title-row"><h1>${product.name}</h1><strong id="product-unit-price">${money(unitPrice(draft))}</strong></div><p class="product-description">${product.description}</p>
          ${customizable(product) ? `${optionGroup('size', 'Pilih ukuran', draft.size)}${optionGroup('milk', 'Pilih susu', draft.milk)}${optionGroup('sugar', 'Tingkat gula', draft.sugar)}` : '<p class="standard-portion">Disajikan dalam porsi standar, siap menemani kopimu.</p>'}
          <div class="product-quantity"><span>Jumlah minuman</span><div class="quantity-control"><button type="button" data-draft-quantity="-1" aria-label="Kurangi jumlah minuman" ${draft.quantity === 1 ? 'disabled' : ''}>${icon('minus')}</button><output id="draft-quantity">${draft.quantity}</output><button type="button" data-draft-quantity="1" aria-label="Tambah jumlah minuman" ${draft.quantity === maxQuantity ? 'disabled' : ''}>${icon('plus')}</button></div></div>
          <details id="product-price-breakdown" class="price-breakdown">${draftPriceBreakdown()}</details>
        </div>
        <p id="product-error" class="product-error" role="status" hidden></p>
        <div class="product-purchase-bar"><div role="status" aria-live="polite" aria-atomic="true"><span id="product-total-label">Total ${draft.quantity} item</span><strong id="product-total-price">${money(unitPrice(draft) * draft.quantity)}</strong></div><button class="pill-button" type="submit" aria-label="${editingId ? 'Simpan perubahan' : 'Add to bag'}" ${product.stockTracked && product.stock <= 0 ? 'disabled' : ''}>${product.stockTracked && product.stock <= 0 ? 'Stok habis' : editingId ? 'Simpan perubahan' : 'Add to bag'}${icon('arrow')}</button></div>
      </form>
    </section>`;
  }

  function draftPriceBreakdown() {
    return `<summary><span>Rincian harga per minuman</span><strong>${money(unitPrice(state.draft))}</strong></summary>${priceRows(state.draft)}<div class="price-row price-unit-total"><strong>Harga per minuman</strong><strong>${money(unitPrice(state.draft))}</strong></div><small>Belum termasuk ${taxLabel.toLowerCase()}. Tingkat gula tanpa biaya tambahan.</small>`;
  }

  function updateDraftPrice() {
    const form = document.querySelector('#product-form');
    if (!form || !state.draft) return;
    const data = new FormData(form);
    if (customizable(productById(state.draft.productId))) Object.keys(options).forEach(name => { state.draft[name] = data.get(name); });
    document.querySelector('#product-unit-price').textContent = money(unitPrice(state.draft));
    document.querySelector('#product-total-label').textContent = `Total ${state.draft.quantity} item`;
    document.querySelector('#product-total-price').textContent = money(unitPrice(state.draft) * state.draft.quantity);
    document.querySelector('#draft-quantity').textContent = state.draft.quantity;
    document.querySelector('#product-price-breakdown').innerHTML = draftPriceBreakdown();
    document.querySelector('[data-draft-quantity="-1"]').disabled = state.draft.quantity === 1;
    document.querySelector('[data-draft-quantity="1"]').disabled = state.draft.quantity === maxQuantity;
    document.querySelector('#product-error').hidden = true;
  }

  function cartCard(item, index) {
    const product = productById(item.productId);
    return `<article class="cart-card" data-cart-id="${item.id}"><img src="${product.image}" alt="${product.name}" width="72" height="75" /><div class="cart-item-info"><div class="cart-item-heading"><h2>${product.name}</h2><strong>${money(unitPrice(item) * item.quantity)}</strong></div><p class="cart-unit-price">${money(unitPrice(item))} / minuman</p><span class="cart-options">${item.size} | ${item.milk} | ${item.sugar}</span><details class="cart-price-details"><summary>Rincian harga</summary>${priceRows(item)}</details><div class="cart-item-actions"><a href="#product/${item.productId}/edit/${item.id}">${icon('note')}Ubah pilihan</a><button type="button" data-remove="${item.id}" aria-label="Hapus ${product.name}">${icon('trash')}Hapus</button></div></div><div class="cart-item-side"><span>Jumlah</span><div class="quantity-control" role="group" aria-label="Jumlah ${product.name}"><button type="button" data-quantity="-1" data-index="${index}" aria-label="Kurangi ${product.name}">${icon('minus')}</button><output aria-label="Jumlah">${item.quantity}</output><button type="button" data-quantity="1" data-index="${index}" aria-label="Tambah ${product.name}" ${item.quantity >= maxQuantity ? 'disabled' : ''}>${icon('plus')}</button></div></div></article>`;
  }

  function bag() {
    const { subtotal, tax, total, count } = totals();
    return `<section class="screen bag-screen${count ? ' has-items' : ''}">${header('Your bag', 'menu')}
      ${!count ? `${pickup()}<div class="empty-state">${icon('bag')}<h2>Kantong kopimu masih kosong.</h2><p>Hari yang baik dimulai dari kopi yang kamu suka. Pilih favoritmu dulu, yuk.</p><a href="#menu" class="pill-button">Lihat menu${icon('arrow')}</a></div>` : `
      <div class="bag-layout"><div class="bag-content">${pickup()}
      <div class="cart-list">${state.cart.map(cartCard).join('')}</div>
      <div class="bag-tools"><label class="bag-note">${icon('note')}<input id="order-note" placeholder="Catatan" aria-label="Catatan pesanan" maxlength="250" value="${escapeHTML(state.note)}" /></label><a href="#menu" class="add-more">+ Tambah menu</a></div></div>
      <aside class="bag-summary"><h2 class="wide-only">Ringkasan pesanan</h2>
      <div class="white-panel totals-panel"><div class="total-row"><span>Subtotal <span class="muted">(${count} minuman)</span></span><span>${money(subtotal)}</span></div><div class="total-row"><span>${taxLabel}</span><span>${money(tax)}</span></div><div class="total-row final"><span>Total</span><strong>${money(total)}</strong></div></div>
      <a class="pill-button page-action" href="#checkout">Lanjut Pembayaran${icon('arrow')}</a></aside></div>`}
    </section>`;
  }

  function checkout() {
    const { subtotal, tax, total, count } = totals();
    if (!count) return `<section class="screen checkout-screen">${header('Checkout', 'bag')}<div class="empty-state">${icon('bag')}<h2>Belum ada pesanan</h2><p>Tambahkan minuman ke keranjang untuk melanjutkan pembayaran.</p><a href="#menu" class="pill-button">Pilih minuman${icon('arrow')}</a></div></section>`;
    return `<section class="screen checkout-screen has-items">${header('Checkout', 'bag')}
      <form id="checkout-form"><div class="checkout-layout"><div class="checkout-location">${pickup()}<div class="checkout-customer"><div><span>Informasi pelanggan · Meja ${escapeHTML(state.table)}</span><strong>${escapeHTML(state.customer?.name || 'Lengkapi informasi pelanggan')}</strong>${state.customer?.phone ? `<p>${escapeHTML(state.customer.phone)}</p>` : ''}</div><a href="#customer/checkout">${state.customer?.name ? 'Ubah data' : 'Lengkapi'}${icon('note')}</a></div>${state.note ? `<div class="checkout-note">${icon('note')}<p>${escapeHTML(state.note)}</p></div>` : ''}<section class="checkout-context wide-only"><p class="eyebrow">ONE MORE SIP CLOSER</p><h2>Kopi pilihanmu,<br />sebentar lagi.</h2><p>Periksa kembali pesanan dan pilihan minumanmu sebelum melanjutkan pembayaran.</p><div class="checkout-meta"><div><span>Jumlah minuman</span><strong>${count} minuman</strong></div><div><span>Subtotal</span><strong>${money(subtotal)}</strong></div></div><img class="intro-image" src="${assets.bundle}" alt="Kopi dan croissant CALCR siap menemani coffee break-mu" width="1560" height="1008" /></section></div>
      <div class="checkout-payment"><div class="white-panel checkout-panel"><h2>Metode Pembayaran</h2>
        <label class="payment-method">${icon('qr')}<span>QRIS</span><input type="radio" name="payment" value="qris" aria-label="Bayar dengan QRIS" ${state.payment === 'qris' ? 'checked' : ''} required /></label>
        ${customerService?.available ? `<label class="payment-method pay-at-counter">${icon('bag')}<span>Bayar di kasir</span><input type="radio" name="payment" value="cash" aria-label="Bayar di kasir" ${state.payment === 'cash' ? 'checked' : ''} required /></label>` : ''}
        <div class="order-details"><h3>Pesanan (${count} minuman)</h3>${orderLines()}<div class="checkout-totals"><div class="total-row"><span>Subtotal</span><span>${money(subtotal)}</span></div><div class="total-row"><span>${taxLabel}</span><span>${money(tax)}</span></div></div></div>
        <div class="total-row"><strong>Total Pembayaran</strong><strong>${money(total)}</strong></div><p id="checkout-error" class="form-message checkout-message" role="alert" hidden></p>
      </div><button class="pill-button page-action" type="submit">Bayar${icon('arrow')}</button></div></div></form>
    </section>`;
  }

  function orderLines(items = state.cart) {
    return items.map(item => {
      const product = productById(item.productId); const price = item.unitPrice ?? unitPrice(item);
      const rows = item.unitPrice !== undefined ? [{ label: 'Harga dasar', price: item.basePrice }, ...item.additions.map(addition => ({ label: addition.value, price: addition.price }))].map(part => `<div class="price-row"><span>${escapeHTML(part.label)}</span><span>${money(part.price)}</span></div>`).join('') : priceRows(item);
      return `<div class="checkout-item"><strong>${escapeHTML(item.name || product.name)}</strong><span class="item-quantity">Qty &nbsp; ${item.quantity}</span><span>${item.size === 'Standard' ? 'Porsi standar' : `${item.size} | ${item.milk} | ${item.sugar}`}</span><span class="checkout-line-price"><strong>${money(price * item.quantity)}</strong><small>${money(price)} / item</small></span><details class="checkout-price-details"><summary>Rincian harga per item</summary>${rows}</details></div>`;
    }).join('');
  }

  function profile() {
    return `<section class="screen profile-screen" aria-label="Masuk ke akun CALCR"><div class="account-layout"><aside class="account-intro wide-only"><p class="eyebrow">YOUR COFFEE, YOUR CORNER.</p><h2>Senang melihatmu<br />kembali.</h2><p>Secangkir favorit, tempat yang nyaman, dan hari yang lebih baik. Semuanya dimulai di CALCR.</p><img class="intro-image portrait-photo" src="${assets.cookie}" alt="Chocolate chip cookie dalam kemasan CALCR" width="1086" height="1448" /></aside><div class="account-panel"><div class="account-heading wide-only"><h1>Masuk ke akunmu</h1><p>Selamat datang kembali di CALCR Coffee.</p></div><form id="login-form" class="account-form">
      <label class="field"><span>Nomor Ponsel</span><input name="phone" type="tel" placeholder="Nomor Ponsel" autocomplete="tel" required pattern="[+0-9 ()-]{9,20}" title="Masukkan nomor ponsel yang valid (9–20 karakter)." maxlength="20" /></label>
      <label class="field"><span>Sandi</span><input name="password" type="password" placeholder="Sandi" autocomplete="current-password" required minlength="6" /></label>
      <button type="button" class="forgot-password" data-action="forgot-password">Lupa Sandi?</button>
      <button type="submit" class="account-submit">Masuk</button><div id="account-message" role="status" hidden></div>
    </form><p class="register-prompt">Belum Punya Akun?<a href="#register">Daftar Sekarang</a></p></div></div></section>`;
  }

  function register() {
    return `<section class="screen register-screen" aria-label="Daftar akun CALCR"><header class="screen-header"><a href="#profile" class="icon-button" aria-label="Kembali ke halaman masuk">${icon('back')}</a></header>
      <div class="account-layout"><aside class="account-intro wide-only"><p class="eyebrow">A GOOD DAY STARTS HERE.</p><h2>Jadi bagian dari<br />cerita CALCR.</h2><p>Untuk setiap jeda kecil dan cangkir favoritmu. Yuk, kenalan lebih dekat.</p><img class="intro-image portrait-photo" src="${assets.toast}" alt="Cheesy Melt Toast dalam kemasan CALCR" width="1086" height="1448" /></aside><div class="account-panel"><div class="account-heading wide-only"><h1>Buat akun CALCR</h1><p>Isi informasi berikut untuk memulai.</p></div><form id="register-form" class="account-form">
        <label class="field full-width"><span>Nama <span class="required">*</span></span><input name="name" placeholder="Nama Anda" autocomplete="name" required maxlength="80" /></label>
        <label class="field"><span>Nomor Ponsel <span>*</span></span><input name="phone" type="tel" placeholder="Nomor Ponsel" autocomplete="tel" required pattern="[+0-9 ()-]{9,20}" title="Masukkan nomor ponsel yang valid (9–20 karakter)." maxlength="20" /></label>
        <label class="field"><span>Email <span>*</span></span><input name="email" type="email" placeholder="Email" autocomplete="email" required maxlength="120" /></label>
        <label class="field full-width"><span>Sandi <span>*</span></span><input name="password" type="password" placeholder="Buat Sandi" autocomplete="new-password" required minlength="6" /></label>
        <label class="field referral-field full-width"><span>Kode Referral</span><input name="referral" placeholder="Kode referral Anda" maxlength="40" /></label>
        <label class="consent"><input name="consent" type="checkbox" required /><span>Saya Menyetujui <strong>Pernyataan Privasi</strong> dan<br /><strong>Syarat &amp; Ketentuan</strong></span></label>
        <button type="submit" class="account-submit">Daftar</button><div id="account-message" role="status" hidden></div>
      </form></div></div>
    </section>`;
  }

  function render() {
    const [route, id, mode, lineId] = location.hash.slice(1).split('/');
    const page = route || 'welcome';
    const pages = { welcome, customer, home, menu, bag, checkout, profile, register };
    if (page === 'product' && ['home', 'menu'].includes(currentRoute)) state.productFrom = currentRoute;
    const valid = page === 'product' || Object.hasOwn(pages, page);
    currentRoute = valid ? page : 'welcome';
    if (!['welcome', 'customer'].includes(currentRoute) && !hasCustomerDetails()) {
      currentRoute = 'welcome';
      window.history.replaceState(null, '', '#welcome');
    }
    document.body.classList.toggle('onboarding', ['welcome', 'customer'].includes(currentRoute));
    if (currentRoute === 'customer') state.customerNext = id === 'checkout' ? 'checkout' : 'home';
    closePayment();
    app.innerHTML = currentRoute === 'product' ? productDetail(id, mode === 'edit' ? lineId : null) : pages[currentRoute]();
    renderNav(currentRoute);
    if (currentRoute === 'menu') updateMenu();
    const titles = { welcome: 'Good days, brewed.', customer: 'Informasi Pelanggan', home: 'Beranda', menu: 'The coffee menu', product: 'Make it yours', bag: 'Your bag', checkout: 'Checkout', profile: 'Masuk', register: 'Daftar' };
    document.title = `${titles[currentRoute]} — CALCR Coffee`;
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  }

  function updateMenu() {
    document.querySelector('#menu-results').innerHTML = filteredProducts();
    const count = document.querySelectorAll('#menu-results .product-card').length;
    document.querySelector('#menu-result-count').textContent = `${count} menu ${state.search.trim() ? 'ditemukan' : 'tersedia'}`;
    document.querySelectorAll('[data-category]').forEach(button => {
      const active = button.dataset.category === state.category;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function refreshBag(focusSelector) {
    const scroll = window.scrollY;
    state.draft = null;
    app.innerHTML = bag();
    renderNav('bag');
    (app.querySelector(focusSelector || '.screen-header a') || app).focus({ preventScroll: true });
    window.scrollTo(0, scroll);
  }

  function removeItem(index) {
    const item = state.cart[index];
    if (!item) return;
    state.lastRemoval = { item: { ...item }, index };
    state.cart.splice(index, 1);
    persist();
    refreshBag();
    toast(`${productById(item.productId).name} dihapus.`, true);
  }

  document.addEventListener('click', event => {
    const category = event.target.closest('[data-category]');
    if (category) { state.category = category.dataset.category; updateMenu(); }

    const promotion = event.target.closest('[data-promotion]');
    if (promotion) {
      state.promotion = Number(promotion.dataset.promotion);
      const visual = document.querySelector('#promo-visual');
      visual.classList.toggle('promo-feature', Boolean(promotions[state.promotion].title));
      visual.innerHTML = promotionSlide();
      document.querySelectorAll('[data-promotion]').forEach(button => {
        const active = Number(button.dataset.promotion) === state.promotion;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }

    const draftQuantity = event.target.closest('[data-draft-quantity]');
    if (draftQuantity && state.draft) {
      state.draft.quantity = Math.max(1, Math.min(maxQuantity, state.draft.quantity + Number(draftQuantity.dataset.draftQuantity)));
      updateDraftPrice();
    }

    const removal = event.target.closest('[data-remove]');
    if (removal) removeItem(state.cart.findIndex(item => item.id === removal.dataset.remove));

    const quantity = event.target.closest('[data-quantity]');
    if (quantity) {
      const index = Number(quantity.dataset.index);
      const item = state.cart[index];
      if (!item) return;
      if (item.quantity === 1 && Number(quantity.dataset.quantity) === -1) removeItem(index);
      else {
        item.quantity = Math.max(1, Math.min(maxQuantity, item.quantity + Number(quantity.dataset.quantity)));
        persist();
        refreshBag(`[data-index="${index}"][data-quantity="${quantity.dataset.quantity}"]`);
      }
    }

    const actionName = event.target.closest('[data-action]')?.dataset.action;
    if (actionName === 'reset-filter') { state.category = 'coffee'; state.search = ''; document.querySelector('#menu-search').value = ''; updateMenu(); }
    if (actionName === 'close-payment') closePayment();
    if (actionName === 'track-order') customerService?.status().then(result => { if (result) showPayment(result); else { toast('Pesanan tidak ditemukan. Silakan hubungi kasir.'); render(); } }).catch(error => toast(error.message));
    if (actionName === 'start-new-order') {
      customerService?.startNew(); state.cart = []; state.note = ''; state.payment = ''; persist(); closePayment();
      if (location.hash === '#home') render(); else location.hash = 'home';
    }
    if (actionName === 'download-qris' && activePayment) {
      const link = document.createElement('a');
      link.href = activePayment.dataUrl;
      link.download = `calcr-qris-${activePayment.amount}.png`;
      document.body.append(link);
      link.click();
      link.remove();
    }
    if (actionName === 'forgot-password') accountNotice('Pemulihan sandi belum terhubung. Silakan hubungi staf CALCR untuk bantuan akun.');
    if (actionName === 'undo-remove' && state.lastRemoval) {
      const { item, index } = state.lastRemoval;
      const existing = state.cart.find(entry => sameVariant(entry, item));
      if (existing && existing.quantity + item.quantity > maxQuantity) { toast(`Maksimal ${maxQuantity} minuman untuk pilihan yang sama.`); return; }
      if (existing) existing.quantity += item.quantity;
      else state.cart.splice(Math.min(index, state.cart.length), 0, item);
      state.lastRemoval = null;
      persist();
      if (currentRoute === 'bag') refreshBag();
      else if (currentRoute === 'checkout') render();
      else renderNav(currentRoute);
      toast('Minuman dikembalikan ke keranjang.');
    }
  });

  document.addEventListener('change', event => {
    if (event.target.closest('#product-form') && Object.hasOwn(options, event.target.name)) updateDraftPrice();
    if (event.target.name === 'payment' && event.target.closest('#checkout-form')) { state.payment = event.target.value; persist(); }
  });

  document.addEventListener('input', event => {
    if (event.target.id === 'menu-search') { state.search = event.target.value; updateMenu(); }
    if (event.target.id === 'order-note') { state.note = event.target.value; persist(); }
  });

  function accountNotice(message) {
    const output = document.querySelector('#account-message');
    output.hidden = false;
    output.className = 'account-notice';
    output.textContent = message;
  }

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!['customer-form', 'product-form', 'checkout-form', 'login-form', 'register-form'].includes(form.id)) return;
    event.preventDefault();
    const data = new FormData(form);

    if (form.id === 'customer-form') {
      const name = data.get('name').trim();
      const phone = data.get('phone').trim();
      const customer = { name, phone, email: data.get('email').trim() };
      if (!hasCustomerDetails(customer)) {
        document.querySelector('#customer-error').textContent = 'Isi nama dan nomor ponsel yang valid (9–15 karakter setelah pemisah dihapus).';
        return;
      }
      state.customer = customer;
      persist();
      location.hash = state.customerNext;
    }

    if (form.id === 'product-form') {
      if (!state.draft || state.draft.productId !== form.dataset.product) return;
      const item = { id: state.draft.editingId || newId(), productId: form.dataset.product, size: data.get('size') || state.draft.size, milk: data.get('milk') || state.draft.milk, sugar: data.get('sugar') || state.draft.sugar, quantity: state.draft.quantity };
      if (!validCartItem(item)) return;
      const existing = state.cart.find(entry => entry.id !== state.draft.editingId && sameVariant(entry, item));
      if (existing && existing.quantity + item.quantity > maxQuantity) {
        const error = document.querySelector('#product-error');
        error.textContent = `Di keranjang sudah ada ${existing.quantity} minuman dengan pilihan ini. Maksimal ${maxQuantity} minuman untuk pilihan yang sama.`;
        error.hidden = false;
        toast(`Jumlah melebihi batas ${maxQuantity} minuman. Kurangi jumlah atau ubah pilihan.`);
        return;
      }
      form.querySelector('button[type="submit"]').disabled = true;
      const editing = Boolean(state.draft.editingId);
      const index = state.cart.findIndex(entry => entry.id === state.draft.editingId);
      if (existing) {
        existing.quantity += item.quantity;
        if (index !== -1) state.cart.splice(index, 1);
      } else if (index !== -1) state.cart[index] = item;
      else state.cart.push(item);
      state.draft = null;
      persist();
      location.hash = 'bag';
      toast(editing ? 'Pilihan dan harga pesanan diperbarui.' : `${item.quantity} minuman ditambahkan ke keranjang.`);
    }

    if (form.id === 'checkout-form') {
      if (!state.cart.length) { location.hash = 'bag'; return; }
      if (!hasCustomerDetails()) { location.hash = 'customer/checkout'; toast('Lengkapi nama dan nomor ponsel untuk melanjutkan.'); return; }
      const error = document.querySelector('#checkout-error');
      const submit = form.querySelector('button[type="submit"]');
      error.hidden = true;
      submit.disabled = true;
      resetPayment();
      try {
        const result = await customerService?.submit({ items: state.cart, customer: state.customer, table: state.table, note: state.note, paymentMethod: state.payment, expectedTotal: totals().total });
        showPayment(result);
      } catch (failure) {
        resetPayment();
        error.textContent = `QRIS belum dapat disiapkan. ${failure.message || 'Silakan muat ulang halaman atau hubungi kasir.'}`;
        error.hidden = false;
      } finally {
        submit.disabled = false;
      }
    }

    if (form.id === 'login-form' || form.id === 'register-form') {
      accountNotice('Halaman akun ini masih berupa pratinjau. Layanan akun belum terhubung, sehingga data masuk dan pendaftaran belum dikirim. Kamu tetap bisa memesan tanpa akun.');
      form.elements.password.value = '';
    }
  });

  window.addEventListener('hashchange', render);
  document.querySelector('#payment-dialog').addEventListener('close', () => {
    // A delayed close event must not clear a newly opened payment dialog.
    if (!document.querySelector('#payment-dialog').open) resetPayment();
  });
  persist();
  render();
  if (customerService?.available) {
    const pollOrder = async () => { if (document.hidden || !customerService.reference?.orderId) return; try { const result = await customerService.status(); if (result) updateOrderStatus(result.order); } catch { /* Retry on the next status poll. */ } };
    pollOrder(); setInterval(pollOrder, 4000);
  }
})();
