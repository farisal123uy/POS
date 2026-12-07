(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CALCR_POS_CORE = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  function integer(value, label = 'Nominal', min = 0, max = 1000000000) {
    const number = typeof value === 'number' ? value : Number(value);
    if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(`${label} harus berupa angka bulat antara ${min} dan ${max}.`);
    return number;
  }
  function priceItem(product, item, options) {
    if (!product || product.active === false) throw new Error('Menu sudah tidak tersedia.');
    const quantity = integer(item.quantity, 'Jumlah', 1, 99);
    const selections = {};
    const additions = [];
    const customizable = product.customizable !== false && !['food', 'snack'].includes(product.category);
    if (!customizable) Object.assign(selections, { size: 'Standard', milk: '-', sugar: '-' });
    for (const [name, choices] of Object.entries(customizable ? options : {})) {
      const choice = choices.find(entry => entry.value === item[name]);
      if (!choice) throw new Error(`Pilihan ${name} tidak tersedia.`);
      selections[name] = choice.value;
      if (choice.price) additions.push({ name, value: choice.value, price: integer(choice.price, 'Harga pilihan') });
    }
    const basePrice = integer(product.price, 'Harga menu');
    const unitPrice = basePrice + additions.reduce((sum, entry) => sum + entry.price, 0);
    return { productId: product.id, name: product.name, category: product.category, image: product.image, ...selections, quantity, basePrice, additions, unitPrice, lineTotal: unitPrice * quantity, cost: integer(product.cost || 0, 'HPP menu') };
  }
  function calculate(items, taxRate = .03, discount = { type: 'amount', value: 0 }) {
    if (!Array.isArray(items) || !items.length || items.length > 100) throw new Error('Pilih minimal satu menu (maksimal 100 baris).');
    const subtotal = items.reduce((sum, item) => sum + integer(item.unitPrice, 'Harga') * integer(item.quantity, 'Jumlah', 1, 99), 0);
    const type = discount.type === 'percent' ? 'percent' : 'amount';
    const input = integer(discount.value || 0, 'Diskon', 0, type === 'percent' ? 100 : subtotal);
    const discountAmount = type === 'percent' ? Math.round(subtotal * input / 100) : input;
    if (typeof taxRate !== 'number' || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 1) throw new Error('Tarif pajak tidak valid.');
    const taxable = subtotal - discountAmount;
    const tax = Math.round(taxable * taxRate);
    return { subtotal, discountType: type, discountInput: input, discount: discountAmount, taxable, taxRate, tax, total: taxable + tax, count: items.reduce((sum, item) => sum + item.quantity, 0) };
  }
  function cashChange(total, tendered) {
    integer(total, 'Total');
    const cash = integer(tendered, 'Uang diterima');
    if (cash < total) throw new Error('Uang diterima kurang dari total pembayaran.');
    return cash - total;
  }
  function sameVariant(a, b) { return a.productId === b.productId && ['size', 'milk', 'sugar'].every(key => a[key] === b[key]); }
  return Object.freeze({ integer, priceItem, calculate, cashChange, sameVariant });
});
