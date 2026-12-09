import { prisma } from './db';
import { ensureSeed, PRODUCT_CATALOG } from './seed';
import {
  EMA_ALPHA,
  MAX_SIMULATE_DAYS,
  NEW_STORE_CAPITAL,
  NEW_STORE_COST,
  PRICE_ELASTICITY,
  REF_PRICE_MARKUP,
  SHOP_UPGRADE_COST,
  SHOP_UPGRADE_MIN_REVENUE,
} from './config';

// ---------- типы ----------

export interface SimEvent {
  type: 'sale' | 'lost_sale' | 'auto_purchase' | 'auto_failed';
  storeId: number;
  productId: number;
  productName: string;
  demand: number;
  sold: number;
  lost: number;
  message: string;
}

export class GameError extends Error {}

const round2 = (n: number): number => Math.round(n * 100) / 100;

// ---------- внутренние помощники ----------

async function getGame() {
  const game = await prisma.gameState.findFirst();
  if (!game) throw new GameError('Игра не инициализирована');
  return game;
}

// Ценовой фактор спроса: цена выше «рекомендованной» (закупка × наценка) → спрос падает,
// ниже → растёт. Отдельно от базы, чтобы можно было выделить скрытый спрос.
function priceFactor(product: { salePrice: number; purchasePrice: number }): number {
  const refPrice = product.purchasePrice * REF_PRICE_MARKUP;
  return Math.min(3, Math.max(0.3, Math.pow(refPrice / product.salePrice, PRICE_ELASTICITY)));
}

// Спрос на товар за день: адаптированная база × ценовой фактор × шум.
// Адаптация (EMA по прошлым дням) влияет только на будущие дни.
function calcDemand(
  product: { salePrice: number; purchasePrice: number; baseDemand: number },
  avgDemand: number,
  hasSamples: boolean,
): { demand: number; factor: number } {
  const base = hasSamples ? avgDemand : product.baseDemand;
  const factor = priceFactor(product);
  const noise = 0.7 + Math.random() * 0.6; // естественный разброс покупателей
  return { demand: Math.max(0, Math.round(base * factor * noise)), factor };
}

// Обновление EMA наблюдаемого спроса (по спросу, а не по продажам —
// спрос не должен «умирать» просто потому, что товар закончился).
async function updateEma(productId: number, demand: number): Promise<void> {
  const param = await prisma.adaptationParam.findUnique({ where: { productId } });
  if (!param || param.samples === 0) {
    await prisma.adaptationParam.upsert({
      where: { productId },
      create: { productId, avgDemand: demand, samples: 1 },
      update: { avgDemand: demand, samples: { increment: 1 } },
    });
  } else {
    await prisma.adaptationParam.update({
      where: { productId },
      data: { avgDemand: round2(param.avgDemand + EMA_ALPHA * (demand - param.avgDemand)), samples: { increment: 1 } },
    });
  }
}

// Автоматизация в конце дня: для каждого включённого правила проверяем остаток
// и при необходимости заказываем товар у поставщика.
async function runAutomation(day: number): Promise<SimEvent[]> {
  const events: SimEvent[] = [];
  const rules = await prisma.automationRule.findMany({ where: { enabled: true } });

  for (const rule of rules) {
    const store = await prisma.store.findUnique({ where: { id: rule.storeId } });
    const product = await prisma.product.findUnique({ where: { id: rule.productId } });
    if (!store || !product) continue;

    const stock = await prisma.stock.findUnique({
      where: { storeId_productId: { storeId: store.id, productId: product.id } },
    });
    const qty = stock?.qty ?? 0;
    if (qty > rule.threshold) continue; // правило не сработало

    const cost = round2(rule.orderQty * product.purchasePrice);
    if (store.cash < cost) {
      // Денег не хватает — заказ НЕ проводится, игрок видит причину в журнале событий.
      events.push({
        type: 'auto_failed', storeId: store.id, productId: product.id, productName: product.name,
        demand: 0, sold: 0, lost: 0,
        message: `Автозаказ «${product.name}» не выполнен: нужно ${cost} ₽, в кассе ${round2(store.cash)} ₽`,
      });
      continue;
    }

    const cashAfter = round2(store.cash - cost);
    await prisma.$transaction([
      prisma.stock.upsert({
        where: { storeId_productId: { storeId: store.id, productId: product.id } },
        create: { storeId: store.id, productId: product.id, qty: rule.orderQty },
        update: { qty: { increment: rule.orderQty } },
      }),
      prisma.store.update({ where: { id: store.id }, data: { cash: cashAfter } }),
      prisma.operation.create({
        data: {
          day, storeId: store.id, type: 'PURCHASE', source: 'auto',
          items: JSON.stringify([{ productId: product.id, name: product.name, qty: rule.orderQty, price: product.purchasePrice }]),
          total: -cost, cashAfter,
          note: `Автозаказ: остаток ${qty} ≤ ${rule.threshold}`,
        },
      }),
    ]);
    events.push({
      type: 'auto_purchase', storeId: store.id, productId: product.id, productName: product.name,
      demand: 0, sold: 0, lost: 0,
      message: `Автозаказ: «${product.name}» +${rule.orderQty} шт. за ${cost} ₽`,
    });
  }
  return events;
}

