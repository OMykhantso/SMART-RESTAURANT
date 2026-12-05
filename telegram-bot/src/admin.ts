import { InlineKeyboard, type Api, type Bot, type Context } from 'grammy';
import { ApiError, type DishDto, type OrderDto } from './api.js';
import { esc, money, orderText, STATUS_EMOJI } from './format.js';
import type { Store } from './store.js';

const HTML = { parse_mode: 'HTML' as const };
const ACTIVE = 'NEW,CONFIRMED,PREPARING,READY,DELIVERING';

/**
 * Клієнт від імені облікового запису персоналу (STAFF або ADMIN) системи Smart Restaurant.
 * Пароль зберігається лише в .env на сервері бота й ніколи не вводиться в чаті.
 */
export class StaffClient {
  private token?: string;

  constructor(
    private readonly urls: { restaurant: string; delivery: string },
    private readonly email: string,
    private readonly password: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  today() {
    return this.call<TodayDto>('restaurant', 'GET', '/analytics/today');
  }
  categories() {
    return this.call<Array<{ id: number; name: string; emoji: string | null; dishesCount: number }>>('restaurant', 'GET', '/categories');
  }
  dishes(categoryId: number) {
    return this.call<DishDto[]>('restaurant', 'GET', `/dishes?categoryId=${categoryId}`);
  }
  setAvailability(dishId: number, isAvailable: boolean) {
    return this.call<DishDto>('restaurant', 'PATCH', `/dishes/${dishId}/availability`, { isAvailable });
  }
  activeDeliveries() {
    return this.call<OrderDto[]>('delivery', 'GET', `/delivery/orders?status=${ACTIVE}`);
  }
  order(id: number) {
    return this.call<OrderDto>('delivery', 'GET', `/delivery/orders/${id}`);
  }
  couriers() {
    return this.call<Array<{ id: number; name: string; active: number }>>('delivery', 'GET', '/courier/couriers');
  }
  assign(orderId: number, courierId: number) {
    return this.call<OrderDto>('delivery', 'POST', `/delivery/orders/${orderId}/assign`, { courierId });
  }
  cancel(orderId: number) {
    return this.call<OrderDto>('delivery', 'POST', `/delivery/orders/${orderId}/cancel`, {
      reason: 'Скасовано адміністратором у Telegram',
    });
  }

  private async call<T>(base: 'restaurant' | 'delivery', method: string, path: string, body?: unknown, retry = true): Promise<T> {
    if (!this.token) await this.login();
    const res = await this.fetchImpl(`${this.urls[base]}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && retry) {
      this.token = undefined;
      return this.call<T>(base, method, path, body, false);
    }
    const text = await res.text();
    const json = text ? JSON.parse(text) : undefined;
    if (!res.ok)
      throw new ApiError(res.status, json?.error?.code ?? 'HTTP_ERROR', json?.error?.message ?? `Помилка сервера (${res.status})`);
    return json as T;
  }

  private async login() {
    const res = await this.fetchImpl(`${this.urls.restaurant}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.email, password: this.password }),
    });
    const json = await res.json();
    if (!res.ok)
      throw new ApiError(
        res.status,
        'ADMIN_LOGIN_FAILED',
        'Бот не зміг увійти в обліковий запис адміністратора — перевірте ADMIN_EMAIL і ADMIN_PASSWORD',
      );
    if (!['ADMIN', 'STAFF'].includes(json.user?.role)) {
      throw new ApiError(403, 'NOT_STAFF', 'Обліковий запис з ADMIN_EMAIL не має ролі адміністратора чи персоналу');
    }
    this.token = json.accessToken;
  }
}

interface TodayDto {
  reservations: { total: number; pending: number; expectedGuests: number };
  orders: { total: number; active: number };
  delivery: { total: number; inKitchen: number; waitingCourier: number; onTheWay: number; delivered: number };
  revenue: number;
  tips: number;
  paymentsCount: number;
  avgCheck: number;
  avgPrepMin: number | null;
  tables: { total: number; occupied: number };
  guestsInHouse: number;
}

export interface AdminConfig {
  ids: Set<number>;
  staff: StaffClient;
}

export const ADMIN_BUTTON = '🛠 Адмінка';

