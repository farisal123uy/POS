// Tarif awal/contoh. Ubah harga menu dan biaya pilihan di sini sesuai tarif CALCR.
// Semua nilai harga menggunakan Rupiah, tanpa pemisah ribuan.
(() => {
  const element = filename => `Element/${encodeURIComponent(filename)}`;
  window.CALCR_MENU = {
    assets: {
      logo: 'img/calcr-logo.png',
      wordmark: 'img/calcr-wordmark.png',
      promo: element('WhatsApp Image 2026-12-01 at 16.22.47.jpeg'),
      bundle: element('WhatsApp Image 2026-12-01 at 16.22.48.jpeg'),
      toast: element('WhatsApp Image 2026-12-01 at 16.22.49 (1).jpeg'),
      cookie: element('WhatsApp Image 2026-12-01 at 16.22.47 (1).jpeg'),
    },
    taxRate: 0.03,
    maxQuantity: 99,
    defaults: { size: 'Regular', milk: 'Whole', sugar: 'Less Sugar' },
    options: {
      size: [
        { value: 'Regular', price: 0 },
        { value: 'Large', price: 5000 },
      ],
      milk: [
        { value: 'Oat', price: 5000 },
        { value: 'Almond', price: 4000 },
        { value: 'Whole', price: 0 },
      ],
      sugar: [
        { value: 'Normal', price: 0 },
        { value: 'Less Sugar', price: 0 },
        { value: 'No Sugar', price: 0 },
      ],
    },
    products: [
      { id: 'calcr-aren', name: 'CALCR AREN', price: 25000, description: 'Perpaduan espresso, susu dan gula aren', image: 'img/element-aren-thumb.webp', detailImage: 'img/element-aren-detail.webp', category: 'coffee' },
      { id: 'salted-caramel', name: 'SALTED CARAMEL', price: 25000, description: 'Espresso dan susu dengan karamel yang manis dan sedikit gurih', image: 'img/element-salted-caramel-thumb.webp', detailImage: 'img/element-salted-caramel-detail.webp', category: 'coffee' },
      { id: 'calcr-latte', name: 'CALCR LATTE', price: 25000, description: 'Espresso yang bold dengan susu yang lembut', image: 'img/element-aren-thumb.webp', detailImage: 'img/element-aren-detail.webp', category: 'coffee' },
      { id: 'caramel-latte', name: 'CARAMEL LATTE', price: 25000, description: 'Espresso, susu dan manisnya karamel', image: 'img/element-salted-caramel-thumb.webp', detailImage: 'img/element-salted-caramel-detail.webp', category: 'coffee' },
    ],
  };
})();