// ---------- игровые дни ----------

export async function runDay(): Promise<SimEvent[]> {
  const game = await getGame();
  const products = await prisma.product.findMany();
  const stores = await prisma.store.findMany();
  const adaptation = await prisma.adaptationParam.findMany();
  const ema = new Map(adaptation.map((a) => [a.productId, a]));
  const events: SimEvent[] = [];

  for (const store of stores) {
    let cash = store.cash;
    for (const product of products) {
      // Товары уровня SHOP не покупают, пока бизнес не расширен — спроса на них нет.
      if (product.minStage === 'SHOP' && game.stage === 'KIOSK') continue;
      const param = ema.get(product.id);
      const { demand, factor } = calcDemand(product, param?.avgDemand ?? 0, (param?.samples ?? 0) > 0);
      const stock = await prisma.stock.findUnique({
        where: { storeId_productId: { storeId: store.id, productId: product.id } },
      });
      const available = stock?.qty ?? 0;
      const sold = Math.min(demand, available);
      const lost = demand - sold;

      if (sold > 0) {
        const revenue = round2(sold * product.salePrice);
        cash = round2(cash + revenue);
        await prisma.stock.update({
          where: { storeId_productId: { storeId: store.id, productId: product.id } },
          data: { qty: available - sold },
        });
        await prisma.operation.create({
          data: {
            day: game.day, storeId: store.id, type: 'SALE',
            items: JSON.stringify([{ productId: product.id, name: product.name, qty: sold, price: product.salePrice }]),
            total: revenue, cashAfter: cash,
          },
        });
      }
      if (demand > 0) {
        events.push({
          type: sold > 0 ? 'sale' : 'lost_sale',
          storeId: store.id, productId: product.id, productName: product.name,
          demand, sold, lost,
          message: sold > 0
            ? `Продано «${product.name}»: ${sold} шт. (спрос ${demand})`
            : `Нет товара: «${product.name}», спрос ${demand} не закрыт`,
        });
      }
      // В адаптацию пишем СКРЫТЫЙ спрос (без ценового фактора): иначе EMA «догоняет"
      // сама себя и геометрически схлопывается к нулю при factor < 1.
      await updateEma(product.id, factor > 0 ? demand / factor : demand);
    }
    await prisma.store.update({ where: { id: store.id }, data: { cash } });
  }

  events.push(...(await runAutomation(game.day)));
  await prisma.gameState.update({ where: { id: 1 }, data: { day: game.day + 1 } });
  return events;
}

export async function runDays(days: number): Promise<{ fromDay: number; toDay: number; events: SimEvent[] }> {
  if (!Number.isInteger(days) || days < 1 || days > MAX_SIMULATE_DAYS) {
    throw new GameError(`Количество дней — целое от 1 до ${MAX_SIMULATE_DAYS}`);
  }
  const fromDay = (await getGame()).day;
  const events: SimEvent[] = [];
  for (let i = 0; i < days; i++) events.push(...(await runDay()));
  return { fromDay, toDay: fromDay + days - 1, events };
}

// ---------- ручные операции ----------

