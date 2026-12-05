import type { CartLine } from './store.js';

export const MAX_QTY = 50;

export function addToCart(cart: CartLine[], dish: { id: number; name: string; price: number }): CartLine[] {
  const line = cart.find((l) => l.dishId === dish.id);
  if (line) {
    line.quantity = Math.min(MAX_QTY, line.quantity + 1);
    line.price = dish.price;
  } else {
    cart.push({ dishId: dish.id, name: dish.name, price: dish.price, quantity: 1 });
  }
  return cart;
}

export function decrease(cart: CartLine[], dishId: number): CartLine[] {
  const line = cart.find((l) => l.dishId === dishId);
  if (!line) return cart;
  line.quantity -= 1;
  return line.quantity > 0 ? cart : cart.filter((l) => l.dishId !== dishId);
}

export function cartTotal(cart: CartLine[]): number {
  return cart.reduce((s, l) => s + l.price * l.quantity, 0);
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((s, l) => s + l.quantity, 0);
}

export function toOrderItems(cart: CartLine[]) {
  return cart.map((l) => ({ dishId: l.dishId, quantity: l.quantity }));
}
