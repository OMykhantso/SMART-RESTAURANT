/**
 * Наскрізний сценарій на справжньому бекенді (Restaurant API :4000 і Delivery API :4100)
 * з емуляцією Telegram: бот отримує оновлення, а його виклики Telegram API записуються.
 * Якщо бекенд не запущено, тест пропускається.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Update } from 'grammy/types';
import { SmartRestaurantApi } from '../src/api.js';
import { createBot } from '../src/bot.js';
import { pollOnce } from '../src/notifier.js';
import { pollNewOrders, StaffClient, type AdminConfig } from '../src/admin.js';
import { Store } from '../src/store.js';

const R = process.env.RESTAURANT_API_URL ?? 'http://localhost:4000/api';
const D = process.env.DELIVERY_API_URL ?? 'http://localhost:4100/api';
const up = await fetch(`${D}/health`)
  .then((r) => r.ok)
  .catch(() => false);

const USER = { id: 900000 + Math.floor(Math.random() * 99999), is_bot: false, first_name: 'Олександр' };
const CHAT = { id: USER.id, type: 'private' as const, first_name: USER.first_name };

interface Call {
  method: string;
  payload: Record<string, any>;
}

// токени персоналу кешуються: вхід обмежено 20 спробами на хвилину з однієї адреси
const staffTokens = new Map<string, string>();
async function staffCall(base: string, path: string, method: string, email: string, password: string, body?: unknown) {
  if (!staffTokens.has(email)) {
    const login = await fetch(`${R}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((r) => r.json());
    staffTokens.set(email, login.accessToken);
  }
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffTokens.get(email)}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json)}`);
  return json;
}

describe.skipIf(!up)('Telegram-бот: повний цикл доставки на справжньому бекенді', () => {
  const store = new Store(null);
  const api = new SmartRestaurantApi({ restaurant: R, delivery: D }, store);
  // цей тестовий користувач Telegram — адміністратор ресторану
  const admin: AdminConfig = {
    ids: new Set([USER.id]),
    staff: new StaffClient({ restaurant: R, delivery: D }, 'admin@smartrest.ua', 'Admin123!'),
  };
  const bot = createBot(
    '123:TEST',
    api,
    store,
    {
      botInfo: {
        id: 1,
        is_bot: true,
        first_name: 'SmartRestaurantBot',
        username: 'smart_restaurant_test_bot',
        can_join_groups: false,
        can_read_all_group_messages: false,
        supports_inline_queries: false,
        can_connect_to_business: false,
        has_main_web_app: false,
      } as any,
    },
    admin,
  );
  const calls: Call[] = [];
  let msgId = 100;
  let updateId = 1;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, any> });
    const result =
      method === 'answerCallbackQuery' || method === 'editMessageReplyMarkup'
        ? true
        : { message_id: ++msgId, date: 0, chat: CHAT, text: (payload as any).text ?? '' };
    return { ok: true, result } as any;
  });

  const send = async (update: Omit<Update, 'update_id'>) => {
    calls.length = 0;
    await bot.handleUpdate({ update_id: updateId++, ...update } as Update);
    return [...calls];
  };
  const text = (t: string) =>
    send({
      message: {
        message_id: ++msgId,
        date: 0,
        chat: CHAT,
        from: USER,
        text: t,
        // справжній Telegram позначає команди сутністю bot_command
        ...(t.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: t.split(' ')[0].length }] } : {}),
      } as any,
    });
  const press = (data: string) =>
    send({
      callback_query: {
        id: String(++msgId),
        from: USER,
        chat_instance: '1',
        data,
        message: { message_id: 1, date: 0, chat: CHAT, from: USER, text: '' },
      } as any,
    });
  const buttons = (cs: Call[]) =>
    cs.flatMap((c) => (c.payload.reply_markup?.inline_keyboard ?? []).flat()) as Array<{ text: string; callback_data: string }>;
  const texts = (cs: Call[]) => cs.map((c) => c.payload.text ?? c.payload.caption ?? '').join('\n---\n');

  // замовлення, створені тестами: після прогону скасовуємо незавершені, щоб не займати курʼєрів у демо-базі
  const created: number[] = [];
  afterAll(async () => {
    for (const id of created) await admin.staff.cancel(id).catch(() => undefined);
  });

  beforeAll(async () => {
    await bot.init();
  });

  let orderId = 0;

  it('показує меню, додає страви в кошик і оформлює доставку за геолокацією', async () => {
    expect(texts(await text('/start'))).toContain('SMART RESTAURANT');

    const menu = await text('🍽 Меню');
    const cat = buttons(menu).find((b) => b.callback_data.startsWith('cat:'))!;
    expect(cat).toBeDefined();

    const dishes = await press(cat.callback_data);
    // страва показується карткою з фото, описом і ціною
    const photo = dishes.find((c) => c.method === 'sendPhoto')!;
    expect(photo.payload.photo).toMatch(/^https:\/\//);
    expect(photo.payload.caption).toMatch(/₴/);
    expect(buttons(dishes).some((b) => b.callback_data.startsWith('dc:'))).toBe(true);
    const add = buttons(dishes).find((b) => b.callback_data.startsWith('dp:'))!;
    expect(add).toBeDefined();
    // мінімальна сума для району — 300–350 ₴, тож додаємо кілька порцій
    for (let i = 0; i < 4; i++) await press(add.callback_data);
    expect(store.user(USER.id).cart[0].quantity).toBe(4);

    const cart = await text('🛒 Кошик');
    expect(texts(cart)).toContain('Ваш кошик');
    expect(buttons(cart).some((b) => b.callback_data === 'checkout')).toBe(true);

    const zones = await press('checkout');
    expect(texts(zones)).toContain('Куди доставити');

    // геолокація в Печерському районі
    const located = await send({
      message: { message_id: ++msgId, date: 0, chat: CHAT, from: USER, location: { latitude: 50.433, longitude: 30.537 } } as any,
    });
    expect(texts(located)).toContain('Печерський');

    await text('вул. Хрещатик');
    await text('22');
    await press('skip_apt');
    const summary = await send({
      message: {
        message_id: ++msgId,
        date: 0,
        chat: CHAT,
        from: USER,
        contact: { phone_number: '380671234567', first_name: 'Олександр', user_id: USER.id },
      } as any,
    });
    expect(texts(summary)).toContain('До сплати');
    expect(buttons(summary).some((b) => b.callback_data === 'confirm:CARD')).toBe(true);

    const done = await press('confirm:CASH');
    const m = texts(done).match(/Замовлення №(\d+) прийнято/);
    expect(m).not.toBeNull();
    orderId = Number(m![1]);
    created.push(orderId);
    expect(store.user(USER.id).cart).toEqual([]);
    expect(store.user(USER.id).tracked[String(orderId)]).toBe('CONFIRMED');
  });

  it('надсилає сповіщення, коли кухня й курʼєр змінюють статус', async () => {
    const notify = async () => {
      calls.length = 0;
      await pollOnce(bot.api, api, store);
      return texts(calls);
    };
    expect(await notify()).toBe(''); // статус не змінився — тиша

    await staffCall(R, `/orders/${orderId}/status`, 'PATCH', 'kitchen@smartrest.ua', 'Kitchen123!', { status: 'PREPARING' });
    expect(await notify()).toContain('Кухня почала готувати');

    await staffCall(R, `/orders/${orderId}/status`, 'PATCH', 'kitchen@smartrest.ua', 'Kitchen123!', { status: 'READY' });
    expect(await notify()).toContain('готове');

    // вільніший із двох демо-курʼєрів (у кожного може бути не більше двох активних доставок)
    const loads = await staffCall(D, '/courier/couriers', 'GET', 'admin@smartrest.ua', 'Admin123!');
    const seededNames: Record<string, string> = { 'courier@smartrest.ua': 'Тарас Гуменюк', 'courier2@smartrest.ua': 'Віктор Савчук' };
    const seeded = Object.keys(seededNames);
    const busy = (email: string) => loads.find((c: any) => seededNames[email] === c.name)?.active ?? 0;
    const courierEmail = seeded.sort((a, b) => busy(a) - busy(b))[0];
    await staffCall(D, `/courier/orders/${orderId}/accept`, 'POST', courierEmail, 'Courier123!');
    await staffCall(D, `/courier/orders/${orderId}/pickup`, 'POST', courierEmail, 'Courier123!');
    expect(await notify()).toContain('Курʼєр уже в дорозі');

    await staffCall(D, `/courier/orders/${orderId}/delivered`, 'POST', courierEmail, 'Courier123!', {});
    expect(await notify()).toContain('доставлено');
    expect(store.user(USER.id).tracked).toEqual({}); // завершене замовлення більше не відстежується
  });

  it('показує історію замовлень', async () => {
    const list = await text('📦 Мої замовлення');
    expect(buttons(list).some((b) => b.callback_data === `order:${orderId}`)).toBe(true);
  });

  it('оновлює протухлий access-токен через refresh-токен', async () => {
    store.user(USER.id).accessToken = 'broken';
    const list = await text('📦 Мої замовлення');
    expect(texts(list)).toContain('Ваші замовлення');
  });

  it('оплачує доставку карткою: відмова банку, потім 3-D Secure', async () => {
    // новий кошик і швидке оформлення тим самим шляхом
    const menu = await text('🍽 Меню');
    const dishes = await press(buttons(menu).find((b) => b.callback_data.startsWith('cat:'))!.callback_data);
    const add = buttons(dishes).find((b) => b.callback_data.startsWith('dp:'))!;
    for (let i = 0; i < 4; i++) await press(add.callback_data);
    await press('checkout');
    await send({
      message: { message_id: ++msgId, date: 0, chat: CHAT, from: USER, location: { latitude: 50.433, longitude: 30.537 } } as any,
    });
    await text('вул. Хрещатик');
    await text('22');
    await text('5');
    await text('+380 67 123 45 67');

    const askCard = await press('confirm:CARD');
    const m = texts(askCard).match(/Оплата замовлення №(\d+)/);
    expect(m).not.toBeNull();
    const id = Number(m![1]);
    created.push(id);
    expect(store.user(USER.id).tracked[String(id)]).toBe('NEW');

    // повідомлення з карткою бот видаляє з чату
    const declined = await text('4000 0000 0000 0002 12/29 123');
    expect(declined.some((c) => c.method === 'deleteMessage')).toBe(true);
    expect(texts(declined)).toContain('Банк відхилив');

    expect(texts(await text('4000 0000 0000 3220 12/29 123'))).toContain('3-D Secure');
    expect(texts(await text('000000'))).toContain('Невірний код');
    await text('4000 0000 0000 3220 12/29 123');
    const ok = await text('123456');
    expect(texts(ok)).toContain('Оплачено');
    expect(texts(ok)).toContain('3220');
    expect(store.user(USER.id).tracked[String(id)]).toBe('CONFIRMED');

    // на сервері замовлення оплачене й пішло на кухню
    const order = await api.order(USER, id);
    expect(order.status).toBe('CONFIRMED');
  });

  it('скасовує неоплачене замовлення, якщо клієнт передумав', async () => {
    const menu = await text('🍽 Меню');
    const dishes = await press(buttons(menu).find((b) => b.callback_data.startsWith('cat:'))!.callback_data);
    const add = buttons(dishes).find((b) => b.callback_data.startsWith('dp:'))!;
    for (let i = 0; i < 4; i++) await press(add.callback_data);
    await press('checkout');
    await press('zone:1');
    await text('вул. Липська');
    await text('3');
    await press('skip_apt');
    await text('0671234567');
    const askCard = await press('confirm:CARD');
    const id = Number(texts(askCard).match(/Оплата замовлення №(\d+)/)![1]);
    created.push(id);
    expect(texts(await press('abort'))).toContain(`Замовлення №${id} скасовано`);
    expect((await api.order(USER, id)).status).toBe('CANCELLED');
  });

  it('адмінка: закрита для звичайних користувачів', async () => {
    const OTHER = { id: USER.id + 1, is_bot: false, first_name: 'Гість' };
    const res = await send({
      message: {
        message_id: ++msgId,
        date: 0,
        chat: { id: OTHER.id, type: 'private', first_name: 'Гість' },
        from: OTHER,
        text: '/admin',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }],
      } as any,
    });
    expect(texts(res)).toContain('лише адміністраторам');
  });

  it('адмінка: статистика, доставки з призначенням курʼєра, стоп-лист', async () => {
    const panel = await text('/admin');
    expect(buttons(panel).map((b) => b.callback_data)).toEqual(['ad:today', 'ad:orders', 'ad:stop']);

    expect(texts(await press('ad:today'))).toContain('Виручка');

    // нове замовлення від клієнта → адміністратор отримує сповіщення
    calls.length = 0;
    await pollNewOrders(bot.api, admin, store); // перший прохід лише запамʼятовує наявні
    const menu = await text('🍽 Меню');
    const dishes = await press(buttons(menu).find((b) => b.callback_data.startsWith('cat:'))!.callback_data);
    const add = buttons(dishes).find((b) => b.callback_data.startsWith('dp:'))!;
    for (let i = 0; i < 4; i++) await press(add.callback_data);
    await press('checkout');
    await press('zone:1');
    await text('вул. Інститутська');
    await text('7');
    await press('skip_apt');
    await text('0671234567');
    const done = await press('confirm:CASH');
    const id = Number(texts(done).match(/Замовлення №(\d+) прийнято/)![1]);
    created.push(id);
    calls.length = 0;
    expect(await pollNewOrders(bot.api, admin, store)).toBe(1);
    expect(texts(calls)).toContain(`№${id}`);
    expect(texts(calls)).toContain('Нове замовлення');

    const list = await press('ad:orders');
    expect(buttons(list).some((b) => b.callback_data === `ad:o:${id}`)).toBe(true);
    const card = await press(`ad:o:${id}`);
    expect(texts(card)).toContain('+380671234567');
    const couriers = await press(`ad:as:${id}`);
    const pick = buttons(couriers).find((b) => b.callback_data.startsWith(`ad:ac:${id}:`))!;
    const assigned = await press(pick.callback_data);
    expect(texts(assigned)).toContain('Курʼєр');

    // стоп-лист: вимикаємо страву й повертаємо назад
    const cats = await press('ad:stop');
    const cat = buttons(cats).find((b) => b.callback_data.startsWith('ad:sc:'))!;
    const stop = await press(cat.callback_data);
    const toggle = buttons(stop).find((b) => b.callback_data.endsWith(':0'))!;
    const dishId = Number(toggle.callback_data.split(':')[3]);
    await press(toggle.callback_data);
    expect((await api.dish(dishId)).isAvailable).toBe(false);
    await press(toggle.callback_data.replace(/:0$/, ':1'));
    expect((await api.dish(dishId)).isAvailable).toBe(true);
  });
});
