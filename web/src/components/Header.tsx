import { useState } from 'react';
import { GameData, STAGE_LABEL, fmt } from '../types';

interface Props {
  data: GameData;
  onNextDay: () => void;
  onSimulate: (days: number) => void;
}

export default function Header({ data, onNextDay, onSimulate }: Props) {
  const [days, setDays] = useState(7);

  return (
    <header className="header">
      <div className="header-title">
        <h1>От ларька до торговой сети</h1>
        <span className="badge stage">{STAGE_LABEL[data.game.stage]}</span>
      </div>
      <div className="header-stats">
        <div className="stat">
          <span className="stat-label">Игровой день</span>
          <span className="stat-value">📅 {data.game.day}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Кошелёк игрока</span>
          <span className="stat-value">👛 {fmt(data.game.playerWallet)} ₽</span>
        </div>
        <div className="time-controls">
          <button className="btn primary" onClick={onNextDay}>
            Следующий день ⏭
          </button>
          <span className="simulate">
            <input
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
            <button className="btn" onClick={() => onSimulate(days)}>
              ▶ Сыграть дней
            </button>
          </span>
        </div>
      </div>
    </header>
  );
}
