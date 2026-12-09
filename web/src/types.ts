export interface Product {
  id: number;
  name: string;
  purchasePrice: number;
  salePrice: number;
  baseDemand: number;
  minStage: string;
}

export interface Stock {
  productId: number;
  qty: number;
}

export interface Store {
  id: number;
  name: string;
  kind: string;
  cash: number;
  stocks: Stock[];
}

export interface Rule {
  id: number;
  storeId: number;
  productId: number;
  threshold: number;
  orderQty: number;
  enabled: boolean;
}

export interface Adaptation {
  productId: number;
  avgDemand: number;
  samples: number;
}

export interface Totals {
  revenue: number;
  purchases: number;
  withdrawn: number;
  expenses: number;
  capital: number;
  profit: number;
}

export interface StageInfo {
  current: string;
  next: string;
  title: string;
  cost: number;
  requirements: { label: string; ok: boolean }[];
  unlocks: string;
  canExpand: boolean;
}

export interface GameData {
  game: { id: number; day: number; stage: string; playerWallet: number };
  stores: Store[];
  products: Product[];
  rules: Rule[];
  adaptation: Adaptation[];
  totals: Totals;
  stageInfo: StageInfo;
}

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

export interface OperationItem {
  productId: number;
  name: string;
  qty: number;
  price: number;
}

export interface Operation {
  id: number;
  day: number;
  storeId: number;
  type: string;
  source: string;
  items: OperationItem[];
  total: number;
  cashAfter: number;
  note: string;
}

export interface Reconciliation {
  stores: {
    storeId: number;
    name: string;
    cash: number;
    expectedCash: number;
    ok: boolean;
    byType: { capital: number; sales: number; purchases: number; withdrawn: number; expenses: number };
  }[];
  wallet: { withdrawnTotal: number; playerWallet: number; ok: boolean };
  allOk: boolean;
}

export const STAGE_LABEL: Record<string, string> = {
  KIOSK: '🛖 Ларёк',
  SHOP: '🏪 Магазин',
  NETWORK: '🏙️ Торговая сеть',
};

export const OP_TYPE_LABEL: Record<string, string> = {
  SALE: 'Продажа',
  PURCHASE: 'Закупка',
  WITHDRAW: 'Снятие',
  EXPENSE: 'Расход',
  CAPITAL: 'Капитал',
};

export const fmt = (n: number): string =>
  n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
