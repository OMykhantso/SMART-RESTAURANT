import crypto from 'node:crypto';
import { Bot, GrammyError, InlineKeyboard, Keyboard, type Context } from 'grammy';
import { ADMIN_BUTTON, registerAdmin, type AdminConfig } from './admin.js';
import { ApiError, type DishDto, type SmartRestaurantApi, type TgUser } from './api.js';
import { addToCart, cartCount, cartTotal, decrease, toOrderItems } from './cart.js';
import { cartText, dishCaption, esc, FINAL_STATUSES, money, normalizePhone, orderText, parseCard, STATUS_EMOJI } from './format.js';
import type { Store, UserState } from './store.js';

const BTN = {
  menu: '🍽 Меню',
  cart: '🛒 Кошик',
  orders: '📦 Мої замовлення',
  info: 'ℹ️ Доставка',
};

const mainKeyboard = new Keyboard().text(BTN.menu).text(BTN.cart).row().text(BTN.orders).text(BTN.info).resized();
const HTML = { parse_mode: 'HTML' as const };

export function createBot(
  token: string,
  api: SmartRestaurantApi,
  store: Store,
  botConfig?: ConstructorParameters<typeof Bot>[1],
  admin?: AdminConfig,
) {
  const bot = new Bot(token, botConfig);
  const adminKeyboard = new Keyboard()
    .text(BTN.menu)
    .text(BTN.cart)
    .row()
    .text(BTN.orders)
    .text(BTN.info)
    .row()
    .text(ADMIN_BUTTON)
    .resized();
  /** Адміністратори бачать у головному меню ще й кнопку адмінки. */
  const kbFor = (ctx: Context) => (ctx.from && admin?.ids.has(ctx.from.id) ? adminKeyboard : mainKeyboard);
  if (admin) registerAdmin(bot, admin);

  const tgUser = (ctx: Context): TgUser => ctx.from as TgUser;
  const state = (ctx: Context): UserState => store.user(ctx.from!.id);

  // ───────────── старт і головне меню ─────────────

  bot.command('start', async (ctx) => {
    state(ctx).checkout = undefined;
    store.save();
    await ctx.reply(
      `Вітаємо в <b>SMART RESTAURANT</b>, ${esc(ctx.from?.first_name ?? 'гостю')}! 👋\n\n` +
        'Тут можна переглянути меню, зібрати кошик і замовити доставку додому. ' +
        'Статус замовлення бот надсилатиме сам: прийнято, готується, курʼєр у дорозі, доставлено.',
      { ...HTML, reply_markup: kbFor(ctx) },
    );
  });

  bot.command('menu', (ctx) => showCategories(ctx));
  bot.command('cart', (ctx) => showCart(ctx));
  bot.command('orders', (ctx) => showOrders(ctx));
  bot.hears(BTN.menu, (ctx) => showCategories(ctx));
  bot.hears(BTN.cart, (ctx) => showCart(ctx));
  bot.hears(BTN.orders, (ctx) => showOrders(ctx));
  bot.hears(BTN.info, (ctx) => showInfo(ctx));

  // ───────────── меню ─────────────

  /** Показати текст на місці повідомлення з кнопкою: фото-картку не можна перетворити на текст, тож її замінюємо. */
  async function showText(ctx: Context, text: string, reply_markup: InlineKeyboard, edit: boolean) {
    const msg = ctx.callbackQuery?.message;
    if (edit && msg && !('photo' in msg && msg.photo)) {
      await ctx.editMessageText(text, { ...HTML, reply_markup }).catch(ignoreNotModified);
      return;
    }
    if (edit && msg) await ctx.deleteMessage().catch(() => undefined);
    await ctx.reply(text, { ...HTML, reply_markup });
  }

  async function showCategories(ctx: Context, edit = false) {
    const cats = (await api.categories()).filter((c) => c.dishesCount > 0);
    const kb = new InlineKeyboard();
    cats.forEach((c, i) => {
      kb.text(`${c.emoji ?? ''} ${c.name}`.trim(), `cat:${c.id}`);
      if (i % 2 === 1) kb.row();
    });
    kb.row().text(cartButton(state(ctx)), 'cart');
    await showText(ctx, '<b>🍽 Меню</b>\nОберіть категорію:', kb, edit);
  }

  bot.callbackQuery('menu', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showCategories(ctx, true);
  });

  // ───────────── картки страв з фото ─────────────

  function dishKeyboard(u: UserState, d: DishDto, categoryId: number, index: number, total: number) {
    const kb = new InlineKeyboard();
    if (total > 1) {
      kb.text('◀️', `dc:${categoryId}:${(index - 1 + total) % total}`)
        .text(`${index + 1} / ${total}`, 'noop')
        .text('▶️', `dc:${categoryId}:${(index + 1) % total}`)
        .row();
    }
    const qty = u.cart.find((l) => l.dishId === d.id)?.quantity ?? 0;
    if (d.isAvailable) {
      if (qty) {
        kb.text('➖', `dm:${d.id}:${categoryId}:${index}`).text(`${qty} шт.`, 'noop').text('➕', `dp:${d.id}:${categoryId}:${index}`).row();
      } else {
        kb.text(`➕ Додати · ${money(d.price)}`, `dp:${d.id}:${categoryId}:${index}`).row();
      }
    }
    kb.text('⬅️ Категорії', 'menu').text(cartButton(u), 'cart');
    return kb;
  }

  async function showDish(ctx: Context, categoryId: number, index: number, mode: 'new' | 'edit' | 'buttons') {
    const dishes = await api.dishes(categoryId);
    if (!dishes.length) return showCategories(ctx, true);
    const i = Math.min(Math.max(index, 0), dishes.length - 1);
    const d = dishes[i];
    const u = state(ctx);
    const qty = u.cart.find((l) => l.dishId === d.id)?.quantity ?? 0;
    const caption = dishCaption(d, i, dishes.length, qty);
    const reply_markup = dishKeyboard(u, d, categoryId, i, dishes.length);
    if (mode === 'buttons') {
      await ctx.editMessageCaption({ caption, ...HTML, reply_markup }).catch(ignoreNotModified);
      return;
    }
    if (mode === 'edit' && d.imageUrl) {
      try {
        await ctx.editMessageMedia({ type: 'photo', media: d.imageUrl, caption, ...HTML }, { reply_markup });
        return;
      } catch (e) {
        if (isNotModified(e)) return;
        /* фото не завантажилось — надішлемо картку заново нижче */
      }
    }
    if (ctx.callbackQuery?.message) await ctx.deleteMessage().catch(() => undefined);
    if (d.imageUrl) {
      try {
        await ctx.replyWithPhoto(d.imageUrl, { caption, ...HTML, reply_markup });
        return;
      } catch (e) {
        console.error(`Фото страви ${d.id} не надіслано:`, e instanceof Error ? e.message : e);
      }
    }
    await ctx.reply(caption, { ...HTML, reply_markup });
  }

  bot.callbackQuery(/^cat:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await showDish(ctx, Number(ctx.match[1]), 0, 'new');
  });

  bot.callbackQuery(/^dc:(\d+):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const msg = ctx.callbackQuery.message;
    await showDish(ctx, Number(ctx.match[1]), Number(ctx.match[2]), msg && 'photo' in msg && msg.photo ? 'edit' : 'new');
  });

  bot.callbackQuery(/^d(p|m):(\d+):(\d+):(\d+)$/, async (ctx) => {
    const u = state(ctx);
    const dishId = Number(ctx.match[2]);
    if (ctx.match[1] === 'p') {
      const dish = await api.dish(dishId);
      if (!dish.isAvailable) {
        await ctx.answerCallbackQuery({ text: 'Ця страва зараз недоступна', show_alert: true });
        return;
      }
      addToCart(u.cart, dish);
      await ctx.answerCallbackQuery({ text: `Додано: ${dish.name}` });
    } else {
      u.cart = decrease(u.cart, dishId);
      await ctx.answerCallbackQuery();
    }
    store.save();
    const msg = ctx.callbackQuery.message;
    const isPhoto = Boolean(msg && 'photo' in msg && msg.photo);
    await showDish(ctx, Number(ctx.match[3]), Number(ctx.match[4]), isPhoto ? 'buttons' : 'new');
  });

  // ───────────── кошик ─────────────

  function cartKeyboard(u: UserState) {
    const kb = new InlineKeyboard();
    for (const l of u.cart) kb.text('➖', `dec:${l.dishId}`).text(`${l.name} × ${l.quantity}`, 'noop').text('➕', `inc:${l.dishId}`).row();
    if (u.cart.length) kb.text('🗑 Очистити', 'clear').text('✅ Оформити доставку', 'checkout').row();
    kb.text('🍽 До меню', 'menu');
    return kb;
  }

  async function showCart(ctx: Context, edit = false) {
    const u = state(ctx);
    await showText(ctx, cartText(u.cart), cartKeyboard(u), edit);
  }

  bot.callbackQuery('cart', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showCart(ctx, true);
  });
  bot.callbackQuery('noop', (ctx) => ctx.answerCallbackQuery());

  bot.callbackQuery(/^(inc|dec):(\d+)$/, async (ctx) => {
    const u = state(ctx);
    const id = Number(ctx.match[2]);
    const line = u.cart.find((l) => l.dishId === id);
    if (line && ctx.match[1] === 'inc') addToCart(u.cart, { id, name: line.name, price: line.price });
    else u.cart = decrease(u.cart, id);
    store.save();
    await ctx.answerCallbackQuery();
    await showCart(ctx, true);
  });

  bot.callbackQuery('clear', async (ctx) => {
    state(ctx).cart = [];
    store.save();
    await ctx.answerCallbackQuery({ text: 'Кошик очищено' });
    await showCart(ctx, true);
  });

  // ───────────── оформлення доставки ─────────────

  bot.callbackQuery('checkout', async (ctx) => {
    await ctx.answerCallbackQuery();
    const u = state(ctx);
    if (!u.cart.length) return showCart(ctx, true);
    const info = await api.deliveryInfo();
    if (!info.window.isOpen) {
      await ctx.reply(`😴 Доставка зараз зачинена. Приймаємо замовлення з ${info.window.opensAt} до ${info.window.lastOrderAt}.`);
      return;
    }
    u.checkout = { step: 'zone' };
    store.save();
    const kb = new InlineKeyboard();
    for (const z of info.zones) kb.text(`${z.name} · ${money(z.fee)}`, `zone:${z.id}`).row();
    kb.text('❌ Скасувати', 'abort');
    await ctx.reply('📍 <b>Куди доставити?</b>\nОберіть район або надішліть геолокацію — визначу район автоматично.', {
      ...HTML,
      reply_markup: kb,
    });
    await ctx.reply('Кнопка нижче надішле ваше місцезнаходження 👇', {
      reply_markup: new Keyboard().requestLocation('📍 Надіслати геолокацію').row().text('❌ Скасувати').resized().oneTime(),
    });
  });

  bot.callbackQuery(/^zone:(\d+)$/, async (ctx) => {
    const u = state(ctx);
    if (u.checkout?.step !== 'zone') return ctx.answerCallbackQuery();
    const info = await api.deliveryInfo();
    const zone = info.zones.find((z) => z.id === Number(ctx.match[1]));
    if (!zone) return ctx.answerCallbackQuery({ text: 'Район недоступний', show_alert: true });
    await ctx.answerCallbackQuery();
    await chooseZone(ctx, u, zone.id, zone.name);
  });

  bot.on('message:location', async (ctx) => {
    const u = state(ctx);
    if (u.checkout?.step !== 'zone') return;
    const { latitude, longitude } = ctx.message.location;
    const res = await api.locate(latitude, longitude);
    if (!res.covered || !res.zone) {
      await ctx.reply(
        res.reason === 'ZONE_INACTIVE'
          ? 'На жаль, у ваш район доставка тимчасово не працює. Оберіть інший район зі списку.'
          : `Ця адреса поза зонами доставки (${res.fromRestaurantKm} км від ресторану). Оберіть район зі списку.`,
      );
      return;
    }
    await chooseZone(ctx, u, res.zone.id, res.zone.name);
  });

  async function chooseZone(ctx: Context, u: UserState, zoneId: number, zoneName: string) {
    u.checkout = { step: 'street', zoneId, zoneName };
    store.save();
    await ctx.reply(`Район: <b>${esc(zoneName)}</b>\n\n✏️ Вкажіть вулицю:`, { ...HTML, reply_markup: { remove_keyboard: true } });
  }

  bot.callbackQuery('skip_apt', async (ctx) => {
    const u = state(ctx);
    await ctx.answerCallbackQuery();
    if (u.checkout?.step !== 'apartment') return;
    u.checkout.apartment = undefined;
    await askPhone(ctx, u);
  });

  async function askPhone(ctx: Context, u: UserState) {
    u.checkout!.step = 'phone';
    store.save();
    await ctx.reply('📞 Номер телефону для курʼєра — надішліть контакт кнопкою або введіть у форматі +380XXXXXXXXX:', {
      reply_markup: new Keyboard().requestContact('📞 Надіслати мій номер').row().text('❌ Скасувати').resized().oneTime(),
    });
  }

  bot.on('message:contact', async (ctx) => {
    const u = state(ctx);
    if (u.checkout?.step !== 'phone') return;
    await setPhone(ctx, u, ctx.message.contact.phone_number);
  });

  async function setPhone(ctx: Context, u: UserState, raw: string) {
    const phone = normalizePhone(raw);
    if (!phone) {
      await ctx.reply('Не вдалося розпізнати номер. Введіть у форматі +380XXXXXXXXX.');
      return;
    }
    u.checkout!.phone = phone;
    u.checkout!.step = 'confirm';
    store.save();
    await showSummary(ctx, u);
  }

  async function showSummary(ctx: Context, u: UserState) {
    const c = u.checkout!;
    const q = await api.quote(c.zoneId!, toOrderItems(u.cart));
    const address = [c.street, c.house, c.apartment && `кв. ${c.apartment}`].filter(Boolean).join(', ');
    const lines = [
      '<b>🧾 Перевірте замовлення</b>',
      '',
      ...u.cart.map((l) => `• ${esc(l.name)} × ${l.quantity}`),
      '',
      `Страви: ${money(q.subtotal)}`,
      `Доставка: ${q.fee === 0 ? 'безкоштовно 🎁' : money(q.fee)}`,
      `<b>До сплати: ${money(q.total)}</b>`,
      '',
      `📍 ${esc(c.zoneName!)}, ${esc(address)}`,
      `📞 ${c.phone}`,
      `⏱ Орієнтовно ${q.etaMinutes} хв`,
    ];
    if (q.missingToFree && q.fee > 0) lines.push(`💡 Ще ${money(q.missingToFree)} — і доставка безкоштовна`);
    const kb = new InlineKeyboard();
    if (q.canOrder) {
      lines.push('', 'Як оплатите?');
      kb.text('💳 Карткою онлайн', 'confirm:CARD').text('💵 Готівкою курʼєру', 'confirm:CASH').row();
    } else lines.push('', `⚠️ ${esc(q.reason ?? 'Замовлення зараз неможливе')}`, 'Додайте страви в кошику або змініть район.');
    kb.text('🛒 Змінити кошик', 'cart').text('❌ Скасувати', 'abort');
    await ctx.reply('Майже готово 👌', { reply_markup: kbFor(ctx) });
    await ctx.reply(lines.join('\n'), { ...HTML, reply_markup: kb });
  }

  bot.callbackQuery(/^confirm:(CASH|CARD)$/, async (ctx) => {
    const u = state(ctx);
    const c = u.checkout;
    const method = ctx.match[1] as 'CASH' | 'CARD';
    if (c?.step !== 'confirm' || !u.cart.length) return ctx.answerCallbackQuery({ text: 'Немає замовлення для підтвердження' });
    await ctx.answerCallbackQuery();
    const order = await api.createDeliveryOrder(tgUser(ctx), {
      items: toOrderItems(u.cart),
      address: { zoneId: c.zoneId, street: c.street, house: c.house, ...(c.apartment ? { apartment: c.apartment } : {}) },
      recipientName: ctx.from?.first_name,
      phone: c.phone,
      paymentMethod: method,
      notes: 'Замовлення з Telegram-бота',
    });
    u.cart = [];
    u.tracked[String(order.id)] = order.status;
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    if (method === 'CASH') {
      u.checkout = undefined;
      store.save();
      await ctx.reply(
        `🎉 <b>Замовлення №${order.id} прийнято!</b>\nДо сплати ${money(order.total)} готівкою курʼєру.\n\n` +
          'Кухня вже бачить ваше замовлення. Я напишу, коли статус зміниться.',
        { ...HTML, reply_markup: kbFor(ctx) },
      );
      return;
    }
    // картка: замовлення чекає на оплату (сервер скасує його, якщо не оплатити за 15 хв)
    u.checkout = { step: 'card', orderId: order.id };
    store.save();
    await askCard(ctx, order.id, order.total);
  });

  async function askCard(ctx: Context, orderId: number, total?: number) {
    await ctx.reply(
      [
        `💳 <b>Оплата замовлення №${orderId}</b>${total ? ` — ${money(total)}` : ''}`,
        '',
        'Надішліть дані картки одним повідомленням:',
        '<code>4242 4242 4242 4242 12/29 123</code>',
        '(номер, термін дії ММ/РР, CVC). Повідомлення з карткою я одразу видалю з чату.',
        '',
        '🧪 <b>Тестовий режим (sandbox)</b> — справжні картки не вводьте. Тестові картки:',
        '• <code>4242 4242 4242 4242</code> — успішна оплата',
        '• <code>4000 0000 0000 3220</code> — з кодом 3-D Secure (123456)',
        '• <code>4000 0000 0000 0002</code> — відмова банку',
      ].join('\n'),
      { ...HTML, reply_markup: new InlineKeyboard().text('❌ Скасувати замовлення', 'abort') },
    );
  }

  async function payCard(ctx: Context, u: UserState, raw: string) {
    const c = u.checkout!;
    // дані картки не лишаємо в історії чату
    await ctx.deleteMessage().catch(() => undefined);
    const card = parseCard(raw);
    if (!card) {
      await ctx.reply('Не вдалося розпізнати картку. Формат: <code>4242 4242 4242 4242 12/29 123</code>', HTML);
      return;
    }
    try {
      // новий ключ для кожної спроби: повтор того самого запиту не створить другого платежу
      const res = await api.payByCard(tgUser(ctx), c.orderId!, card, `tg-${c.orderId}-${crypto.randomUUID()}`);
      if (res.requiresAction) {
        c.step = 'otp';
        c.paymentId = res.payment.id;
        store.save();
        await ctx.reply('🔐 Банк просить підтвердити платіж. Введіть код 3-D Secure (у тестовому режимі — 123456):');
        return;
      }
      await paid(ctx, u, res.order.id, res.payment);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 402 || e.status === 422)) {
        await ctx.reply(`❌ ${e.message}. Спробуйте іншу картку.`);
        return;
      }
      throw e;
    }
  }

  async function confirmOtp(ctx: Context, u: UserState, otp: string) {
    const c = u.checkout!;
    try {
      const res = await api.confirm3ds(tgUser(ctx), c.paymentId!, otp);
      await paid(ctx, u, res.order.id, res.payment);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 402 || e.status === 400)) {
        c.step = 'card';
        c.paymentId = undefined;
        store.save();
        await ctx.reply(`❌ ${e.message}. Надішліть дані картки ще раз.`);
        return;
      }
      throw e;
    }
  }

  async function paid(
    ctx: Context,
    u: UserState,
    orderId: number,
    p: { amount: number; cardBrand: string | null; cardLast4: string | null },
  ) {
    u.checkout = undefined;
    u.tracked[String(orderId)] = 'CONFIRMED';
    store.save();
    await ctx.reply(
      `✅ <b>Оплачено ${money(p.amount)}</b> карткою ${esc(p.cardBrand ?? '')} •••• ${esc(p.cardLast4 ?? '')}\n\n` +
        `🎉 Замовлення №${orderId} передано на кухню. Я напишу, коли статус зміниться.`,
      { ...HTML, reply_markup: kbFor(ctx) },
    );
  }

  bot.callbackQuery('abort', async (ctx) => {
    await ctx.answerCallbackQuery();
    await abortCheckout(ctx);
  });
  bot.hears('❌ Скасувати', (ctx) => abortCheckout(ctx));

  async function abortCheckout(ctx: Context) {
    const u = state(ctx);
    const orderId = u.checkout?.orderId;
    u.checkout = undefined;
    if (orderId) {
      // замовлення вже створене й чекає на оплату — скасовуємо його на сервері
      await api.cancel(tgUser(ctx), orderId).catch(() => undefined);
      delete u.tracked[String(orderId)];
      store.save();
      await ctx.reply(`Замовлення №${orderId} скасовано, оплату не списано.`, { reply_markup: kbFor(ctx) });
      return;
    }
    store.save();
    await ctx.reply('Оформлення скасовано. Кошик збережено.', { reply_markup: kbFor(ctx) });
  }

  // текстові відповіді на кроках оформлення
  bot.on('message:text', async (ctx) => {
    const u = state(ctx);
    const c = u.checkout;
    const text = ctx.message.text.trim();
    if (!c) {
      await ctx.reply('Скористайтеся кнопками меню 👇', { reply_markup: kbFor(ctx) });
      return;
    }
    switch (c.step) {
      case 'zone':
        await ctx.reply('Оберіть район кнопкою вище або надішліть геолокацію.');
        return;
      case 'street':
        if (text.length < 2 || text.length > 120) return void (await ctx.reply('Вкажіть назву вулиці (2–120 символів).'));
        c.street = text;
        c.step = 'house';
        store.save();
        await ctx.reply('🏠 Номер будинку:');
        return;
      case 'house':
        if (!text || text.length > 20) return void (await ctx.reply('Вкажіть номер будинку (до 20 символів).'));
        c.house = text;
        c.step = 'apartment';
        store.save();
        await ctx.reply('🚪 Номер квартири (або пропустіть для приватного будинку):', {
          reply_markup: new InlineKeyboard().text('Пропустити', 'skip_apt'),
        });
        return;
      case 'apartment':
        if (text.length > 20) return void (await ctx.reply('Номер квартири — до 20 символів.'));
        c.apartment = text;
        await askPhone(ctx, u);
        return;
      case 'phone':
        await setPhone(ctx, u, text);
        return;
      case 'confirm':
        await ctx.reply('Оберіть спосіб оплати кнопками вище або скасуйте замовлення.');
        return;
      case 'card':
        await payCard(ctx, u, text);
        return;
      case 'otp':
        await confirmOtp(ctx, u, text);
        return;
    }
  });

  // ───────────── мої замовлення ─────────────

  async function showOrders(ctx: Context) {
    const list = await api.myOrders(tgUser(ctx));
    if (!list.length) {
      await ctx.reply('У вас ще немає замовлень. Почніть з меню 🍽', { reply_markup: kbFor(ctx) });
      return;
    }
    const u = state(ctx);
    const kb = new InlineKeyboard();
    for (const o of list.slice(0, 10)) {
      kb.text(`${STATUS_EMOJI[o.status] ?? '•'} №${o.id} · ${money(o.total)} · ${o.statusLabel}`, `order:${o.id}`).row();
      if (!FINAL_STATUSES.has(o.status)) u.tracked[String(o.id)] ??= o.status;
    }
    store.save();
    await ctx.reply('<b>📦 Ваші замовлення</b>', { ...HTML, reply_markup: kb });
  }

  bot.callbackQuery(/^order:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const o = await api.order(tgUser(ctx), Number(ctx.match[1]));
    const kb = new InlineKeyboard().text('🔄 Оновити', `order:${o.id}`);
    if (o.actions?.canCancel) kb.text('❌ Скасувати', `cancel:${o.id}`);
    await ctx.editMessageText(orderText(o), { ...HTML, reply_markup: kb }).catch(async (e) => {
      if (isNotModified(e)) return;
      await ctx.reply(orderText(o), { ...HTML, reply_markup: kb });
    });
  });

  bot.callbackQuery(/^cancel:(\d+)$/, async (ctx) => {
    const o = await api.cancel(tgUser(ctx), Number(ctx.match[1]));
    delete state(ctx).tracked[String(o.id)];
    store.save();
    await ctx.answerCallbackQuery({ text: 'Замовлення скасовано' });
    await ctx.editMessageText(orderText(o), HTML).catch(ignoreNotModified);
  });

  // ───────────── інформація ─────────────

  async function showInfo(ctx: Context) {
    const info = await api.deliveryInfo();
    const zones = info.zones.map(
      (z) =>
        `• <b>${esc(z.name)}</b> — ${money(z.fee)}, від ${money(z.minOrder)}` +
        (z.freeFrom ? `; безкоштовно від ${money(z.freeFrom)}` : ''),
    );
    await ctx.reply(
      [
        '<b>ℹ️ Доставка SMART RESTAURANT</b>',
        `Приймаємо замовлення з ${info.window.opensAt} до ${info.window.lastOrderAt} ${info.window.isOpen ? '🟢 зараз працюємо' : '🔴 зараз зачинено'}`,
        '',
        ...zones,
        '',
        'Оплата готівкою курʼєру.',
      ].join('\n'),
      HTML,
    );
  }

  // ───────────── помилки ─────────────

  bot.catch(async ({ ctx, error }) => {
    const message = error instanceof ApiError ? `⚠️ ${error.message}` : '⚠️ Щось пішло не так. Спробуйте ще раз трохи пізніше.';
    if (!(error instanceof ApiError)) console.error(error);
    if (ctx.callbackQuery) await ctx.answerCallbackQuery().catch(() => undefined);
    await ctx.reply(message).catch(() => undefined);
  });

  return bot;
}

function cartButton(u: UserState) {
  const n = cartCount(u.cart);
  return n ? `🛒 Кошик (${n}) · ${money(cartTotal(u.cart))}` : '🛒 Кошик';
}

function isNotModified(e: unknown) {
  return e instanceof GrammyError && e.description.includes('message is not modified');
}

function ignoreNotModified(e: unknown) {
  if (!isNotModified(e)) throw e;
}
