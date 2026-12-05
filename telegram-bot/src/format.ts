import { cartTotal } from './cart.js';
import type { DishDto } from './api.js';
import type { CartLine } from './store.js';

/** Копійки → «1 234 ₴» (або «1 234,50 ₴», якщо є копійки). */
export function money(kop: number): string {
  const uah = kop / 100;
  const text = Number.isInteger(uah)
    ? uah.toLocaleString('uk-UA')
    : uah.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${text.replace(/\s/g, ' ')} ₴`;
}

/** Екранування для parse_mode HTML. */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Телефон у формат, який приймає Delivery API (+380XXXXXXXXX), або null. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = `38${d}`;
  if (d.length === 9) d = `380${d}`;
  return /^380\d{9}$/.test(d) ? `+${d}` : null;
}

export const STATUS_EMOJI: Record<string, string> = {
  NEW: '🕓',
  CONFIRMED: '✅',
  PREPARING: '👨‍🍳',
  READY: '📦',
  DELIVERING: '🛵',
  DELIVERED: '🎉',
  CANCELLED: '❌',
};

export const FINAL_STATUSES = new Set(['DELIVERED', 'CANCELLED']);

export function cartText(cart: CartLine[]): string {
  if (cart.length === 0) return '🛒 Кошик порожній. Відкрийте меню й додайте страви.';
  const lines = cart.map((l) => `• ${esc(l.name)} × ${l.quantity} — ${money(l.price * l.quantity)}`);
  return ['<b>🛒 Ваш кошик</b>', '', ...lines, '', `Разом: <b>${money(cartTotal(cart))}</b>`].join('\n');
}

export interface OrderView {
  id: number;
  status: string;
  statusLabel?: string;
  total: number;
  etaMinutes?: number | null;
  items: Array<{ name: string; quantity: number }>;
  delivery?: { addressLine?: string; zone?: { name: string }; courier?: { name: string } | null; etaAt?: string | null } | null;
}

export function orderText(o: OrderView): string {
  const emoji = STATUS_EMOJI[o.status] ?? '•';
  const parts = [
    `<b>Замовлення №${o.id}</b>`,
    `${emoji} ${esc(o.statusLabel ?? o.status)}`,
    o.items.map((i) => `• ${esc(i.name)} × ${i.quantity}`).join('\n'),
    `Сума: <b>${money(o.total)}</b>`,
  ];
  if (o.delivery?.addressLine) parts.push(`📍 ${esc(o.delivery.addressLine)}`);
  if (o.delivery?.courier?.name) parts.push(`🛵 Курʼєр: ${esc(o.delivery.courier.name)}`);
  if (o.delivery?.etaAt && !FINAL_STATUSES.has(o.status)) {
    const at = new Date(o.delivery.etaAt).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
    parts.push(`⏱ Орієнтовно о ${at}`);
  }
  return parts.join('\n');
}

/**
 * «4242 4242 4242 4242 12/29 123» → дані картки для sandbox-шлюзу.
 * Перевірку алгоритмом Луна, терміну дії й CVC виконує сервер.
 */
export function parseCard(raw: string): { number: string; expMonth: number; expYear: number; cvc: string } | null {
  const m = raw.trim().match(/^([\d\s-]{12,23})\s+(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s+(\d{3,4})$/);
  if (!m) return null;
  const number = m[1].replace(/\D/g, '');
  if (number.length < 12 || number.length > 19) return null;
  const expMonth = Number(m[2]);
  if (expMonth < 1 || expMonth > 12) return null;
  const expYear = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return { number, expMonth, expYear, cvc: m[4] };
}

/** Підпис до фото страви в меню (ліміт підпису Telegram — 1024 символи). */
export function dishCaption(d: DishDto, index: number, total: number, inCart: number): string {
  const badges = [
    d.isChefChoice && '👨‍🍳 вибір шефа',
    d.isHit && '🔥 хіт',
    d.isVegetarian && '🌱 вегетаріанське',
    d.isSpicy && '🌶 гостре',
  ].filter(Boolean);
  const facts = [
    d.weightGrams && `${d.weightGrams} г`,
    d.calories && `${d.calories} ккал`,
    `⏱ ${d.prepTimeMin} хв`,
    d.avgRating && `⭐ ${d.avgRating.toFixed(1)} (${d.reviewsCount})`,
  ].filter(Boolean);
  const desc = d.description.length > 600 ? `${d.description.slice(0, 597)}…` : d.description;
  return [
    `<b>${esc(d.name)}</b>`,
    badges.length ? badges.join(' · ') : null,
    '',
    esc(desc),
    '',
    facts.join(' · '),
    `<b>${money(d.price)}</b>${d.isAvailable ? '' : ' — 🚫 зараз недоступна'}`,
    inCart ? `🛒 У кошику: ${inCart}` : null,
    '',
    `<i>${index + 1} з ${total}</i>`,
  ]
    .filter((x) => x !== null)
    .join('\n');
}
