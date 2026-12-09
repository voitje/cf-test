import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { GameData, SimEvent } from './types';
import Header from './components/Header';
import GameTab from './components/GameTab';
import ProductsTab from './components/ProductsTab';
import JournalTab from './components/JournalTab';
import AutomationTab from './components/AutomationTab';

interface Toast {
  id: number;
  text: string;
  isError: boolean;
}

let toastId = 0;

type Tab = 'game' | 'products' | 'journal' | 'automation';

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace('#', '');
  return ['game', 'products', 'journal', 'automation'].includes(h) ? (h as Tab) : 'game';
};

export default function App() {
  const [data, setData] = useState<GameData | null>(null);
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [loading, setLoading] = useState(true);

  const toast = useCallback((text: string, isError = false) => {
    const id = ++toastId;
    setToasts((t) => [...t, { id, text, isError }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setData(await api.getState());
    } catch (e) {
      toast((e as Error).message, true);
    }
  }, [toast]);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  // Единая обёртка для всех действий: ловим ошибки API и показываем тост.
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        await refresh();
      } catch (e) {
        toast((e as Error).message, true);
      }
    },
    [refresh, toast],
  );

  const setTab = (t: Tab) => {
    window.location.hash = t;
    setTabState(t);
  };

  if (loading) return <div className="loading">Загружаем игру…</div>;
  if (!data) return <div className="loading">Не удалось загрузить состояние. Сервер запущен?</div>;

  return (
    <div className="app">
      <Header
        data={data}
        onNextDay={() =>
          act(async () => {
            const r = await api.nextDay();
            setEvents(r.events);
          })
        }
        onSimulate={(days) =>
          act(async () => {
            const r = await api.simulate(days);
            setEvents(r.events);
          })
        }
      />

      <nav className="tabs">
        {(
          [
            ['game', '🎮 Игра'],
            ['products', '📦 Товары'],
            ['journal', '📒 Журнал'],
            ['automation', '⚙️ Автоматизация'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} className={tab === key ? 'tab active' : 'tab'} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      <main>
        {tab === 'game' && (
          <GameTab data={data} events={events} onAct={act} onRefresh={refresh} />
        )}
        {tab === 'products' && <ProductsTab data={data} onAct={act} />}
        {tab === 'journal' && <JournalTab data={data} />}
        {tab === 'automation' && (
          <AutomationTab data={data} onAct={act} onRefresh={refresh} toast={toast} />
        )}
      </main>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={t.isError ? 'toast error' : 'toast'}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
