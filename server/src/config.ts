// Игровые константы и параметры баланса.
// Вынесены отдельно, чтобы легко менять правила игры.

export const START_CASH = 300; // стартовый капитал ларька
export const SHOP_UPGRADE_COST = 800; // расширение ларька до магазина
export const SHOP_UPGRADE_MIN_REVENUE = 1500; // мин. выручка за всё время для расширения
export const NEW_STORE_COST = 2000; // открытие новой точки сети
export const NEW_STORE_CAPITAL = 500; // часть этой суммы — стартовый капитал новой точки

export const EMA_ALPHA = 0.3; // скорость адаптации спроса (0..1, больше = быстрее)
export const PRICE_ELASTICITY = 1.3; // эластичность спроса по цене
export const REF_PRICE_MARKUP = 1.5; // «рекомендованная» цена = закупка × 1.5

export const MAX_SIMULATE_DAYS = 30; // лимит пакетной симуляции за один запрос
