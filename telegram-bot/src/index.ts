import 'dotenv/config';
import { parseAdminIds, pollNewOrders, StaffClient, type AdminConfig } from './admin.js';
import { SmartRestaurantApi } from './api.js';
import { createBot } from './bot.js';
import { startNotifier } from './notifier.js';
import { Store } from './store.js';

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Вкажіть BOT_TOKEN у файлі .env (отримати токен можна в @BotFather).');
  process.exit(1);
}

const store = new Store(process.env.DATA_FILE ?? './data/store.json');
const urls = {
  restaurant: process.env.RESTAURANT_API_URL ?? 'http://localhost:4000/api',
  delivery: process.env.DELIVERY_API_URL ?? 'http://localhost:4100/api',
};
const api = new SmartRestaurantApi(urls, store);

// Адмінка вмикається, лише якщо задано і Telegram ID адміністраторів, і обліковий запис персоналу
const adminIds = parseAdminIds(process.env.ADMIN_TELEGRAM_IDS);
const admin: AdminConfig | undefined =
  adminIds.size && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD
    ? { ids: adminIds, staff: new StaffClient(urls, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD) }
    : undefined;
const bot = createBot(token, api, store, undefined, admin);

await bot.api.setMyCommands([
  { command: 'start', description: 'Головне меню' },
  { command: 'menu', description: 'Меню ресторану' },
  { command: 'cart', description: 'Кошик' },
  { command: 'orders', description: 'Мої замовлення' },
]);

if (admin) {
  for (const id of admin.ids) {
    await bot.api
      .setMyCommands(
        [
          { command: 'start', description: 'Головне меню' },
          { command: 'menu', description: 'Меню ресторану' },
          { command: 'cart', description: 'Кошик' },
          { command: 'orders', description: 'Мої замовлення' },
          { command: 'admin', description: 'Адмінка' },
        ],
        { scope: { type: 'chat', chat_id: id } },
      )
      .catch(() => undefined); // адмін ще не відкривав бота — команди зʼявляться пізніше
  }
}

const stopNotifier = startNotifier(
  bot.api,
  api,
  store,
  Number(process.env.POLL_INTERVAL_SEC ?? 20),
  admin ? () => pollNewOrders(bot.api, admin, store) : undefined,
);
const shutdown = () => {
  stopNotifier();
  void bot.stop();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

console.log(`SMART RESTAURANT bot запущено${admin ? `, адмінів: ${admin.ids.size}` : ', адмінку вимкнено'}`);
await bot.start();
