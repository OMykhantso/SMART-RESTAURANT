### Додаток А. Фрагменти програмного коду

Наведено найважливіші фрагменти власної реалізації, які характеризують архітектуру, бізнес-логіку та компоненти підвищеної складності. Повний код — у Git-репозиторії проєкту.

Лістинг А.1 – Автомати станів замовлення в залі та доставки

```ts
// backend/src/lib/stateMachine.ts (рядки 37–92)
export const ORDER_FLOW: Machine<OrderStatus> = {
  NEW: {
    CONFIRMED: ['STAFF', 'ADMIN'],
    CANCELLED: ['OWNER', 'STAFF', 'ADMIN'],
  },
  CONFIRMED: {
    PREPARING: ['KITCHEN', 'ADMIN'],
    CANCELLED: ['STAFF', 'KITCHEN', 'ADMIN'],
  },
  PREPARING: {
    READY: ['KITCHEN', 'ADMIN', 'SYSTEM'],
  },
  READY: {
    SERVED: ['STAFF', 'ADMIN'],
  },
  SERVED: {
    PAID: ['SYSTEM'],
  },
  PAID: {},
  DELIVERING: {},
  DELIVERED: {},
  CANCELLED: {},
};

/**
 * Автомат замовлення ДОСТАВКИ (Delivery API).
 * Картка: NEW (очікує онлайн-оплати) → CONFIRMED лише після успішної оплати (SYSTEM).
 * Готівка: замовлення створюється одразу CONFIRMED.
 * Кухня працює так само, як із замовленнями в залі; далі — курʼєр.
 */
export const DELIVERY_FLOW: Machine<OrderStatus> = {
  NEW: {
    CONFIRMED: ['SYSTEM'],
    CANCELLED: ['OWNER', 'STAFF', 'ADMIN', 'SYSTEM'],
  },
  CONFIRMED: {
    PREPARING: ['KITCHEN', 'ADMIN'],
    CANCELLED: ['OWNER', 'STAFF', 'KITCHEN', 'ADMIN'],
  },
  PREPARING: {
    READY: ['KITCHEN', 'ADMIN', 'SYSTEM'],
    CANCELLED: ['ADMIN'],
  },
  READY: {
    DELIVERING: ['COURIER', 'ADMIN'],
    CANCELLED: ['ADMIN'],
  },
  DELIVERING: {
    DELIVERED: ['COURIER', 'ADMIN'],
    CANCELLED: ['ADMIN'],
  },
  SERVED: {},
  PAID: {},
  DELIVERED: {},
  CANCELLED: {},
};
```

Лістинг А.2 – Штрафна функція вибору столика (booking engine)

```ts
// backend/src/modules/booking/engine.ts (рядки 75–141)
/**
 * Штрафна функція для столика (менше — краще).
 * dayOpen / dayClose — межі робочого дня, які теж вважаються «сусідами».
 */
export function scoreTable(
  table: EngineTable,
  guests: number,
  start: Date,
  end: Date,
  busyForTable: BusyInterval[],
  dayOpen: Date,
  dayClose: Date,
  settings: EngineSettings,
  prefs: Preferences = {},
): ScoredTable {
  const reasons: string[] = [];
  let score = 0;

  const waste = table.seats - guests;
  score += waste * 10;
  if (waste === 0) reasons.push('Ідеально за кількістю місць');
  else if (waste <= 1) reasons.push('Оптимальний розмір столика');

  if (prefs.zone) {
    if (table.zone !== prefs.zone) score += 30;
    else reasons.push('У бажаній зоні');
  } else if (table.zone === 'BAR') {
    // барні місця пропонуємо лише тим, хто їх явно обрав, або коли інших варіантів немає
    score += 8;
  }

  // Найближчі сусідні бронювання до та після нашого інтервалу
  let prevEnd = dayOpen.getTime();
  let nextStart = dayClose.getTime();
  let hasPrev = false;
  let hasNext = false;
  for (const b of busyForTable) {
    const bEnd = b.endAt.getTime() + settings.bufferMin * MIN;
    const bStart = b.startAt.getTime() - settings.bufferMin * MIN;
    if (bEnd <= start.getTime() && bEnd >= prevEnd) {
      prevEnd = bEnd;
      hasPrev = true;
    }
    if (bStart >= end.getTime() && bStart <= nextStart) {
      nextStart = bStart;
      hasNext = true;
    }
  }
  const gapBefore = Math.max(0, (start.getTime() - prevEnd) / MIN);
  const gapAfter = Math.max(0, (nextStart - end.getTime()) / MIN);

  let fragmentation = 0;
  for (const gap of [gapBefore, gapAfter]) {
    if (gap > 0 && gap < settings.minUsefulGapMin) fragmentation += (settings.minUsefulGapMin - gap) / 5;
  }
  score += fragmentation;

  const tightFit = (hasPrev && gapBefore === 0) || (hasNext && gapAfter === 0);
  if (tightFit) {
    score -= 5;
    reasons.push('Щільне планування без «мертвих» проміжків');
  } else if (fragmentation === 0 && (hasPrev || hasNext)) {
    reasons.push('Не створює незручних проміжків у розкладі');
  }

  return { table, score: Math.round(score * 100) / 100, reasons };
}
```

