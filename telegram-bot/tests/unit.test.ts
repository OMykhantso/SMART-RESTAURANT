import { describe, expect, it } from 'vitest';
import { addToCart, cartCount, cartTotal, decrease, MAX_QTY, toOrderItems } from '../src/cart.js';
import { cartText, esc, money, normalizePhone, orderText, parseCard } from '../src/format.js';
import type { CartLine } from '../src/store.js';

describe('кошик', () => {
  it('додає страву і збільшує кількість, не більше MAX_QTY', () => {
    const cart: CartLine[] = [];
    addToCart(cart, { id: 1, name: 'Борщ', price: 15000 });
    addToCart(cart, { id: 1, name: 'Борщ', price: 15000 });
    addToCart(cart, { id: 2, name: 'Вареники', price: 12000 });
    expect(cartCount(cart)).toBe(3);
    expect(cartTotal(cart)).toBe(42000);
    for (let i = 0; i < 100; i++) addToCart(cart, { id: 2, name: 'Вареники', price: 12000 });
    expect(cart.find((l) => l.dishId === 2)!.quantity).toBe(MAX_QTY);
  });

  it('зменшує кількість і прибирає позицію, коли лишається 0', () => {
    let cart: CartLine[] = [{ dishId: 1, name: 'Борщ', price: 15000, quantity: 1 }];
    cart = decrease(cart, 1);
    expect(cart).toEqual([]);
  });

  it('надсилає на сервер лише id і кількість — ціни сервер бере з бази даних', () => {
    expect(toOrderItems([{ dishId: 3, name: 'X', price: 1, quantity: 2 }])).toEqual([{ dishId: 3, quantity: 2 }]);
  });
});

describe('форматування', () => {
  it('гривні з копійок', () => {
    expect(money(19500)).toBe('195 ₴');
    expect(money(4950)).toBe('49,50 ₴');
    expect(money(123400)).toBe('1 234 ₴');
  });

  it('нормалізує український номер телефону', () => {
    expect(normalizePhone('+380 (67) 123-45-67')).toBe('+380671234567');
    expect(normalizePhone('0671234567')).toBe('+380671234567');
    expect(normalizePhone('671234567')).toBe('+380671234567');
    expect(normalizePhone('12345')).toBeNull();
  });

  it('розбирає дані картки з одного повідомлення', () => {
    expect(parseCard('4242 4242 4242 4242 12/29 123')).toEqual({ number: '4242424242424242', expMonth: 12, expYear: 2029, cvc: '123' });
    expect(parseCard('4242-4242-4242-4242 1/2031 1234')).toEqual({ number: '4242424242424242', expMonth: 1, expYear: 2031, cvc: '1234' });
    expect(parseCard('4242 4242 4242 4242 13/29 123')).toBeNull();
    expect(parseCard('привіт')).toBeNull();
  });

  it('екранує HTML у назвах', () => {
    expect(esc('<b>&')).toBe('&lt;b&gt;&amp;');
    expect(cartText([{ dishId: 1, name: '<Суп>', price: 100, quantity: 1 }])).toContain('&lt;Суп&gt;');
  });

  it('показує замовлення зі статусом, адресою і курʼєром', () => {
    const t = orderText({
      id: 7,
      status: 'DELIVERING',
      statusLabel: 'В дорозі',
      total: 54900,
      items: [{ name: 'Піца', quantity: 2 }],
      delivery: { addressLine: 'Хрещатик, 1', courier: { name: 'Олег' } },
    });
    expect(t).toContain('№7');
    expect(t).toContain('🛵 В дорозі');
    expect(t).toContain('Хрещатик, 1');
    expect(t).toContain('Олег');
  });
});
