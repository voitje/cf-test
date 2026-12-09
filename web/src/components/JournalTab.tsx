import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { GameData, OP_TYPE_LABEL, Operation, Reconciliation, fmt } from '../types';

const PAGE_SIZE = 20;

interface Props {
  data: GameData;
}

export default function JournalTab({ data }: Props) {
  const [filters, setFilters] = useState({ storeId: '', type: '', q: '' });
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{ total: number; operations: Operation[] } | null>(null);
  const [recon, setRecon] = useState<Reconciliation | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setResult(
        await api.getOperations({
          ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')),
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const loadRecon = async () => {
    try {
      setRecon(await api.getReconciliation());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <div className="toolbar">
        <select
          value={filters.storeId}
          onChange={(e) => { setPage(0); setFilters({ ...filters, storeId: e.target.value }); }}
        >
          <option value="">Все магазины</option>
          {data.stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          value={filters.type}
          onChange={(e) => { setPage(0); setFilters({ ...filters, type: e.target.value }); }}
        >
          <option value="">Все операции</option>
          {Object.entries(OP_TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <input
          type="search"
          placeholder="🔍 Поиск по заметке/составу…"
          value={filters.q}
          onChange={(e) => { setPage(0); setFilters({ ...filters, q: e.target.value }); }}
        />
        <span className="muted">найдено: {result?.total ?? '…'}</span>
      </div>

      {error && <p className="negative">{error}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>День</th>
              <th>Магазин</th>
              <th>Тип</th>
              <th>Состав</th>
              <th>Сумма</th>
              <th>Касса после</th>
              <th>Заметка</th>
            </tr>
          </thead>
          <tbody>
            {(result?.operations ?? []).map((o) => (
              <tr key={o.id}>
                <td>{o.day}</td>
                <td>{data.stores.find((s) => s.id === o.storeId)?.name ?? o.storeId}</td>
                <td>
                  <span className={`badge op-${o.type}`}>{OP_TYPE_LABEL[o.type] ?? o.type}</span>
                  {o.source === 'auto' && <span className="badge auto" title="Сработала автоматизация">🤖 авто</span>}
                </td>
                <td>
                  {o.items.map((it, i) => (
                    <div key={i}>{it.name} × {it.qty} @ {fmt(it.price)} ₽</div>
                  ))}
                </td>
                <td className={o.total >= 0 ? 'positive' : 'negative'}>
                  {o.total >= 0 ? '+' : '−'}{fmt(Math.abs(o.total))} ₽
                </td>
                <td>{fmt(o.cashAfter)} ₽</td>
                <td className="muted">{o.note}</td>
              </tr>
            ))}
            {result && result.operations.length === 0 && (
              <tr><td colSpan={7} className="muted">Операций не найдено</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>← Назад</button>
        <span>страница {page + 1} / {pages}</span>
        <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Вперёд →</button>
      </div>

      <section className="reconciliation">
        <h2>Сверка итогов</h2>
        <p className="muted">
          Касса каждого магазина должна сходиться с журналом: капитал + продажи − закупки − снятия − расходы.
          Кошелёк игрока = сумме снятий.
        </p>
        {!recon && <button className="btn" onClick={loadRecon}>Проверить сверку</button>}
        {recon && (
          <div className="recon-grid">
            {recon.stores.map((s) => (
              <div key={s.storeId} className="recon-card">
                <h3>{s.name}</h3>
                <ul>
                  <li>Капитал: {fmt(s.byType.capital)} ₽</li>
                  <li>Продажи: +{fmt(s.byType.sales)} ₽</li>
                  <li>Закупки: −{fmt(s.byType.purchases)} ₽</li>
                  <li>Снято игроком: −{fmt(s.byType.withdrawn)} ₽</li>
                  <li>Расходы: −{fmt(s.byType.expenses)} ₽</li>
                </ul>
                <p>
                  По журналу: <b>{fmt(s.expectedCash)} ₽</b> · в кассе: <b>{fmt(s.cash)} ₽</b>{' '}
                  {s.ok ? '✅ сходится' : '❌ не сходится'}
                </p>
              </div>
            ))}
            <div className="recon-card">
              <h3>Кошелёк игрока</h3>
              <p>
                Снято за всё время: <b>{fmt(recon.wallet.withdrawnTotal)} ₽</b> · на кошельке:{' '}
                <b>{fmt(recon.wallet.playerWallet)} ₽</b> {recon.wallet.ok ? '✅ сходится' : '❌ не сходится'}
              </p>
              <p>{recon.allOk ? '🎉 Все итоги сходятся.' : '⚠️ Есть расхождения!'}</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