export async function buyProduct(storeId: number, productId: number, qty: number): Promise<void> {
  if (!Number.isInteger(qty) || qty <= 0) throw new GameError('Количество — целое число больше 0');
  const [store, product, game] = await Promise.all([
    prisma.store.findUnique({ where: { id: storeId } }),
    prisma.product.findUnique({ where: { id: productId } }),
    getGame(),
  ]);
  if (!store) throw new GameError('Магазин не найден');
  if (!product) throw new GameError('Товар не найден');

  const cost = round2(qty * product.purchasePrice);
  if (store.cash < cost) {
    throw new GameError(`Не хватает денег: закупка стоит ${cost} ₽, в кассе ${round2(store.cash)} ₽`);
  }
  const cashAfter = round2(store.cash - cost);
  await prisma.$transaction([
    prisma.stock.upsert({
      where: { storeId_productId: { storeId, productId } },
      create: { storeId, productId, qty },
      update: { qty: { increment: qty } },
    }),
    prisma.store.update({ where: { id: storeId }, data: { cash: cashAfter } }),
    prisma.operation.create({
      data: {
        day: game.day, storeId, type: 'PURCHASE',
        items: JSON.stringify([{ productId, name: product.name, qty, price: product.purchasePrice }]),
        total: -cost, cashAfter,
      },
    }),
  ]);
}

export async function sellProduct(storeId: number, productId: number, qty: number): Promise<void> {
  if (!Number.isInteger(qty) || qty <= 0) throw new GameError('Количество — целое число больше 0');
  const [store, product, game] = await Promise.all([
    prisma.store.findUnique({ where: { id: storeId } }),
    prisma.product.findUnique({ where: { id: productId } }),
    getGame(),
  ]);
  if (!store) throw new GameError('Магазин не найден');
  if (!product) throw new GameError('Товар не найден');

  const stock = await prisma.stock.findUnique({ where: { storeId_productId: { storeId, productId } } });
  const available = stock?.qty ?? 0;
  if (available < qty) {
    // Главное правило учёта: нельзя продать товар, которого нет.
    throw new GameError(`Нельзя продать ${qty} шт.: на остатке только ${available}`);
  }
  const revenue = round2(qty * product.salePrice);
  const cashAfter = round2(store.cash + revenue);
  await prisma.$transaction([
    prisma.stock.update({ where: { storeId_productId: { storeId, productId } }, data: { qty: available - qty } }),
    prisma.store.update({ where: { id: storeId }, data: { cash: cashAfter } }),
    prisma.operation.create({
      data: {
        day: game.day, storeId, type: 'SALE',
        items: JSON.stringify([{ productId, name: product.name, qty, price: product.salePrice }]),
        total: revenue, cashAfter,
      },
    }),
  ]);
}

export async function withdraw(storeId: number, amount: number): Promise<void> {
  if (!(amount > 0)) throw new GameError('Сумма должна быть больше 0');
  const [store, game] = await Promise.all([prisma.store.findUnique({ where: { id: storeId } }), getGame()]);
  if (!store) throw new GameError('Магазин не найден');
  if (store.cash < amount) throw new GameError(`В кассе только ${round2(store.cash)} ₽`);

  const cashAfter = round2(store.cash - amount);
  await prisma.$transaction([
    prisma.store.update({ where: { id: storeId }, data: { cash: cashAfter } }),
    prisma.operation.create({
      data: {
        day: game.day, storeId, type: 'WITHDRAW', items: '[]',
        total: -round2(amount), cashAfter, note: 'Игрок забрал деньги',
      },
    }),
    prisma.gameState.update({ where: { id: 1 }, data: { playerWallet: { increment: round2(amount) } } }),
  ]);
}

export async function setSalePrice(productId: number, salePrice: number): Promise<void> {
  if (!(salePrice > 0)) throw new GameError('Цена должна быть больше 0');
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) throw new GameError('Товар не найден');
  await prisma.product.update({ where: { id: productId }, data: { salePrice: round2(salePrice) } });
}

// ---------- развитие бизнеса ----------

