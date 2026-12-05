import fs from 'node:fs';
import path from 'node:path';

/** Позиція кошика: ціна лише для показу, на сервері сума рахується з цін у базі даних. */
export interface CartLine {
  dishId: number;
  name: string;
  price: number; // копійки
  quantity: number;
}

/** Кроки оформлення доставки. */
export type CheckoutStep = 'zone' | 'street' | 'house' | 'apartment' | 'phone' | 'confirm' | 'card' | 'otp';

export interface Checkout {
  step: CheckoutStep;
  zoneId?: number;
  zoneName?: string;
  street?: string;
  house?: string;
  apartment?: string;
  phone?: string;
  /** Замовлення, яке очікує онлайн-оплати карткою, і платіж, що чекає на код 3-D Secure. */
  orderId?: number;
  paymentId?: number;
}

/** Усе, що бот памʼятає про одного користувача Telegram. */
export interface UserState {
  email?: string;
  password?: string;
  accessToken?: string;
  refreshToken?: string;
  cart: CartLine[];
  checkout?: Checkout;
  /** Останній відомий статус кожного активного замовлення — для сповіщень про зміни. */
  tracked: Record<string, string>;
}

interface Data {
  users: Record<string, UserState>;
  meta?: Meta;
}

/** Службові дані бота: замовлення, про які адміністраторів уже сповіщено. */
export interface Meta {
  adminSeen?: number[];
}

/**
 * Просте сховище у JSON-файлі. Для демо-бота цього достатньо;
 * для продакшну його легко замінити на Redis або таблицю в PostgreSQL.
 */
export class Store {
  private data: Data = { users: {} };

  constructor(private readonly file: string | null) {
    if (file && fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8')) as Data;
    }
  }

  user(id: number): UserState {
    const key = String(id);
    this.data.users[key] ??= { cart: [], tracked: {} };
    return this.data.users[key];
  }

  meta(): Meta {
    this.data.meta ??= {};
    return this.data.meta;
  }

  /** Користувачі, у яких є замовлення в роботі. */
  trackedUsers(): Array<[number, UserState]> {
    return Object.entries(this.data.users)
      .filter(([, u]) => Object.keys(u.tracked).length > 0)
      .map(([id, u]) => [Number(id), u]);
  }

  save(): void {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}
