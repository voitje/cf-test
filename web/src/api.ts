import { GameData, Operation, Reconciliation, SimEvent } from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Ошибка ${res.status}`);
  return body as T;
}

export const api = {
  getState: () => request<GameData>('/api/state'),

  purchase: (storeId: number, productId: number, qty: number) =>
    request<GameData>(`/api/stores/${storeId}/purchase`, { method: 'POST', body: JSON.stringify({ productId, qty }) }),

  sell: (storeId: number, productId: number, qty: number) =>
    request<GameData>(`/api/stores/${storeId}/sell`, { method: 'POST', body: JSON.stringify({ productId, qty }) }),

  withdraw: (storeId: number, amount: number) =>
    request<GameData>(`/api/stores/${storeId}/withdraw`, { method: 'POST', body: JSON.stringify({ amount }) }),

  setSalePrice: (productId: number, salePrice: number) =>
    request<GameData>(`/api/products/${productId}`, { method: 'PATCH', body: JSON.stringify({ salePrice }) }),

  nextDay: () => request<{ events: SimEvent[]; state: GameData }>('/api/next-day', { method: 'POST' }),

  simulate: (days: number) =>
    request<{ fromDay: number; toDay: number; events: SimEvent[]; state: GameData }>('/api/simulate', {
      method: 'POST',
      body: JSON.stringify({ days }),
    }),

  getOperations: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    return request<{ total: number; operations: Operation[] }>(`/api/operations?${qs}`);
  },

  createRule: (storeId: number, productId: number, threshold: number, orderQty: number) =>
    request('/api/rules', { method: 'POST', body: JSON.stringify({ storeId, productId, threshold, orderQty }) }),

  toggleRule: (id: number, enabled: boolean) =>
    request(`/api/rules/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),

  deleteRule: (id: number) => request(`/api/rules/${id}`, { method: 'DELETE' }),

  resetAdaptation: () => request<GameData>('/api/adaptation/reset', { method: 'POST' }),

  expand: () => request<GameData>('/api/expand', { method: 'POST' }),

  resetGame: () => request<GameData>('/api/reset', { method: 'POST' }),

  getReconciliation: () => request<Reconciliation>('/api/reconciliation'),
};
