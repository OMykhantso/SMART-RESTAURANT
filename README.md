<div align="center">

# 🍽️ SMART RESTAURANT

**Ресторан, у якому технології непомітні:** бронювання за 30 секунд → check-in за QR-кодом на столі → замовлення зі смартфона → кухня наживо → оплата в один дотик. А якщо не хочеться виходити з дому — **доставка з курʼєром, яку видно на карті статусів від кухні до дверей**.

Курсова робота «Інтернет-проєкт» · Web + Mobile + **дві системи (Restaurant API і Delivery API) на одній базі PostgreSQL** · виконав студент гр. КН-41 Миханцьо Олександр Михайлович

`React 19` · `React Native / Expo SDK 57` · `Node.js 22 / Express 5` · `PostgreSQL 16 / Prisma` · `Socket.IO` · `Docker` · `GitHub Actions`

</div>

<p align="center">
  <img src="docs/screenshots/web-landing.jpg" width="100%" alt="Головна сторінка" />
</p>

<p align="center">
  <img src="docs/screenshots/mobile-home.jpg" width="19%" alt="Mobile: головна" />
  <img src="docs/screenshots/mobile-booking.jpg" width="19%" alt="Mobile: бронювання" />
  <img src="docs/screenshots/mobile-qr-checkin.jpg" width="19%" alt="Mobile: QR check-in" />
  <img src="docs/screenshots/mobile-order-status.jpg" width="19%" alt="Mobile: статус замовлення" />
  <img src="docs/screenshots/mobile-payment.jpg" width="19%" alt="Mobile: оплата" />
</p>

<p align="center">
  <img src="docs/screenshots/mobile-delivery-checkout.jpg" width="19%" alt="Mobile: оформлення доставки" />
  <img src="docs/screenshots/mobile-delivery-tracking.jpg" width="19%" alt="Mobile: доставка в дорозі" />
  <img src="docs/screenshots/mobile-delivery-history.jpg" width="19%" alt="Mobile: історія доставок" />
  <img src="docs/screenshots/mobile-courier-active.jpg" width="19%" alt="Mobile: робоче місце курʼєра" />
  <img src="docs/screenshots/mobile-dispatch.jpg" width="19%" alt="Mobile: диспетчерська доставок" />
</p>

---

