import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from './db';
import {
  GameError,
  buyProduct,
  createRule,
  expand,
  getReconciliation,
  getState,
  resetAdaptation,
  resetGame,
  runDay,
  runDays,
  sellProduct,
  setSalePrice,
  withdraw,
} from './game';

export const router = Router();

// Обертка для асинхронных обработчиков: ошибки попадают в единый обработчик.
const ah = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

const num = (v: unknown): number => Number(v);

// --- состояние игры ---

router.get('/state', ah(async (_req, res) => {
  res.json(await getState());
}));

router.get('/reconciliation', ah(async (_req, res) => {
  res.json(await getReconciliation());
}));

// --- операции игрока ---

router.post('/stores/:id/purchase', ah(async (req, res) => {
  await buyProduct(num(req.params.id), num(req.body.productId), num(req.body.qty));
  res.json(await getState());
}));

router.post('/stores/:id/sell', ah(async (req, res) => {
  await sellProduct(num(req.params.id), num(req.body.productId), num(req.body.qty));
  res.json(await getState());
}));

router.post('/stores/:id/withdraw', ah(async (req, res) => {
  await withdraw(num(req.params.id), num(req.body.amount));
  res.json(await getState());
}));

router.patch('/products/:id', ah(async (req, res) => {
  await setSalePrice(num(req.params.id), num(req.body.salePrice));
  res.json(await getState());
}));

// --- игровое время ---

router.post('/next-day', ah(async (_req, res) => {
  const events = await runDay();
  res.json({ events, state: await getState() });
}));

router.post('/simulate', ah(async (req, res) => {
  const result = await runDays(num(req.body.days));
  res.json({ ...result, state: await getState() });
}));

// --- журнал операций: поиск, фильтрация, пагинация ---

router.get('/operations', ah(async (req, res) => {
  const { storeId, type, q, dayFrom, dayTo } = req.query;
  const limit = Math.min(100, Math.max(1, num(req.query.limit ?? 20)));
  const offset = Math.max(0, num(req.query.offset ?? 0));

  const where = {
    ...(storeId ? { storeId: num(storeId) } : {}),
    ...(type ? { type: String(type) } : {}),
    ...(q ? { OR: [{ note: { contains: String(q) } }, { items: { contains: String(q) } }] } : {}),
    ...(dayFrom ? { day: { gte: num(dayFrom) } } : {}),
    ...(dayTo ? { day: { ...(dayFrom ? { gte: num(dayFrom) } : {}), lte: num(dayTo) } } : {}),
  };

  const [total, operations] = await Promise.all([
    prisma.operation.count({ where }),
    prisma.operation.findMany({ where, orderBy: [{ day: 'desc' }, { id: 'desc' }], take: limit, skip: offset }),
  ]);

  res.json({
    total,
    operations: operations.map((o) => ({ ...o, items: JSON.parse(o.items) })),
  });
}));

// --- автоматизация ---

router.get('/rules', ah(async (_req, res) => {
  res.json(await prisma.automationRule.findMany());
}));

router.post('/rules', ah(async (req, res) => {
  const rule = await createRule(num(req.body.storeId), num(req.body.productId), num(req.body.threshold), num(req.body.orderQty));
  res.status(201).json(rule);
}));

router.patch('/rules/:id', ah(async (req, res) => {
  const rule = await prisma.automationRule.update({ where: { id: num(req.params.id) }, data: req.body });
  res.json(rule);
}));

router.delete('/rules/:id', ah(async (req, res) => {
  await prisma.automationRule.delete({ where: { id: num(req.params.id) } });
  res.status(204).end();
}));

// --- адаптация ---

router.post('/adaptation/reset', ah(async (_req, res) => {
  await resetAdaptation();
  res.json(await getState());
}));

// --- развитие и полный сброс ---

router.post('/expand', ah(async (_req, res) => {
  await expand();
  res.json(await getState());
}));

router.post('/reset', ah(async (_req, res) => {
  await resetGame();
  res.json(await getState());
}));

// Единый обработчик ошибок: игровые ошибки — 400 с понятным текстом, остальное — 500.
export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof GameError) {
    res.status(400).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
}
