import { useMemo, useState } from 'react';
import { api } from '../api';
import { GameData, Product, Store, fmt } from '../types';

interface Props {
  data: GameData;
  onAct: (fn: () => Promise<unknown>) => Promise<void>;
}

// Строка таблицы товаров: остаток, цены, прогноз спроса и быстрые действия.
function ProductRow({
  store,
  product,
  adaptedAvg,
  samples,
  onAct,
}: {
  store: Store;
  product: Product;
  adaptedAvg: number | null;
  samples: number;
  onAct: Props['onAct'];
}) {
  const [qty, setQty] = useState(10);
  const [price, setPrice] = useState(String(product.salePrice));
  const qtyInStore = store.stocks.find((s) => s.productId === product.id)?.qty ?? 0;
  const hasAdaptation = adaptedAvg !== null && samples > 0;

  return (
    <tr>
      <td>{product.name}</td>
      <td className={qtyInStore === 0 ? 'negative' : ''}>{qtyInStore} шт.</td>
      <td>{fmt(product.purchasePrice)} ₽</td>
      <td>
        <span className="price-edit">
          <input type="number" step="0.1" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          <button
            className="btn small"
            onClick={() => onAct(() => api.setSalePrice(product.id, Number(price)))}
          >
            ✓
          </button>
        </span>
      </td>
      <td title={hasAdaptation ? `EMA по ${samples} дням наблюдений` : 'Базовый спрос (нет данных)'}>
        {hasAdaptation ? (
          <span className="positive">📊 {adaptedAvg.toFixed(1)}/день</span>
        ) : (
          <span className="muted">~{product.baseDemand}/день</span>
        )}
      </td>
      <td className="actions">
        <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        <button className="btn small" onClick={() => onAct(() => api.purchase(store.id, product.id, qty))}>
          Закупить
        </button>
        <button className="btn small" onClick={() => onAct(() => api.sell(store.id, product.id, qty))}>
          Продать
        </button>
      </td>
    </tr>
  );
}

export default function ProductsTab({ data, onAct }: Props) {
  const [storeId, setStoreId] = useState(data.stores[0]?.id ?? 1);
  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);

  const store = data.stores.find((s) => s.id === storeId) ?? data.stores[0];
  const adaptationMap = new Map(data.adaptation.map((a) => [a.productId, a]));

  const visible = useMemo(() => {
    const lowStock = new Set(
      store.stocks.filter((s) => s.qty < 5).map((s) => s.productId),
    );
    return data.products.filter(
      (p) =>
        p.name.toLowerCase().includes(search.toLowerCase()) && (!onlyLow || lowStock.has(p.id)),
    );
  }, [data.products, store, search, onlyLow]);

  return (
    <div>
      <div className="toolbar">
        <span className="store-switch">
          {data.stores.map((s) => (
            <button
              key={s.id}
              className={s.id === store.id ? 'btn small active-store' : 'btn small'}
              onClick={() => setStoreId(s.id)}
            >
              {s.name}
            </button>
          ))}
        </span>
        <input
          type="search"
          placeholder="🔍 Поиск товара…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="check">
          <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
          только низкий остаток (&lt;5)
        </label>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Товар</th>
              <th>Остаток</th>
              <th>Закупка</th>
              <th>Цена продажи</th>
              <th>Спрос</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
              const a = adaptationMap.get(p.id);
              return (
                <ProductRow
                  key={p.id}
                  store={store}
                  product={p}
                  adaptedAvg={a?.avgDemand ?? null}
                  samples={a?.samples ?? 0}
                  onAct={onAct}
                />
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">Ничего не найдено</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="muted">
        💡 Спрос адаптируется к вашим данным: EMA по наблюдениям. Цена выше рекомендованной
        (закупка × 1.5) снижает спрос — проверьте на вкладке «Автоматизация».
      </p>
    </div>
  );
}