/** Обробники адмінки. Кожен обробник спершу перевіряє, що Telegram ID є у списку ADMIN_TELEGRAM_IDS. */
export function registerAdmin(bot: Bot, admin: AdminConfig) {
  const isAdmin = (ctx: Context) => Boolean(ctx.from && admin.ids.has(ctx.from.id));
  const s = admin.staff;

  const panel = () =>
    new InlineKeyboard().text('📊 Сьогодні', 'ad:today').text('🛵 Доставки', 'ad:orders').row().text('🚫 Стоп-лист', 'ad:stop');

  const guard = async (ctx: Context, next: () => Promise<void>) => {
    if (!isAdmin(ctx)) {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: 'Немає доступу', show_alert: true });
      else await ctx.reply('⛔ Адмінка доступна лише адміністраторам ресторану.');
      return;
    }
    await next();
  };

  async function showPanel(ctx: Context) {
    await ctx.reply('<b>🛠 Адмінка SMART RESTAURANT</b>\nОберіть розділ:', { ...HTML, reply_markup: panel() });
  }

  bot.command('admin', guard, showPanel);
  bot.hears(ADMIN_BUTTON, guard, showPanel);

  bot.callbackQuery('ad:panel', guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('<b>🛠 Адмінка SMART RESTAURANT</b>\nОберіть розділ:', { ...HTML, reply_markup: panel() });
  });

  bot.callbackQuery('ad:today', guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    const t = await s.today();
    const text = [
      '<b>📊 Сьогодні</b>',
      '',
      `💰 Виручка: <b>${money(t.revenue)}</b> (${t.paymentsCount} оплат, чайові ${money(t.tips)})`,
      `🧾 Середній чек: ${money(t.avgCheck)}`,
      `🍽 Замовлення: ${t.orders.total}, у роботі ${t.orders.active}`,
      `👨‍🍳 Середній час приготування: ${t.avgPrepMin ?? '—'} хв`,
      '',
      `🛵 Доставки: ${t.delivery.total} — на кухні ${t.delivery.inKitchen}, чекають курʼєра ${t.delivery.waitingCourier}, у дорозі ${t.delivery.onTheWay}, доставлено ${t.delivery.delivered}`,
      `📅 Бронювання: ${t.reservations.total}, очікують підтвердження ${t.reservations.pending}`,
      `🪑 Зал: зайнято ${t.tables.occupied} з ${t.tables.total} столиків, гостей ${t.guestsInHouse}`,
    ].join('\n');
    await ctx
      .editMessageText(text, { ...HTML, reply_markup: new InlineKeyboard().text('🔄 Оновити', 'ad:today').text('⬅️ Назад', 'ad:panel') })
      .catch(ignoreNotModified);
  });

  // ───────────── доставки ─────────────

  bot.callbackQuery('ad:orders', guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    const list = await s.activeDeliveries();
    const kb = new InlineKeyboard();
    for (const o of list.slice(0, 20)) {
      kb.text(`${STATUS_EMOJI[o.status] ?? '•'} №${o.id} · ${money(o.total)} · ${o.delivery?.zone?.name ?? ''}`, `ad:o:${o.id}`).row();
    }
    kb.text('🔄 Оновити', 'ad:orders').text('⬅️ Назад', 'ad:panel');
    await ctx
      .editMessageText(list.length ? `<b>🛵 Активні доставки: ${list.length}</b>` : '🛵 Активних доставок зараз немає.', {
        ...HTML,
        reply_markup: kb,
      })
      .catch(ignoreNotModified);
  });

  bot.callbackQuery(/^ad:o:(\d+)$/, guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    await showOrder(ctx, Number(ctx.match![1]));
  });

  async function showOrder(ctx: Context, id: number) {
    const o = await s.order(id);
    const kb = new InlineKeyboard();
    if (['NEW', 'CONFIRMED', 'PREPARING', 'READY'].includes(o.status)) kb.text('🛵 Призначити курʼєра', `ad:as:${o.id}`).row();
    if (o.actions?.canCancel) kb.text('❌ Скасувати', `ad:cx:${o.id}`).row();
    kb.text('⬅️ До списку', 'ad:orders');
    const phone = o.delivery?.phone;
    await ctx.editMessageText(orderText(o) + (phone ? `\n📞 ${esc(phone)}` : ''), { ...HTML, reply_markup: kb }).catch(ignoreNotModified);
  }

  bot.callbackQuery(/^ad:as:(\d+)$/, guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    const id = Number(ctx.match![1]);
    const couriers = await s.couriers();
    const kb = new InlineKeyboard();
    for (const c of couriers) kb.text(`${c.name} · активних ${c.active}`, `ad:ac:${id}:${c.id}`).row();
    kb.text('⬅️ Назад', `ad:o:${id}`);
    await ctx.editMessageText(`Кому передати замовлення №${id}?`, { reply_markup: kb });
  });

  bot.callbackQuery(/^ad:ac:(\d+):(\d+)$/, guard, async (ctx) => {
    const id = Number(ctx.match![1]);
    await s.assign(id, Number(ctx.match![2]));
    await ctx.answerCallbackQuery({ text: 'Курʼєра призначено' });
    await showOrder(ctx, id);
  });

  bot.callbackQuery(/^ad:cx:(\d+)$/, guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    const id = Number(ctx.match![1]);
    await ctx.editMessageText(`Точно скасувати замовлення №${id}? Якщо його оплачено карткою, кошти повернуться клієнту.`, {
      reply_markup: new InlineKeyboard().text('Так, скасувати', `ad:cy:${id}`).text('Ні', `ad:o:${id}`),
    });
  });

  bot.callbackQuery(/^ad:cy:(\d+)$/, guard, async (ctx) => {
    const id = Number(ctx.match![1]);
    await s.cancel(id);
    await ctx.answerCallbackQuery({ text: 'Замовлення скасовано' });
    await showOrder(ctx, id);
  });

  // ───────────── стоп-лист ─────────────

  bot.callbackQuery('ad:stop', guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    const cats = (await s.categories()).filter((c) => c.dishesCount > 0);
    const kb = new InlineKeyboard();
    cats.forEach((c, i) => {
      kb.text(`${c.emoji ?? ''} ${c.name}`.trim(), `ad:sc:${c.id}`);
      if (i % 2 === 1) kb.row();
    });
    kb.row().text('⬅️ Назад', 'ad:panel');
    await ctx.editMessageText('<b>🚫 Стоп-лист</b>\nОберіть категорію:', { ...HTML, reply_markup: kb });
  });

  async function showStop(ctx: Context, categoryId: number) {
    const dishes = await s.dishes(categoryId);
    const kb = new InlineKeyboard();
    for (const d of dishes)
      kb.text(`${d.isAvailable ? '✅' : '🚫'} ${d.name}`, `ad:st:${categoryId}:${d.id}:${d.isAvailable ? 0 : 1}`).row();
    kb.text('⬅️ Категорії', 'ad:stop');
    await ctx
      .editMessageText('<b>🚫 Стоп-лист</b>\nНатисніть на страву, щоб увімкнути або вимкнути її продаж:', { ...HTML, reply_markup: kb })
      .catch(ignoreNotModified);
  }

  bot.callbackQuery(/^ad:sc:(\d+)$/, guard, async (ctx) => {
    await ctx.answerCallbackQuery();
    await showStop(ctx, Number(ctx.match![1]));
  });

  bot.callbackQuery(/^ad:st:(\d+):(\d+):([01])$/, guard, async (ctx) => {
    const d = await s.setAvailability(Number(ctx.match![2]), ctx.match![3] === '1');
    await ctx.answerCallbackQuery({ text: d.isAvailable ? `✅ ${d.name} знову в продажу` : `🚫 ${d.name} у стоп-листі` });
    await showStop(ctx, Number(ctx.match![1]));
  });
}