function buildStageInfo(game: { stage: string }, stores: { cash: number }[], revenue: number) {
  if (game.stage === 'KIOSK') {
    const cash = stores[0]?.cash ?? 0;
    const reqRevenue = revenue >= SHOP_UPGRADE_MIN_REVENUE;
    const reqCash = cash >= SHOP_UPGRADE_COST;
    return {
      current: 'KIOSK', next: 'SHOP', title: 'Расширить ларёк до магазина',
      cost: SHOP_UPGRADE_COST,
      requirements: [
        { label: `Выручка за всё время ≥ ${SHOP_UPGRADE_MIN_REVENUE} ₽ (сейчас ${round2(revenue)} ₽)`, ok: reqRevenue },
        { label: `Касса магазина ≥ ${SHOP_UPGRADE_COST} ₽ (сейчас ${round2(cash)} ₽)`, ok: reqCash },
      ],
      unlocks: 'Новые товары: сок и сладости. Стадия «Магазин».',
      canExpand: reqRevenue && reqCash,
    };
  }
  const maxCash = Math.max(0, ...stores.map((s) => s.cash));
  const reqCash = maxCash >= NEW_STORE_COST;
  return {
    current: game.stage, next: 'NETWORK', title: 'Открыть новую точку сети',
    cost: NEW_STORE_COST,
    requirements: [
      { label: `Касса любого магазина ≥ ${NEW_STORE_COST} ₽ (сейчас макс. ${round2(maxCash)} ₽)`, ok: reqCash },
    ],
    unlocks: `Новая точка со своей кассой (${NEW_STORE_CAPITAL} ₽ стартового капитала) и остатками. Две точки = стадия «Сеть».`,
    canExpand: reqCash,
  };
}

export async function expand(): Promise<void> {
  const game = await getGame();
  const stores = await prisma.store.findMany({ orderBy: { id: 'asc' } });

  if (game.stage === 'KIOSK') {
    const store = stores[0];
    const revenue = round2(
      (await prisma.operation.aggregate({ where: { type: 'SALE' }, _sum: { total: true } }))._sum.total ?? 0,
    );
    if (revenue < SHOP_UPGRADE_MIN_REVENUE) {
      throw new GameError(`Нужна выручка за всё время ≥ ${SHOP_UPGRADE_MIN_REVENUE} ₽ (сейчас ${revenue} ₽)`);
    }
    if (store.cash < SHOP_UPGRADE_COST) {
      throw new GameError(`В кассе ${round2(store.cash)} ₽, нужно ${SHOP_UPGRADE_COST} ₽`);
    }
    const cashAfter = round2(store.cash - SHOP_UPGRADE_COST);
    await prisma.$transaction([
      prisma.store.update({ where: { id: store.id }, data: { cash: cashAfter, kind: 'SHOP', name: 'Магазин «У дома»' } }),
      prisma.operation.create({
        data: {
          day: game.day, storeId: store.id, type: 'EXPENSE', items: '[]',
          total: -SHOP_UPGRADE_COST, cashAfter, note: 'Расширение ларька до магазина',
        },
      }),
      prisma.gameState.update({ where: { id: 1 }, data: { stage: 'SHOP' } }),
    ]);
    return;
  }

  if (game.stage === 'SHOP') {
    const payer = stores.reduce((a, b) => (b.cash > a.cash ? b : a));
    if (payer.cash < NEW_STORE_COST) {
      throw new GameError(`Нужно ${NEW_STORE_COST} ₽ в одной кассе (сейчас максимум ${round2(payer.cash)} ₽)`);
    }
    const newName = `Точка №${stores.length + 1}`;
    const payerCashAfter = round2(payer.cash - NEW_STORE_COST);
    const [newStore] = await prisma.$transaction([
      prisma.store.create({ data: { name: newName, kind: 'SHOP', cash: NEW_STORE_CAPITAL } }),
      prisma.store.update({ where: { id: payer.id }, data: { cash: payerCashAfter } }),
      prisma.operation.create({
        data: {
          day: game.day, storeId: payer.id, type: 'EXPENSE', items: '[]',
          total: -NEW_STORE_COST, cashAfter: payerCashAfter,
          note: `Открытие «${newName}» (включая стартовый капитал ${NEW_STORE_CAPITAL} ₽)`,
        },
      }),
      prisma.gameState.update({ where: { id: 1 }, data: { stage: 'NETWORK' } }),
    ]);
    await prisma.operation.create({
      data: {
        day: game.day, storeId: newStore.id, type: 'CAPITAL', items: '[]',
        total: NEW_STORE_CAPITAL, cashAfter: NEW_STORE_CAPITAL,
        note: 'Стартовый капитал точки',
      },
    });
    return;
  }

  throw new GameError('Сеть уже построена — дальше только рост!');
}

// ---------- автоматизация и адаптация ----------

