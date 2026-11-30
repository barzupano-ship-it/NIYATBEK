'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { api, getUser } from '@/lib/api';
import { formatDateTimeFull, formatMinutes, formatMoney, paymentLabel } from '@/lib/format';
import { canAccess } from '@/lib/permissions';
import { Sale } from '@/lib/types';

type ReusedCard = { cardUid: string; useCount: number };

type Accounting = {
  count: number;
  totalAmount: string;
  ticketsCount: number;
  ticketsAmount: string;
  extensionsCount: number;
  extensionsAmount: string;
  cashAmount: string;
  cardAmount: string;
  transferAmount: string;
  cardsCount: number;
  cardsInSales: number;
  activeCardsCount: number;
  reusedCardsCount: number;
  reusedCards: ReusedCard[];
  items: Sale[];
};

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export default function AccountingPage() {
  const user = getUser();
  const canReset = canAccess(user, 'ACCOUNTING_RESET');
  const [data, setData] = useState<Accounting | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [payment, setPayment] = useState('');
  const [reuseOnly, setReuseOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(() => {
    return api<Accounting>('/api/accounting')
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.items.filter((sale) => {
      if (kind && sale.kind !== kind) return false;
      if (payment && sale.paymentMethod !== payment) return false;
      if (reuseOnly && !sale.cardReused) return false;
      if (!q) return true;
      const hay = [
        sale.description,
        sale.visitNumber,
        sale.guestName,
        sale.cardUid,
        sale.employeeName,
        sale.employeeEmail,
        sale.kind,
        sale.paymentMethod,
        sale.visit?.openedByName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data, search, kind, payment, reuseOnly]);

  function downloadTable() {
    const header = [
      'Дата',
      'Операция',
      'Билет',
      'Гость',
      'Карта',
      'Использований карты',
      'Повтор',
      'Сумма',
      'Оплата',
      'Сотрудник',
      'Описание',
    ];
    const lines = [
      header.join(','),
      ...items.map((sale) =>
        [
          formatDateTimeFull(sale.createdAt),
          sale.kind === 'TICKET' ? 'Билет' : 'Продление',
          sale.visitNumber ?? '',
          sale.guestName ?? sale.visit?.guestName ?? '',
          sale.cardUid ?? sale.visit?.cardUid ?? '',
          sale.cardUseCount ?? '',
          sale.cardReused ? 'да' : 'нет',
          sale.amount,
          paymentLabel[sale.paymentMethod] ?? sale.paymentMethod,
          sale.employeeName ?? '',
          sale.description,
        ]
          .map((cell) => csvEscape(String(cell)))
          .join(','),
      ),
    ];
    if (data?.reusedCards.length) {
      lines.push('');
      lines.push('Повторно использованные карты');
      lines.push(['Номер карты', 'Сколько раз использована'].join(','));
      for (const card of data.reusedCards) {
        lines.push([csvEscape(card.cardUid), String(card.useCount)].join(','));
      }
    }
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    link.href = url;
    link.download = `smartpark-accounting-${stamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice(`Скачано строк: ${items.length}`);
  }

  async function resetAccounting() {
    const confirmed = window.confirm(
      'Сбросить бухгалтерию?\n\nБудут удалены все продажи, билеты и продления. Это нельзя отменить.',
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
        `Бухгалтерия очищена: продаж ${result.deleted.sales}, билетов ${result.deleted.visits}, продлений ${result.deleted.extensions}`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сбросить');
    } finally {
      setResetting(false);
    }
  }

  return (
    <section className="ledger">
      <div className="page-head">
        <div>
          <h1>Бухгалтерия</h1>
          <p>Продажи билетов и продлений, повторное использование карт.</p>
        </div>
        <div className="page-actions">
          <button className="ghost" type="button" onClick={downloadTable} disabled={!data || items.length === 0}>
            Скачать таблицу
          </button>
          {canReset ? (
            <button className="danger" type="button" onClick={() => void resetAccounting()} disabled={resetting || !data}>
              {resetting ? 'Сброс…' : 'Сброс бухгалтерии'}
            </button>
          ) : null}
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}
      {data ? (
        <div className="ledger-stats">
          <div className="card"><span className="muted">Операций</span><strong>{data.count}</strong></div>
          <div className="card"><span className="muted">Сумма</span><strong>{formatMoney(data.totalAmount)}</strong></div>
          <div className="card"><span className="muted">Билеты</span><strong>{formatMoney(data.ticketsAmount)}</strong></div>
          <div className="card"><span className="muted">Продления</span><strong>{formatMoney(data.extensionsAmount)}</strong></div>
          <div className="card"><span className="muted">Наличные</span><strong>{formatMoney(data.cashAmount)}</strong></div>
          <div className="card"><span className="muted">Карта (оплата)</span><strong>{formatMoney(data.cardAmount)}</strong></div>
          <div className="card"><span className="muted">Количество карт</span><strong>{data.cardsCount}</strong></div>
          <div className="card"><span className="muted">Повторные карты</span><strong>{data.reusedCardsCount}</strong></div>
          <div className="card"><span className="muted">Активные карты</span><strong>{data.activeCardsCount}</strong></div>
        </div>
      ) : null}
      {data && data.reusedCards.length > 0 ? (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <strong>Повторно использованные карты</strong>
          <p className="muted" style={{ margin: '6px 0 12px' }}>Номер карты и сколько раз она уже использовалась.</p>
          <div className="reused-cards">
            {data.reusedCards.map((card) => (
              <button
                key={card.cardUid}
                type="button"
                className="ghost reused-card"
                onClick={() => {
                  setSearch(card.cardUid);
                  setReuseOnly(true);
                }}
              >
                <strong>{card.cardUid}</strong>
                <span>{card.useCount} раз</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="toolbar">
        <input placeholder="Поиск" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">Все операции</option>
          <option value="TICKET">Билет</option>
          <option value="EXTENSION">Продление</option>
        </select>
        <select value={payment} onChange={(event) => setPayment(event.target.value)}>
          <option value="">Все оплаты</option>
          {Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label className="toolbar-check">
          <input type="checkbox" checked={reuseOnly} onChange={(event) => setReuseOnly(event.target.checked)} />
          Только повторные карты
        </label>
      </div>
      <div className="card table-scroll">
        <table>
          <thead>
            <tr>
              <th style={{ width: '11%' }}>Дата</th>
              <th style={{ width: '14%' }}>Операция</th>
              <th style={{ width: '9%' }}>Билет</th>
              <th style={{ width: '10%' }}>Гость</th>
              <th style={{ width: '12%' }}>Карта</th>
              <th style={{ width: '9%' }}>Исп. карты</th>
              <th style={{ width: '16%' }}>Визит</th>
              <th style={{ width: '8%' }}>Сумма</th>
              <th style={{ width: '11%' }}>Сотрудник</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td className="empty" colSpan={9}>Продаж пока нет</td></tr>
            ) : items.map((sale) => (
              <tr key={sale.id} className={sale.cardReused ? 'row-reused' : undefined}>
                <td>{formatDateTimeFull(sale.createdAt)}</td>
                <td className="stack">
                  <strong>{sale.kind === 'TICKET' ? 'Билет' : 'Продление'}</strong>
                  <span className="muted">{sale.description}</span>
                  <span>{paymentLabel[sale.paymentMethod]}</span>
                </td>
                <td>{sale.visitNumber ?? '—'}</td>
                <td>{sale.guestName ?? sale.visit?.guestName ?? '—'}</td>
                <td className="stack">
                  <strong>{sale.cardUid ?? sale.visit?.cardUid ?? '—'}</strong>
                  {sale.cardReused ? <span className="badge EXPIRED">повтор</span> : null}
                </td>
                <td>
                  {sale.cardUid || sale.visit?.cardUid
                    ? <strong>{sale.cardUseCount ?? 1}×</strong>
                    : '—'}
                </td>
                <td className="stack">
                  {sale.visit ? (
                    <>
                      <span>{formatDateTimeFull(sale.visit.startedAt)} → {formatDateTimeFull(sale.visit.endsAt)}</span>
                      <span className="muted">
                        {sale.kind === 'EXTENSION' && sale.extensionMinutes
                          ? `+${formatMinutes(sale.extensionMinutes)}`
                          : formatMinutes(sale.visit.plannedDurationMinutes)}
                      </span>
                      <StatusBadge status={sale.visit.status} />
                    </>
                  ) : '—'}
                </td>
                <td><strong>{formatMoney(sale.amount)}</strong></td>
                <td className="stack">
                  <span>{sale.employeeName ?? '—'}</span>
                  <span className="muted">{sale.employeeEmail ?? ''}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
