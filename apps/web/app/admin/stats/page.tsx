'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { canAccess, firstAllowedPath } from '@/lib/permissions';

type Stats = {
  period: string;
  from: string | null;
  to: string;
  summary: {
    operations: number;
    totalAmount: string;
    ticketsCount: number;
    ticketsAmount: string;
    extensionsCount: number;
    extensionsAmount: string;
    averageCheck: string;
    cashAmount: string;
    cardAmount: string;
    transferAmount: string;
    otherAmount: string;
  };
  visits: {
    opened: number;
    active: number;
    expired: number;
    completed: number;
  };
  cards: {
    unique: number;
    reused: number;
    top: Array<{ cardUid: string; useCount: number }>;
  };
  daily: Array<{ date: string; count: number; amount: string }>;
  topTariffs: Array<{ name: string; tickets: number; amount: string }>;
  topEmployees: Array<{ name: string; operations: number; amount: string }>;
};

const periods = [
  { value: 'today', label: 'Сегодня' },
  { value: 'week', label: '7 дней' },
  { value: 'month', label: '30 дней' },
  { value: 'all', label: 'Всё время' },
] as const;

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function csvRow(cells: Array<string | number | null | undefined>) {
  return cells.map((cell) => csvEscape(String(cell ?? ''))).join(',');
}

