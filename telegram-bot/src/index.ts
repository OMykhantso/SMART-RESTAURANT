import 'dotenv/config';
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
const api = new SmartRestaurantApi(
  {
    restaurant: process.env.RESTAURANT_API_URL ?? 'http://localhost:4000/api',
    delivery: process.env.DELIVERY_API_URL ?? 'http://localhost:4100/api',
  },
  store,
);
const bot = createBot(token, api, store);

await bot.api.setMyCommands([
  { command: 'start', description: 'Головне меню' },
  { command: 'menu', description: 'Меню ресторану' },
  { command: 'cart', description: 'Кошик' },
  { command: 'orders', description: 'Мої замовлення' },
]);

const stopNotifier = startNotifier(bot.api, api, store, Number(process.env.POLL_INTERVAL_SEC ?? 20));
const shutdown = () => {
  stopNotifier();
  void bot.stop();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

console.log('SMART RESTAURANT bot запущено');
await bot.start();