/**
 * Сповіщення адміністраторам про нові доставки (з бота, мобільного застосунку чи будь-якого іншого клієнта).
 * Під час першої перевірки лише запамʼятовує наявні замовлення, щоб не надіслати старі.
 */
export async function pollNewOrders(tg: Api, admin: AdminConfig, store: Store): Promise<number> {
  const list = await admin.staff.activeDeliveries();
  const meta = store.meta();
  const first = meta.adminSeen === undefined;
  const seen = new Set(meta.adminSeen ?? []);
  let sent = 0;
  for (const o of list) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    if (first) continue;
    for (const id of admin.ids) {
      await tg
        .sendMessage(id, `🔔 <b>Нове замовлення на доставку</b>\n\n${orderText(o)}`, {
          ...HTML,
          reply_markup: new InlineKeyboard().text('Відкрити', `ad:o:${o.id}`),
        })
        .catch((e) => console.error(`Не вдалося сповістити адміністратора ${id}:`, e instanceof Error ? e.message : e));
      sent++;
    }
  }
  // памʼятаємо лише останні замовлення, щоб файл не ріс безкінечно
  meta.adminSeen = [...seen].slice(-500);
  store.save();
  return sent;
}

export function parseAdminIds(raw: string | undefined): Set<number> {
  return new Set(
    (raw ?? '')
      .split(/[,\s]+/)
      .map((x) => Number(x))
      .filter((x) => Number.isInteger(x) && x > 0),
  );
}

function ignoreNotModified(e: unknown) {
  if (!(e instanceof Error && e.message.includes('message is not modified'))) throw e;
}