## Зміст
- [Що вміє система](#що-вміє-система)
- [Швидкий старт (Docker)](#швидкий-старт-docker)
- [Запуск для розробки](#запуск-для-розробки)
- [Мобільний застосунок](#мобільний-застосунок)
- [Telegram-бот](#telegram-бот)
- [Тестові облікові записи](#тестові-облікові-записи)
- [Архітектура](#архітектура)
- [Бізнес-процес](#бізнес-процес)
- [Тестування](#тестування)
- [Документація курсової](#документація-курсової)
- [Структура репозиторію](#структура-репозиторію)

## Що вміє система

| Роль | Web | Mobile |
|---|---|---|
| **Клієнт** | меню з пошуком і фільтрами · бронювання з планом залу · кабінет з QR · замовлення за столиком · статус наживо · оплата · відгуки | бронювання з міні-планом залу · **check-in камерою за QR на столі** · walk-in · меню та кошик з рекомендаціями · статус і ETA наживо · **оплата + 3-D Secure** · **доставка додому**: збережені адреси, **район і адреса за геолокацією**, тарифи районів, мінімальна сума й безкоштовна доставка, картка або готівка з рештою, відстеження курʼєра наживо, повтор замовлення · відгуки · сповіщення та вібрація |
| **Офіціант / хостес** | дашборд зміни · **живий план залу** · бронювання (підтвердити / відхилити / телефонні) · **QR-сканер check-in** · Kanban замовлень (з позначкою «Доставка») · POS · оплата готівкою · стоп-лист | зміна з KPI і «потребує уваги» · живий план залу · **check-in камерою за QR бронювання гостя** · бронювання · замовлення (прийняти / подати / готівка) · **диспетчерська доставок** (курʼєри, призначення) · сповіщення |
| **Кухар** | **Kitchen display**: черга (зал + доставка), таймери, відмітка страв, автоматичне «Готово», звук, стоп-лист | kitchen display з таймерами та відміткою страв · стоп-лист · вібрація на нове замовлення |
| **Курʼєр** | — (підказка, що робоче місце в застосунку) | **черга замовлень** (беремо, поки готується) · мої доставки: маршрут у картах, дзвінок клієнту, «забрав» / «вручено», готівка з рештою · зміна: готівка на руках, чайові, час у дорозі, історія |
| **Адміністратор** | меню (фото, архів) · **редактор плану залу drag-and-drop** · друк / перевипуск QR · користувачі та ролі (у т.ч. курʼєри) · **аналітика** (зал + доставка) | усе, що має офіціант · **зони доставки й тарифи** · аналітика з блоком доставки · користувачі та ролі |

**ADVANCED:** booking engine (слоти, best-fit, анти-фрагментація, альтернативи, EXCLUDE-обмеження PostgreSQL) · QR (бронювання, столики, walk-in) · sandbox-платежі (Luhn, 3-D Secure, ідемпотентність, чайові).
**BONUS:** kitchen display · пояснювані рекомендації (асоціативні правила + персоналізація + байєсівський рейтинг) · real-time (Socket.IO) · прогноз ETA · аналітика · **служба доставки — окремий сервіс на спільній БД (PostgreSQL LISTEN/NOTIFY між системами)** · **геолокація доставки** (район за GPS, формула гаверсинуса) · Swagger · Docker · CI (lint, тести для 7 днів тижня, E2E) · ESLint + Prettier · 118 автотестів + E2E (Playwright).

<table>
<tr>
<td><img src="docs/screenshots/web-booking-floor-plan.jpg" alt="Бронювання: план залу" /></td>
<td><img src="docs/screenshots/web-staff-dashboard.jpg" alt="Дашборд персоналу" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/web-kitchen-display.jpg" alt="Kitchen display" /></td>
<td><img src="docs/screenshots/web-orders-kanban.jpg" alt="Kanban замовлень" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/web-order-tracking.jpg" alt="Відстеження замовлення" /></td>
<td><img src="docs/screenshots/web-payment.jpg" alt="Оплата" /></td>
</tr>
</table>

## Швидкий старт (Docker)

Потрібні: [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
git clone <repo-url> smart-restaurant && cd smart-restaurant
docker compose up -d --build
```

| Що | Адреса |
|---|---|
| 🌐 Web (гість, персонал, кухня, адмін) | **https://localhost:8443** (http://localhost:8080 перенаправляє на HTTPS) |
| ⚙️ Restaurant API | http://localhost:4000/api · Swagger: http://localhost:4000/api/docs |
| 🛵 Delivery API | http://localhost:4100/api · Swagger: http://localhost:4100/api/docs |
| 🐘 PostgreSQL | `localhost:5433`, користувач / пароль `smart` / `smart` |

**HTTPS без попереджень браузера (один раз, рекомендовано перед захистом):**
```bash
./scripts/setup-https.sh                 # встановлює mkcert (через Homebrew на Mac) і створює довірений сертифікат у certs/
docker compose up -d --force-recreate web
```
Без цього кроку контейнер сам створює самопідписаний сертифікат: сайт працює по HTTPS, але браузер один раз попросить підтвердити виняток («Додатково → Перейти на localhost»). З довіреним сертифікатом Chrome показує «замочок» і дозволяє автозаповнення картки.

Під час першого запуску контейнер backend застосовує міграції та **заповнює БД демо-даними** (меню з 38 страв, 14 столиків, 8 районів доставки, 2 курʼєри, 45 днів історії залу й доставки для аналітики й рекомендацій, «живий» стан залу та доставок на сьогодні). Контейнер `delivery` стартує після backend і працює з тією самою БД. Порти можна змінити: `HTTPS_PORT=8444 WEB_PORT=8081 API_PORT=4001 DELIVERY_PORT=4101 docker compose up -d`.

> Доставка приймає замовлення з відкриття кухні до закриття мінус 45 хв. Для демонстрації пізно ввечері: `DELIVERY_IGNORE_HOURS=true docker compose up -d delivery`.
>
> **Якщо Docker уже запускався раніше** (до появи доставки): `docker compose up -d --build` застосує нову міграцію й автоматично додасть райони доставки та курʼєрів, не чіпаючи наявні дані. Щоб отримати повний демо-набір з історією доставок для аналітики — `docker compose down -v && docker compose up -d --build` (база створюється заново).

## Запуск для розробки

Потрібні: **Node.js 22+**, **PostgreSQL 16** (або лише БД з Docker: `docker compose up -d db`).

```bash
# 1. Залежності (backend, web, mobile)
npm run install:all

# 2. Налаштування БД
cp backend/.env.example backend/.env      # за потреби змініть DATABASE_URL
#    (для БД з docker compose: postgresql://smart:smart@localhost:5433/smart_restaurant)
npm run db:setup                          # міграції + демо-дані

# 3. Restaurant API + Delivery API + Web одночасно
npm run dev
```
Web: http://localhost:5173 (Vite проксіює `/api` і WebSocket на `:4000`), Restaurant API: http://localhost:4000/api, Delivery API: http://localhost:4100/api.

> Демо-дані можна перегенерувати будь-коли: `npm run db:seed` (очищує таблиці). «Живий» стан залу будується відносно поточного часу.

## Мобільний застосунок

```bash
cd mobile
npm install            # якщо ще не виконано npm run install:all
npx expo start
```
1. Встановіть **Expo Go** на телефон (App Store / Google Play).
2. Телефон і компʼютер — **в одній Wi-Fi мережі**. Відскануйте QR з терміналу.
3. Адреси обох систем визначаються автоматично (IP компʼютера з Metro: Restaurant API — порт 4000, Delivery API — 4100). Якщо потрібно — змініть у застосунку: **Профіль → Підключення**, або задайте `EXPO_PUBLIC_API_URL=http://192.168.x.x:4000` і `EXPO_PUBLIC_DELIVERY_URL=http://192.168.x.x:4100`.
4. Для check-in відскануйте QR столика: **Web → Адміністрування → Столики та QR → QR** (можна прямо з екрана монітора) або роздрукуйте настільні картки всіх столиків кнопкою **«Друк усіх QR»**.

> Android-емулятор: API за адресою `http://10.0.2.2:4000` визначається автоматично. Web-превʼю мобільного: `npx expo start --web`.

## Telegram-бот

Ще один клієнт тих самих систем: меню, кошик, доставка з геолокацією, оплата карткою (sandbox, 3-D Secure) та сповіщення про статус у Telegram. Замовлення з бота одразу зʼявляється на kitchen display, а курʼєр бере його в мобільному застосунку.

```bash
cd telegram-bot
npm install
cp .env.example .env   # BOT_TOKEN від @BotFather
npm start              # або з кореня: npm run bot
```

У Docker разом з усім стеком: `BOT_TOKEN=... docker compose --profile bot up -d --build`. Детальніше — у [telegram-bot/README.md](telegram-bot/README.md).

## Тестові облікові записи

| Роль | Email | Пароль | Де працює |
|---|---|---|---|
| Клієнт | `client@smartrest.ua` | `Client123!` | Mobile, Web |
| Клієнт | `maria@smartrest.ua` | `Client123!` | Mobile, Web |
| Офіціант / хостес | `staff@smartrest.ua` | `Staff123!` | Web → `/staff`, Mobile |
| Офіціант | `waiter@smartrest.ua` | `Staff123!` | Web → `/staff`, Mobile |
| Кухар | `kitchen@smartrest.ua` | `Kitchen123!` | Web → `/kitchen`, Mobile |
| Адміністратор | `admin@smartrest.ua` | `Admin123!` | Web → `/staff`, `/admin/*`, Mobile |
| Курʼєр | `courier@smartrest.ua` | `Courier123!` | Mobile |
| Курʼєр | `courier2@smartrest.ua` | `Courier123!` | Mobile |

На сторінці входу Web і Mobile є кнопки **демо-доступу** для кожної ролі. Мобільний застосунок сам показує інтерфейс своєї ролі (гість / офіціант / кухар / адмін / курʼєр). Обліковий запис один для обох систем: вхід через Restaurant API, той самий токен приймає Delivery API. У Web кожна вкладка браузера має власну сесію: в одній вкладці можна бути гостем, в іншій — офіціантом.

**Тестові картки (sandbox):**

| Картка | Результат |
|---|---|
| `4242 4242 4242 4242` | успішна оплата |
| `5555 5555 5555 4444` | успішна оплата (Mastercard) |
| `4000 0000 0000 3220` | 3-D Secure — код **`123456`** |
| `4000 0000 0000 0002` | відмова банку |
| `4000 0000 0000 9995` | недостатньо коштів |

Будь-який майбутній термін дії (напр. `12/29`), будь-який CVC (`123`).

## Архітектура

```mermaid
flowchart LR
    W[Web · React<br/>гість · зал · кухня · адмін] -- REST + WS --> R[Restaurant API · :4000<br/>бронювання · QR · зал · kitchen display<br/>платежі · рекомендації · аналітика]
    M[Mobile · Expo<br/>гість · курʼєр · зал · кухня · адмін] -- REST + WS --> R
    M -- REST + WS --> D[Delivery API · :4100<br/>зони · адреси · оформлення · оплата<br/>курʼєр · диспетчерська]
    R --> DB[(PostgreSQL<br/>одна база даних)]
    D --> DB
    DB -. LISTEN / NOTIFY .-> R
    DB -. LISTEN / NOTIFY .-> D
```

**Дві системи — одна база даних.** Restaurant API і Delivery API — окремі процеси й Docker-контейнери з власними портами, Socket.IO і Swagger. Спільні в них лише база даних (замовлення доставки — це ті самі `orders` з `type = DELIVERY`, тому кухня бачить їх на своєму екрані) і обліковий запис. Про зміни спільних замовлень системи повідомляють одна одну через PostgreSQL `LISTEN/NOTIFY` — без окремого брокера повідомлень. Клієнти **ніколи** не звертаються до БД напряму. Детальніше — [docs/04-architecture.md](docs/04-architecture.md).

## Бізнес-процес

```mermaid
flowchart LR
    A[Бронювання<br/>PENDING] --> B[Підтвердження<br/>CONFIRMED] --> C[Check-in за QR<br/>CHECKED_IN]
    C --> D[Замовлення<br/>NEW → CONFIRMED] --> E[Кухня<br/>PREPARING] --> F[Готово<br/>READY] --> G[Подано<br/>SERVED] --> H[Оплата<br/>PAID] --> I[Візит завершено<br/>COMPLETED]
```

**Доставка:**

```mermaid
flowchart LR
    N[Оформлення<br/>NEW · очікує оплати] --> C[Оплачено / готівка<br/>CONFIRMED] --> P[Кухня<br/>PREPARING] --> R[Готово<br/>READY] --> D[Курʼєр забрав<br/>DELIVERING] --> F[Вручено<br/>DELIVERED]
```

Правила переходів (хто, коли, за яких умов) — [docs/07-business-logic.md](docs/07-business-logic.md).

## Тестування

```bash
cd backend && npm test        # 118 тестів: модульні + інтеграційні з PostgreSQL + WebSocket (зал і доставка)
npm run test:weekdays         # той самий набір 7 разів — ніби сьогодні кожен день тижня
npm run typecheck             # TypeScript strict для backend, web, mobile
npm run lint                  # ESLint (backend, web, mobile, e2e)
npm run format:check          # Prettier
npm run check                 # усе разом: lint + формат + типи + тести

# E2E у браузері (Playwright): сценарій захисту через UI
npm install && npx playwright install chromium   # один раз
npm run dev                                       # в окремому терміналі
npm run e2e                                       # повний цикл у залі + доставка (Delivery API → kitchen display у Web → курʼєр)
```
Тести API використовують окрему БД `smart_restaurant_test` (див. `backend/.env.test`). E2E працює з демо-БД і прибирає за собою (візит завершується); запускайте в робочі години ресторану (10:00–23:00 за Києвом), іншу адресу можна задати `E2E_BASE_URL=https://localhost:8443` (Delivery API — `E2E_DELIVERY_URL`, типово `http://localhost:4100`). Сценарії та трасування вимог — [docs/09-testing.md](docs/09-testing.md). CI (`.github/workflows/ci.yml`) на кожен push: lint і формат, тести backend для всіх 7 днів тижня, збірки web і mobile, E2E у Playwright проти обох API та сайту.

## Документація курсової

| Розділ | Файл |
|---|---|
| Аналіз предметної області, аналоги | [docs/01-analysis.md](docs/01-analysis.md) |
| Ролі, функціональні / нефункціональні вимоги, матриця функціональності | [docs/02-requirements.md](docs/02-requirements.md) |
| Use Case діаграма та специфікації | [docs/03-use-cases.md](docs/03-use-cases.md) |
| Архітектура, Web ↔ Mobile інтеграція, безпека | [docs/04-architecture.md](docs/04-architecture.md) |
| Логічна модель БД, обмеження, індекси | [docs/05-database.md](docs/05-database.md) |
| Специфікація API (59 + 27 endpoints двох сервісів, згенеровано з коду) | [docs/06-api.md](docs/06-api.md) |
| Стани та бізнес-правила | [docs/07-business-logic.md](docs/07-business-logic.md) |
| ADVANCED / BONUS: алгоритми | [docs/08-advanced.md](docs/08-advanced.md) |
| Тестування | [docs/09-testing.md](docs/09-testing.md) |
| Сценарій захисту | [docs/10-demo-script.md](docs/10-demo-script.md) |
| **Пояснювальна записка** (Word, за методичкою) | [docs/KR_SMART_RESTAURANT.docx](docs/KR_SMART_RESTAURANT.docx) |
| **КТ №1** — аналіз та проєктування (Word) | [docs/KT1_SMART_RESTAURANT.docx](docs/KT1_SMART_RESTAURANT.docx) |
| **КТ №2** — база даних, Backend/API, Web (Word) | [docs/KT2_SMART_RESTAURANT.docx](docs/KT2_SMART_RESTAURANT.docx) |
| **КТ №3** — Mobile, інтеграція, ADVANCED, тестування (Word) | [docs/KT3_SMART_RESTAURANT.docx](docs/KT3_SMART_RESTAURANT.docx) |
| **Презентація** для захисту | [docs/Presentation_SMART_RESTAURANT.pptx](docs/Presentation_SMART_RESTAURANT.pptx) |
| Діаграми (use case, архітектура, ER, стани) і вихідні файли документів | [docs/diagrams](docs/diagrams), [docs/coursework-src](docs/coursework-src) |

## Структура репозиторію

```
smart-restaurant/
├── backend/            Node.js · Express · Prisma · Socket.IO
│   ├── prisma/         schema.prisma, міграції (з CHECK/EXCLUDE/тригером), seed
│   ├── src/modules/    Restaurant API: auth, menu, tables, booking, reservations, orders, payments, recommendations, analytics…
│   ├── src/delivery/   Delivery API (окремий процес, порт 4100): зони, адреси, доставки, курʼєр, диспетчерська
│   ├── src/lib/        router (валідація+RBAC+OpenAPI), stateMachine, realtime, bus (LISTEN/NOTIFY), openapi
│   └── tests/          vitest: модульні та інтеграційні тести обох сервісів
├── web/                React · Vite · Tailwind (гість + персонал + кухня + адмін)
├── mobile/             React Native · Expo (гість + доставка + курʼєр + персонал + кухня + адмін)
├── telegram-bot/       grammY: меню, кошик, доставка, сповіщення про статус у Telegram
├── e2e/                Playwright: повний цикл у залі та доставка
├── docs/               документація курсової + скриншоти
├── docker-compose.yml  db + backend + delivery + web (nginx)
└── .github/workflows/  CI
```

## Примітки

* **Фото страв** завантажуються з Unsplash CDN. Без інтернету інтерфейс показує стилізовані заглушки (градієнт + емодзі категорії), тож вигляд залишається цілісним. Адміністратор може завантажити власні фото (Меню → редагування → «Завантажити фото»).
* **Час** — усі правила бронювання працюють у часовому поясі ресторану `Europe/Kyiv` (змінюється `RESTAURANT_TZ`).
* **Гроші** зберігаються в копійках (integer), як у платіжних системах.