function BarList({
  items,
  valueKey,
  labelKey,
  formatValue,
}: {
  items: Array<Record<string, string | number>>;
  valueKey: string;
  labelKey: string;
  formatValue: (value: string | number) => string;
}) {
  const max = Math.max(1, ...items.map((item) => Number(item[valueKey]) || 0));
  if (items.length === 0) return <p className="muted">Пока нет данных</p>;
  return (
    <div className="stat-bars">
      {items.map((item) => {
        const value = Number(item[valueKey]) || 0;
        const width = Math.max(4, Math.round((value / max) * 100));
        return (
          <div className="stat-bar-row" key={String(item[labelKey])}>
            <div className="stat-bar-label">
              <strong>{item[labelKey]}</strong>
              <span>{formatValue(item[valueKey])}</span>
            </div>
            <div className="stat-bar-track">
              <div className="stat-bar-fill" style={{ width: `${width}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function StatsPage() {
  const router = useRouter();
  const user = getUser();
  const canReset = canAccess(user, 'ACCOUNTING_RESET');
  const [period, setPeriod] = useState('week');
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    const result = await api<Stats>(`/api/stats?period=${period}`);
    setData(result);
  }, [period]);

  useEffect(() => {
    if (!canAccess(user, 'ACCOUNTING')) {
      router.replace(firstAllowedPath(user));
      return;
    }
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, [load, router, user]);

  async function resetStats() {
    const confirmed = window.confirm(
      'Сбросить статистику?\n\nБудут удалены все продажи, билеты и продления. Статистика и бухгалтерия обнулятся. Это нельзя отменить.',
    );
    if (!confirmed) return;
    const typed = window.prompt('Для подтверждения введите: СБРОС');
    if (typed?.trim().toUpperCase() !== 'СБРОС') {
      setError('Сброс отменён');
      return;
    }
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ ok: boolean; deleted: { sales: number; visits: number; extensions: number } }>(
        '/api/accounting/reset',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setNotice(
        `Статистика очищена: продаж ${result.deleted.sales}, билетов ${result.deleted.visits}, продлений ${result.deleted.extensions}`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сбросить');
    } finally {
      setResetting(false);
    }
  }

  const dailyBars = useMemo(() => {
    if (!data?.daily.length) return [];
    const max = Math.max(1, ...data.daily.map((item) => Number(item.amount) || 0));
    return data.daily.map((item) => ({
      ...item,
      height: Math.max(6, Math.round((Number(item.amount) / max) * 140)),
      label: item.date.slice(5),
    }));
  }, [data]);

  const periodLabel = periods.find((item) => item.value === period)?.label ?? period;

  function downloadTable() {
    if (!data) return;
    const lines: string[] = [];

    lines.push(csvRow(['Раздел', 'Показатель', 'Значение']));
    lines.push(csvRow(['Период', periodLabel, '']));
    lines.push(csvRow(['Сводка', 'Выручка', data.summary.totalAmount]));
    lines.push(csvRow(['Сводка', 'Операций', data.summary.operations]));
    lines.push(csvRow(['Сводка', 'Билеты', data.summary.ticketsCount]));
    lines.push(csvRow(['Сводка', 'Сумма билетов', data.summary.ticketsAmount]));
    lines.push(csvRow(['Сводка', 'Продления', data.summary.extensionsCount]));
    lines.push(csvRow(['Сводка', 'Сумма продлений', data.summary.extensionsAmount]));
    lines.push(csvRow(['Сводка', 'Средний чек', data.summary.averageCheck]));
    lines.push(csvRow(['Сводка', 'Наличные', data.summary.cashAmount]));
    lines.push(csvRow(['Сводка', 'Карта', data.summary.cardAmount]));
    lines.push(csvRow(['Сводка', 'Перевод', data.summary.transferAmount]));
    lines.push(csvRow(['Сводка', 'Другое', data.summary.otherAmount]));
    lines.push(csvRow(['Визиты', 'Открыто за период', data.visits.opened]));
    lines.push(csvRow(['Визиты', 'Активны сейчас', data.visits.active]));
    lines.push(csvRow(['Визиты', 'Истекли сейчас', data.visits.expired]));
    lines.push(csvRow(['Визиты', 'Закрыты', data.visits.completed]));
    lines.push(csvRow(['Карты', 'Уникальных', data.cards.unique]));
    lines.push(csvRow(['Карты', 'Повторных', data.cards.reused]));

    lines.push('');
    lines.push(csvRow(['Выручка по дням', 'Дата', 'Операций', 'Сумма']));
    if (data.daily.length === 0) {
      lines.push(csvRow(['Выручка по дням', 'нет данных', '', '']));
    } else {
      for (const day of data.daily) {
        lines.push(csvRow(['Выручка по дням', day.date, day.count, day.amount]));
      }
    }

    lines.push('');
    lines.push(csvRow(['Тарифы', 'Название', 'Билетов', 'Сумма']));
    if (data.topTariffs.length === 0) {
      lines.push(csvRow(['Тарифы', 'нет данных', '', '']));
    } else {
      for (const tariff of data.topTariffs) {
        lines.push(csvRow(['Тарифы', tariff.name, tariff.tickets, tariff.amount]));
      }
    }

    lines.push('');
    lines.push(csvRow(['Сотрудники', 'Имя', 'Операций', 'Сумма']));
    if (data.topEmployees.length === 0) {
      lines.push(csvRow(['Сотрудники', 'нет данных', '', '']));
    } else {
      for (const employee of data.topEmployees) {
        lines.push(csvRow(['Сотрудники', employee.name, employee.operations, employee.amount]));
      }
    }

    lines.push('');
    lines.push(csvRow(['Повторные карты', 'Номер карты', 'Использований']));
    if (data.cards.top.length === 0) {
      lines.push(csvRow(['Повторные карты', 'нет данных', '']));
    } else {
      for (const card of data.cards.top) {
        lines.push(csvRow(['Повторные карты', card.cardUid, card.useCount]));
      }
    }

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    link.href = url;
    link.download = `smartpark-stats-${period}-${stamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice(`Таблица статистики скачана (${periodLabel})`);
  }

  if (!canAccess(user, 'ACCOUNTING')) return null;

  return (
    <section className="stats-page">
      <div className="page-head">
        <div>
          <h1>Статистика</h1>
          <p>Выручка, билеты, карты и работа сотрудников за выбранный период.</p>
        </div>
        <div className="page-actions">
          <div className="checks">
            {periods.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`tiny ${period === item.value ? 'selected' : ''}`}
                onClick={() => setPeriod(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button className="ghost" type="button" onClick={downloadTable} disabled={!data}>
            Скачать таблицу
          </button>
          {canReset ? (
            <button className="danger" type="button" onClick={() => void resetStats()} disabled={resetting || !data}>
              {resetting ? 'Сброс…' : 'Сброс статистики'}
            </button>
          ) : null}
        </div>
      </div>

      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}

      {data ? (
        <>
          <div className="ledger-stats">
            <div className="card"><span className="muted">Выручка</span><strong>{formatMoney(data.summary.totalAmount)}</strong></div>
            <div className="card"><span className="muted">Операций</span><strong>{data.summary.operations}</strong></div>
            <div className="card"><span className="muted">Билеты</span><strong>{data.summary.ticketsCount}</strong></div>
            <div className="card"><span className="muted">Продления</span><strong>{data.summary.extensionsCount}</strong></div>
            <div className="card"><span className="muted">Средний чек</span><strong>{formatMoney(data.summary.averageCheck)}</strong></div>
            <div className="card"><span className="muted">Открыто визитов</span><strong>{data.visits.opened}</strong></div>
            <div className="card"><span className="muted">Сейчас активны</span><strong>{data.visits.active}</strong></div>
            <div className="card"><span className="muted">Карт / повтор</span><strong>{data.cards.unique} / {data.cards.reused}</strong></div>
          </div>

          <div className="stats-grid">
            <div className="card stats-panel">
              <h2>Выручка по дням</h2>
              {dailyBars.length === 0 ? (
                <p className="muted">Нет продаж за период</p>
              ) : (
                <div className="day-chart">
                  {dailyBars.map((item) => (
                    <div className="day-col" key={item.date} title={`${item.date}: ${formatMoney(item.amount)} · ${item.count} оп.`}>
                      <div className="day-bar" style={{ height: item.height }} />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card stats-panel">
              <h2>Оплата</h2>
              <BarList
                items={[
                  { name: 'Наличные', amount: data.summary.cashAmount },
                  { name: 'Карта', amount: data.summary.cardAmount },
                  { name: 'Перевод', amount: data.summary.transferAmount },
                  { name: 'Другое', amount: data.summary.otherAmount },
                ].filter((item) => Number(item.amount) > 0)}
                labelKey="name"
                valueKey="amount"
                formatValue={(value) => formatMoney(String(value))}
              />
              <div className="stats-split">
                <div><span className="muted">Билеты</span><strong>{formatMoney(data.summary.ticketsAmount)}</strong></div>
                <div><span className="muted">Продления</span><strong>{formatMoney(data.summary.extensionsAmount)}</strong></div>
              </div>
            </div>

            <div className="card stats-panel">
              <h2>Популярные тарифы</h2>
              <BarList
                items={data.topTariffs.map((item) => ({ name: item.name, tickets: item.tickets, amount: item.amount }))}
                labelKey="name"
                valueKey="tickets"
                formatValue={(value) => `${value} билетов`}
              />
            </div>

            <div className="card stats-panel">
              <h2>Сотрудники</h2>
              <BarList
                items={data.topEmployees.map((item) => ({ name: item.name, amount: item.amount, operations: item.operations }))}
                labelKey="name"
                valueKey="amount"
                formatValue={(value) => formatMoney(String(value))}
              />
            </div>

            <div className="card stats-panel">
              <h2>Статусы билетов сейчас</h2>
              <div className="stats-split">
                <div><span className="muted">Активны</span><strong>{data.visits.active}</strong></div>
                <div><span className="muted">Истекли</span><strong>{data.visits.expired}</strong></div>
                <div><span className="muted">Закрыты</span><strong>{data.visits.completed}</strong></div>
              </div>
            </div>

            <div className="card stats-panel">
              <h2>Повторные карты</h2>
              {data.cards.top.length === 0 ? (
                <p className="muted">Повторных карт нет</p>
              ) : (
                <div className="reused-cards">
                  {data.cards.top.map((card) => (
                    <div key={card.cardUid} className="ghost reused-card">
                      <strong>{card.cardUid}</strong>
                      <span>{card.useCount} раз</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : !error ? (
        <p className="muted">Загрузка статистики…</p>
      ) : null}
    </section>
  );
}
