import crypto from 'node:crypto';
import type { Store, UserState } from './store.js';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
}

type Base = 'restaurant' | 'delivery';

/**
 * Клієнт двох систем Smart Restaurant від імені користувача Telegram.
 * Для кожного користувача бот створює звичайний обліковий запис клієнта (CLIENT),
 * тому всі правила, ціни й перевірки прав виконує сервер — бот нічого не обходить.
 */
export class SmartRestaurantApi {
  constructor(
    private readonly urls: Record<Base, string>,
    private readonly store: Store,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  // ───────────── публічні дані ─────────────

  categories() {
    return this.call<Array<{ id: number; name: string; emoji: string | null; dishesCount: number }>>('restaurant', 'GET', '/categories');
  }

  dishes(categoryId: number) {
    return this.call<DishDto[]>('restaurant', 'GET', `/dishes?categoryId=${categoryId}`);
  }

  dish(id: number) {
    return this.call<{
      id: number;
      name: string;
      description: string;
      price: number;
      isAvailable: boolean;
      imageUrl: string | null;
      weightGrams: number | null;
    }>('restaurant', 'GET', `/dishes/${id}`);
  }

  deliveryInfo() {
    return this.call<{
      window: { isOpen: boolean; opensAt: string; lastOrderAt: string };
      zones: Array<{ id: number; name: string; description: string | null; fee: number; minOrder: number; freeFrom: number | null }>;
    }>('delivery', 'GET', '/delivery/info');
  }

  locate(lat: number, lng: number) {
    return this.call<{ covered: boolean; reason: string | null; zone: { id: number; name: string } | null; fromRestaurantKm: number }>(
      'delivery',
      'POST',
      '/delivery/locate',
      { lat, lng },
    );
  }

  quote(zoneId: number, items: Array<{ dishId: number; quantity: number }>) {
    return this.call<{
      subtotal: number;
      fee: number;
      total: number;
      missingToMin: number;
      missingToFree: number | null;
      canOrder: boolean;
      reason: string | null;
      etaMinutes: number;
    }>('delivery', 'POST', '/delivery/quote', { zoneId, items });
  }

  // ───────────── дії клієнта ─────────────

  createDeliveryOrder(tg: TgUser, body: Record<string, unknown>) {
    return this.authed<{ id: number; status: string; total: number }>(tg, 'delivery', 'POST', '/delivery/orders', body);
  }

  /** Оплата доставки карткою через sandbox-шлюз; ключ ідемпотентності захищає від подвійного списання. */
  payByCard(tg: TgUser, orderId: number, card: CardInput, idempotencyKey: string) {
    return this.authed<PayResult>(
      tg,
      'delivery',
      'POST',
      `/delivery/orders/${orderId}/pay`,
      { tip: 0, card },
      {
        'Idempotency-Key': idempotencyKey,
      },
    );
  }

  confirm3ds(tg: TgUser, paymentId: number, otp: string) {
    return this.authed<PayResult>(tg, 'delivery', 'POST', `/delivery/payments/${paymentId}/confirm`, { otp });
  }

  myOrders(tg: TgUser, active = false) {
    return this.authed<OrderDto[]>(tg, 'delivery', 'GET', `/delivery/orders/my${active ? '?active=true' : ''}`);
  }

  order(tg: TgUser, id: number) {
    return this.authed<OrderDto>(tg, 'delivery', 'GET', `/delivery/orders/${id}`);
  }

  cancel(tg: TgUser, id: number) {
    return this.authed<OrderDto>(tg, 'delivery', 'POST', `/delivery/orders/${id}/cancel`, { reason: 'Скасовано клієнтом у Telegram' });
  }

  // ───────────── автентифікація ─────────────

  /** Виклик від імені користувача: за потреби реєструє, оновлює токен або входить знову. */
  async authed<T>(tg: TgUser, base: Base, method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const u = this.store.user(tg.id);
    if (!u.accessToken) await this.signIn(tg, u);
    try {
      return await this.call<T>(base, method, path, body, u.accessToken, headers);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      await this.refreshOrSignIn(tg, u);
      return this.call<T>(base, method, path, body, u.accessToken, headers);
    }
  }

  private async refreshOrSignIn(tg: TgUser, u: UserState) {
    if (u.refreshToken) {
      try {
        const t = await this.call<Tokens>('restaurant', 'POST', '/auth/refresh', { refreshToken: u.refreshToken });
        this.keep(u, t);
        return;
      } catch {
        /* одноразовий refresh-токен уже використано або він протух — входимо знову */
      }
    }
    await this.signIn(tg, u);
  }

  private async signIn(tg: TgUser, u: UserState) {
    if (!u.email || !u.password) {
      u.email = `tg${tg.id}@telegram.smartrest.ua`;
      u.password = `Tg${crypto.randomBytes(12).toString('base64url')}9`;
      const name = [tg.first_name, tg.last_name].filter(Boolean).join(' ').trim();
      try {
        const t = await this.call<Tokens>('restaurant', 'POST', '/auth/register', {
          name: name.length >= 2 ? name.slice(0, 100) : `Гість ${tg.id}`,
          email: u.email,
          password: u.password,
        });
        this.keep(u, t);
        return;
      } catch (e) {
        // обліковий запис уже є, а пароль загублено (наприклад, сховище очищено) — без пароля не увійти
        u.password = undefined;
        throw e;
      }
    }
    const t = await this.call<Tokens>('restaurant', 'POST', '/auth/login', { email: u.email, password: u.password });
    this.keep(u, t);
  }

  private keep(u: UserState, t: Tokens) {
    u.accessToken = t.accessToken;
    u.refreshToken = t.refreshToken;
    this.store.save();
  }

  // ───────────── HTTP ─────────────

  private async call<T>(
    base: Base,
    method: string,
    path: string,
    body?: unknown,
    token?: string,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    const res = await this.fetchImpl(`${this.urls[base]}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...extraHeaders,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : undefined;
    if (!res.ok) {
      const err = json?.error ?? {};
      throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? `Помилка сервера (${res.status})`);
    }
    return json as T;
  }
}

export interface DishDto {
  id: number;
  name: string;
  description: string;
  price: number;
  imageUrl: string | null;
  weightGrams: number | null;
  calories: number | null;
  prepTimeMin: number;
  isAvailable: boolean;
  isVegetarian: boolean;
  isSpicy: boolean;
  isChefChoice: boolean;
  isHit: boolean;
  avgRating: number | null;
  reviewsCount: number;
}

export interface CardInput {
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
}

export interface PayResult {
  requiresAction: boolean;
  payment: { id: number; status: string; cardBrand: string | null; cardLast4: string | null; amount: number };
  order: OrderDto;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface OrderDto {
  id: number;
  status: string;
  statusLabel: string;
  total: number;
  etaMinutes: number | null;
  items: Array<{ name: string; quantity: number }>;
  delivery: { addressLine: string; phone: string; zone: { name: string }; courier: { name: string } | null; etaAt: string | null } | null;
  actions?: { canCancel?: boolean };
}
