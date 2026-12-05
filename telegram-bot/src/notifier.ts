import type { Api } from 'grammy';
import { ApiError, type SmartRestaurantApi } from './api.js';
import { FINAL_STATUSES, orderText } from './format.js';
import type { Store } from './store.js';

const HEADLINES: Record<string, string> = {
  CONFIRMED: 'Замовлення прийнято ✅',
  PREPARING: 'Кухня почала готувати 👨‍🍳',
  READY: 'Замовлення готове, чекає на курʼєра 📦',
  DELIVERING: 'Курʼєр уже в дорозі 🛵',
  DELIVERED: 'Замовлення доставлено. Смачного! 🎉',
  CANCELLED: 'Замовлення скасовано ❌',
};

/**
 * Один прохід перевірки: для кожного активного замовлення порівнює статус з останнім відомим
 * і надсилає повідомлення, якщо він змінився. Повертає кількість надісланих сповіщень.
 */
export async function pollOnce(tg: Api, api: SmartRestaurantApi, store: Store): Promise<number> {
  let sent = 0;
  for (const [userId, u] of store.trackedUsers()) {
    for (const [id, last] of Object.entries(u.tracked)) {
      try {
        const o = await api.order({ id: userId, first_name: '' }, Number(id));
        if (o.status !== last) {
          await tg.sendMessage(userId, `<b>${HEADLINES[o.status] ?? o.statusLabel}</b>\n\n${orderText(o)}`, { parse_mode: 'HTML' });
          sent++;
        }
        if (FINAL_STATUSES.has(o.status)) delete u.tracked[id];
        else u.tracked[id] = o.status;
      } catch (e) {
        // замовлення зникло або доступ втрачено — перестаємо стежити; інші помилки повторимо наступного разу
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) delete u.tracked[id];
        else console.error(`Не вдалося перевірити замовлення ${id}:`, e instanceof Error ? e.message : e);
      }
    }
  }
  store.save();
  return sent;
}

export function startNotifier(tg: Api, api: SmartRestaurantApi, store: Store, intervalSec: number, extra?: () => Promise<unknown>) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await pollOnce(tg, api, store);
      if (extra) await extra().catch((e) => console.error('Перевірка нових замовлень для адмінів:', e instanceof Error ? e.message : e));
    } finally {
      running = false;
    }
  }, intervalSec * 1000);
  return () => clearInterval(timer);
}
