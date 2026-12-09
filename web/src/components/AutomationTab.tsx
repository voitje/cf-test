import { useState } from 'react';
import { api } from '../api';
import { GameData, fmt } from '../types';

interface Props {
  data: GameData;
  onAct: (fn: () => Promise<unknown>) => Promise<void>;
  onRefresh: () => Promise<void>;
  toast: (text: string, isError?: boolean) => void;
}

export default function AutomationTab({ data, onAct, onRefresh, toast }: Props) {
  const [newRule, setNewRule] = useState({ storeId: data.stores[0]?.id ?? 1, productId: data.products[0]?.id ?? 1, threshold: 5, orderQty: 10 });
  const [confirmReset, setConfirmReset] = useState(false);

  const productName = (id: number) => data.products.find((p) => p.id === id)?.name ?? id;
  const storeName = (id: number) => data.stores.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="automation-tab">
      <section>
        <h2>🤖 Правила автоматизации</h2>
        <p className="muted">
          Правило срабатывает в конце игрового дня: если остаток ≤ порога — магазин сам заказывает
          товар у поставщика. Если денег не хватает, заказ не проводится, а причина появляется в
          «Событиях дня» на вкладке «Игра».
        </p>

        {data.rules.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Магазин</th><th>Товар</th><th>Порог</th><th>Заказ</th><th>Вкл.</th><th></th></tr>
              </thead>
              <tbody>
                {data.rules.map((r) => (
                  <tr key={r.id}>
                    <td>{storeName(r.storeId)}</td>
                    <td>{productName(r.productId)}</td>
                    <td>≤ {r.threshold} шт.</td>
                    <td>{r.orderQty} шт.</td>
                    <td>
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) => onAct(() => api.toggleRule(r.id, e.target.checked))}
                      />
                    </td>
                    <td>
                      <button className="btn small danger" onClick={() => onAct(() => api.deleteRule(r.id))}>
                        Удалить
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rule-form">
          <h3>Новое правило</h3>
          <label>
            Магазин
            <select value={newRule.storeId} onChange={(e) => setNewRule({ ...newRule, storeId: Number(e.target.value) })}>
              {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label>
            Товар
            <select value={newRule.productId} onChange={(e) => setNewRule({ ...newRule, productId: Number(e.target.value) })}>
              {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>
            Порог (шт.)
            <input type="number" min={0} value={newRule.threshold}
              onChange={(e) => setNewRule({ ...newRule, threshold: Number(e.target.value) })} />
          </label>
          <label>
            Заказ (шт.)
            <input type="number" min={1} value={newRule.orderQty}
              onChange={(e) => setNewRule({ ...newRule, orderQty: Number(e.target.value) })} />
          </label>
          <button
            className="btn primary"
            onClick={() =>
              onAct(() =>
                api
                  .createRule(newRule.storeId, newRule.productId, newRule.threshold, newRule.orderQty)
                  .then(() => undefined),
              )
            }
          >
            Добавить правило
          </button>
        </div>
      </section>

      <section>
        <h2>📊 Адаптация спроса</h2>
        <p className="muted">
          Система запоминает фактический спрос по каждому товару (EMA, α = 0.3) и использует его для
          прогноза будущих дней. Прошедшие операции не пересчитываются — адаптация влияет только на
          будущее. Параметры хранятся в базе и переживают перезапуск.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Товар</th><th>Базовый спрос</th><th>Адаптированный</th><th>Дней наблюдений</th></tr>
            </thead>
            <tbody>
              {data.products.map((p) => {
                const a = data.adaptation.find((x) => x.productId === p.id);
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>~{p.baseDemand}/день</td>
                    <td>{a && a.samples > 0 ? <b className="positive">{a.avgDemand.toFixed(2)}/день</b> : <span className="muted">нет данных</span>}</td>
                    <td>{a?.samples ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          className="btn"
          onClick={() => onAct(() => api.resetAdaptation().then(() => undefined))}
        >
          ↺ Сбросить адаптацию (вернуть базовый спрос)
        </button>
      </section>

      <section className="danger-zone">
        <h2>⚠️ Опасная зона</h2>
        {!confirmReset ? (
          <button className="btn danger" onClick={() => setConfirmReset(true)}>
            Сбросить всю игру
          </button>
        ) : (
          <span>
            <span className="muted">Точно? Все операции, деньги и параметры удалятся. </span>
            <button
              className="btn danger"
              onClick={() =>
                onAct(async () => {
                  await api.resetGame();
                  toast('Игра сброшена. Начинаем заново!');
                  setConfirmReset(false);
                })
              }
            >
              Да, сбросить
            </button>
            <button className="btn" onClick={() => setConfirmReset(false)}>Отмена</button>
          </span>
        )}
      </section>
    </div>
  );
}
