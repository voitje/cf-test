import { prisma } from './db';
import { START_CASH } from './config';

// Начальный каталог товара. minStage: SHOP — товар появляется только после расширения.
export const PRODUCT_CATALOG = [
  { name: 'Вода', purchasePrice: 0.8, salePrice: 1.5, baseDemand: 8, minStage: 'KIOSK' },
  { name: 'Кофе', purchasePrice: 1.2, salePrice: 2.5, baseDemand: 6, minStage: 'KIOSK' },
  { name: 'Чай', purchasePrice: 1.0, salePrice: 2.0, baseDemand: 5, minStage: 'KIOSK' },
  { name: 'Сэндвич', purchasePrice: 2.0, salePrice: 4.5, baseDemand: 4, minStage: 'KIOSK' },
  { name: 'Сок', purchasePrice: 1.5, salePrice: 3.0, baseDemand: 5, minStage: 'SHOP' },
  { name: 'Сладости', purchasePrice: 1.1, salePrice: 2.4, baseDemand: 6, minStage: 'SHOP' },
];

// Создаёт стартовые данные, если база пустая. Вызывается при старте сервера.
export async function ensureSeed(): Promise<void> {
  const existing = await prisma.gameState.findFirst();
  if (existing) return;

  const kiosk = await prisma.store.create({
    data: { name: 'Ларёк у метро', kind: 'KIOSK', cash: START_CASH },
  });
  await prisma.product.createMany({ data: PRODUCT_CATALOG });
  await prisma.gameState.create({ data: { id: 1, day: 1, stage: 'KIOSK', playerWallet: 0 } });

  // Стартовый капитал — тоже операция: без неё итоги журнала не сойдутся с кассой.
  await prisma.operation.create({
    data: {
      day: 0,
      storeId: kiosk.id,
      type: 'CAPITAL',
      items: '[]',
      total: START_CASH,
      cashAfter: START_CASH,
      note: 'Стартовый капитал',
    },
  });
}