export async function createRule(storeId: number, productId: number, threshold: number, orderQty: number) {
  if (!Number.isInteger(threshold) || threshold < 0) throw new GameError('Порог — целое число ≥ 0');
  if (!Number.isInteger(orderQty) || orderQty <= 0) throw new GameError('Объём заказа — целое число > 0');
  const [store, product] = await Promise.all([
    prisma.store.findUnique({ where: { id: storeId } }),
    prisma.product.findUnique({ where: { id: productId } }),
  ]);
  if (!store || !product) throw new GameError('Магазин или товар не найден');
  return prisma.automationRule.create({ data: { storeId, productId, threshold, orderQty } });
}

export async function resetAdaptation(): Promise<void> {
  // Сброс параметров адаптации: спрос снова считается от базовых значений.
  await prisma.adaptationParam.deleteMany();
}

// ---------- состояние и сверка ----------

export async function getState() {
  const [game, stores, products, rules, adaptation, grouped] = await Promise.all([
    getGame(),
    prisma.store.findMany({ orderBy: { id: 'asc' } }),
    prisma.product.findMany({ orderBy: { id: 'asc' } }),
    prisma.automationRule.findMany(),
    prisma.adaptationParam.findMany(),
    prisma.operation.groupBy({ by: ['type'], _sum: { total: true } }),
  ]);

  const totals = { revenue: 0, purchases: 0, withdrawn: 0, expenses: 0, capital: 0, profit: 0 };
  for (const g of grouped) {
    const sum = round2(g._sum.total ?? 0);
    if (g.type === 'SALE') totals.revenue = sum;
    if (g.type === 'PURCHASE') totals.purchases = -sum;
    if (g.type === 'WITHDRAW') totals.withdrawn = -sum;
    if (g.type === 'EXPENSE') totals.expenses = -sum;
    if (g.type === 'CAPITAL') totals.capital = sum;
  }
  totals.profit = round2(totals.revenue - totals.purchases - totals.expenses);

  const stocks = await prisma.stock.findMany();
  const stockMap = new Map(stocks.map((s) => [`${s.storeId}:${s.productId}`, s.qty]));

  return {
    game,
    stores: stores.map((s) => ({
      ...s,
      stocks: products.map((p) => ({ productId: p.id, qty: stockMap.get(`${s.id}:${p.id}`) ?? 0 })),
    })),
    products,
    rules,
    adaptation,
    totals,
    stageInfo: buildStageInfo(game, stores, totals.revenue),
  };
}

// Сверка итогов: касса каждого магазина должна сходиться с суммой его операций,
// а кошелёк игрока — с суммой снятий.
export async function getReconciliation() {
  const [game, stores, walletSum] = await Promise.all([
    getGame(),
    prisma.store.findMany(),
    prisma.operation.aggregate({ where: { type: 'WITHDRAW' }, _sum: { total: true } }),
  ]);

  const storesCheck = [];
  for (const store of stores) {
    const grouped = await prisma.operation.groupBy({
      where: { storeId: store.id },
      by: ['type'],
      _sum: { total: true },
    });
    const sum = (type: string) => round2(grouped.find((g) => g.type === type)?._sum.total ?? 0);
    const expectedCash = round2(sum('CAPITAL') + sum('SALE') + sum('PURCHASE') + sum('WITHDRAW') + sum('EXPENSE'));
    storesCheck.push({
      storeId: store.id,
      name: store.name,
      cash: round2(store.cash),
      expectedCash,
      ok: Math.abs(expectedCash - store.cash) < 0.01,
      byType: { capital: sum('CAPITAL'), sales: sum('SALE'), purchases: -sum('PURCHASE'), withdrawn: -sum('WITHDRAW'), expenses: -sum('EXPENSE') },
    });
  }

  const withdrawnTotal = round2(-(walletSum._sum.total ?? 0));
  return {
    stores: storesCheck,
    wallet: { withdrawnTotal, playerWallet: round2(game.playerWallet), ok: Math.abs(withdrawnTotal - game.playerWallet) < 0.01 },
    allOk: storesCheck.every((s) => s.ok) && Math.abs(withdrawnTotal - game.playerWallet) < 0.01,
  };
}

export async function resetGame(): Promise<void> {
  await prisma.$transaction([
    prisma.operation.deleteMany(),
    prisma.stock.deleteMany(),
    prisma.automationRule.deleteMany(),
    prisma.adaptationParam.deleteMany(),
    prisma.product.deleteMany(),
    prisma.store.deleteMany(),
    prisma.gameState.deleteMany(),
  ]);
  await ensureSeed();
}

export { PRODUCT_CATALOG };
