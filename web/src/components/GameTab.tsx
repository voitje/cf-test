import { useState } from 'react';
import { api } from '../api';
import { GameData, SimEvent, STAGE_LABEL, fmt } from '../types';

interface Props {
  data: GameData;
  events: SimEvent[];
  onAct: (fn: () => Promise<unknown>) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export default function GameTab({ data, events, onAct, onRefresh }: Props) {
  const [withdrawAmounts, setWithdrawAmounts] = useState<Record<number, string>>({});
  const t = data.totals;

  return (
    <div className="game-tab">
      <section className="kpis">
        <div className="kpi">
          <span>💰 Выручка</span>
          <b>{fmt(t.revenue)} ₽</b>
        </div>
        <div className="kpi">
          <span>🚚 Закупки</span>
          <b>−{fmt(t.purchases)} ₽</b>
        </div>
        <div className="kpi">
          <span>🏗️ Расходы на развитие</span>
          <b>−{fmt(t.expenses)} ₽</b>
        </div>
        <div className="kpi profit">
          <span>📈 Прибыль (выручка − закупки − расходы)</span>
          <b className={t.profit >= 0 ? 'positive' : 'negative'}>{fmt(t.profit)} ₽</b>
        </div>
      </section>

      <section>
        <h2>Торговые точки</h2>
        <div className="stores">
          {data.stores.map((s) => (
            <div key={s.id} className="store-card">
              <div className="store-head">
                <h3>{s.name}</h3>
                <span className="badge">{STAGE_LABEL[s.kind]}</span>
              </div>
              <div className="store-cash">Касса: <b>{fmt(s.cash)} ₽</b></div>
              <div className="store-stock">
                {s.stocks
                  .filter((st) => st.qty > 0)
                  .map((st) => {
                    const p = data.products.find((x) => x.id === st.productId);
                    return (
                      <span key={st.productId} className="chip">
                        {p?.name}: {st.qty}
                      </span>
                    );
                  })}
                {s.stocks.every((st) => st.qty === 0) && <span className="muted">пусто — закупитесь!</span>}
              </div>
              <div className="withdraw">
                <input
                  type="number"
                  min={0}
                  placeholder="Сумма"
                  value={withdrawAmounts[s.id] ?? ''}
                  onChange={(e) => setWithdrawAmounts({ ...withdrawAmounts, [s.id]: e.target.value })}
                />
                <button
                  className="btn"
                  onClick={() =>
                    onAct(async () => {
                      await api.withdraw(s.id, Number(withdrawAmounts[s.id]));
                      setWithdrawAmounts({ ...withdrawAmounts, [s.id]: '' });
                    })
                  }
                >
                  Забрать себе 👛
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="stage-panel">
        <h2>Развитие бизнеса</h2>
        <div className="stage-card">
          <h3>{data.stageInfo.title} — {fmt(data.stageInfo.cost)} ₽</h3>
          <ul className="requirements">
            {data.stageInfo.requirements.map((r, i) => (
              <li key={i} className={r.ok ? 'ok' : 'fail'}>
                {r.ok ? '✅' : '⬜'} {r.label}
              </li>
            ))}
          </ul>
          <p className="muted">Откроется: {data.stageInfo.unlocks}</p>
          <button
            className="btn primary big"
            disabled={!data.stageInfo.canExpand}
            onClick={() => onAct(api.expand)}
          >
            {data.stageInfo.title}
          </button>
        </div>
      </section>

      <section>
        <h2>События дня</h2>
        <p className="muted">Здесь появляются итоги «Следующего дня» и пакетной симуляции.</p>
        {events.length === 0 && <p className="muted">Пока событий нет — нажмите «Следующий день».</p>}
        <ul className="events">
          {events.slice(0, 60).map((e, i) => (
            <li key={i} className={`event ${e.type}`}>
              {e.type === 'auto_purchase' && '🤖 '}
              {e.type === 'auto_failed' && '⚠️ '}
              {e.type === 'lost_sale' && '😞 '}
              {e.message}
            </li>
          ))}
          {events.length > 60 && <li className="muted">… и ещё {events.length - 60}</li>}
        </ul>
        {events.length > 0 && (
          <button className="btn" onClick={onRefresh}>Обновить панель</button>
        )}
      </section>
    </div>
  );
}
