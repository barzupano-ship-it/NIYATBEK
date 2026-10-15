'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { formatDateTimeFull, formatMinutes, formatMoney, paymentLabel } from '@/lib/format';
import { Bracelet, PaymentMethod, Sale } from '@/lib/types';

type Accounting = { count: number; totalAmount: string; items: Sale[] };
type KindFilter = '' | 'TICKET' | 'EXTENSION';

const kindLabel: Record<Sale['kind'], string> = {
  TICKET: 'Билет',
  EXTENSION: 'Продление',
};

export default function AccountingPage() {
  const [data, setData] = useState<Accounting | null>(null);
  const [bracelets, setBracelets] = useState<Bracelet[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [braceletId, setBraceletId] = useState('');
  const [description, setDescription] = useState('Продажа билета');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [payment, setPayment] = useState<PaymentMethod | ''>('');

  async function load() {
    const [accounting, list] = await Promise.all([
      api<Accounting>('/api/accounting'),
      api<{ items: Bracelet[] }>('/api/bracelets'),
    ]);
    setData(accounting);
    setBracelets(list.items);
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, []);

  const items = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.items ?? []).filter((sale) => {
      if (kind && sale.kind !== kind) return false;
      if (payment && sale.paymentMethod !== payment) return false;
      if (!query) return true;
      const haystack = [
        sale.description,
        sale.braceletNumber,
        sale.braceletUid,
        sale.employeeName,
        sale.employeeEmail,
        sale.session?.activatedByName,
        kindLabel[sale.kind],
        paymentLabel[sale.paymentMethod],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [data, search, kind, payment]);

  const totals = useMemo(() => {
    const byPayment: Record<PaymentMethod, number> = { CASH: 0, CARD: 0, TRANSFER: 0, OTHER: 0 };
    let tickets = 0;
    let extensions = 0;
    let ticketSum = 0;
    let extensionSum = 0;
    for (const sale of items) {
      const value = Number(sale.amount);
      byPayment[sale.paymentMethod] += value;
      if (sale.kind === 'TICKET') {
        tickets += 1;
        ticketSum += value;
      } else {
        extensions += 1;
        extensionSum += value;
      }
    }
    const total = Object.values(byPayment).reduce((sum, value) => sum + value, 0);
    return { byPayment, tickets, extensions, ticketSum, extensionSum, total };
  }, [items]);

  async function createSale(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          paymentMethod,
          braceletId: braceletId || undefined,
          description,
        }),
      });
      setAmount('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось записать продажу');
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Бухгалтерия</h1>
          <p>Реальные продажи билетов и оплаченные продления: сумма, сотрудник, браслет и время сессии.</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      <div className="ledger-stats">
        <div className="card"><span className="muted">Операций</span><strong>{items.length}</strong></div>
        <div className="card"><span className="muted">Сумма</span><strong>{formatMoney(totals.total.toFixed(2))}</strong></div>
        <div className="card"><span className="muted">Билеты · {totals.tickets}</span><strong>{formatMoney(totals.ticketSum.toFixed(2))}</strong></div>
        <div className="card"><span className="muted">Продления · {totals.extensions}</span><strong>{formatMoney(totals.extensionSum.toFixed(2))}</strong></div>
        <div className="card"><span className="muted">Наличные</span><strong>{formatMoney(totals.byPayment.CASH.toFixed(2))}</strong></div>
        <div className="card"><span className="muted">Карта</span><strong>{formatMoney(totals.byPayment.CARD.toFixed(2))}</strong></div>
        <div className="card"><span className="muted">Перевод</span><strong>{formatMoney(totals.byPayment.TRANSFER.toFixed(2))}</strong></div>
      </div>
      <form className="card ledger-form" onSubmit={createSale}>
        <label>
          Браслет
          <select value={braceletId} onChange={(event) => setBraceletId(event.target.value)}>
            <option value="">Пока не назначен</option>
            {bracelets.map((bracelet) => <option key={bracelet.id} value={bracelet.id}>{bracelet.number}{bracelet.uid ? ` · ${bracelet.uid}` : ''}</option>)}
          </select>
        </label>
        <label>Сумма<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
        <label>
          Способ оплаты
          <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
            {Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Комментарий<input value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <button className="primary" type="submit">Записать продажу</button>
      </form>
      <div className="toolbar">
        <input placeholder="Поиск: браслет, UID, сотрудник, комментарий" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select value={kind} onChange={(event) => setKind(event.target.value as KindFilter)}>
          <option value="">Все операции</option>
          <option value="TICKET">Билеты</option>
          <option value="EXTENSION">Продления</option>
        </select>
        <select value={payment} onChange={(event) => setPayment(event.target.value as PaymentMethod | '')}>
          <option value="">Все способы оплаты</option>
          {Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="card ledger">
        <table>
          <thead>
            <tr>
              <th style={{ width: '12%' }}>Дата</th>
              <th style={{ width: '16%' }}>Операция</th>
              <th style={{ width: '12%' }}>Браслет</th>
              <th style={{ width: '28%' }}>Сессия</th>
              <th style={{ width: '10%' }}>Сумма</th>
              <th style={{ width: '22%' }}>Сотрудники</th>
            </tr>
          </thead>
          <tbody>
            {items.length ? items.map((sale) => (
              <tr key={sale.id}>
                <td>{formatDateTimeFull(sale.createdAt)}</td>
                <td>
                  <div className="stack">
                    <strong>{kindLabel[sale.kind]}</strong>
                    <span>{sale.description}</span>
                    <span className="muted">{paymentLabel[sale.paymentMethod]}</span>
                  </div>
                </td>
                <td>
                  <div className="stack">
                    <strong>{sale.braceletNumber ?? 'Не назначен'}</strong>
                    <span className="muted">UID: {sale.braceletUid ?? 'нет'}</span>
                  </div>
                </td>
                <td>
                  {sale.session ? (
                    <div className="stack">
                      <span>Начало: {formatDateTimeFull(sale.session.startedAt)}</span>
                      <span>Окончание: {formatDateTimeFull(sale.session.endsAt)}</span>
                      <span>
                        {sale.kind === 'EXTENSION' && sale.extensionMinutes
                          ? `Продление +${formatMinutes(sale.extensionMinutes)}`
                          : `Назначено ${formatMinutes(sale.session.plannedDurationMinutes)}`}
                      </span>
                      <StatusBadge status={sale.session.status} />
                    </div>
                  ) : <span className="muted">К сессии не привязана</span>}
                </td>
                <td><strong>{formatMoney(sale.amount)}</strong></td>
                <td>
                  <div className="stack">
                    <span>Оформил: {sale.employeeName ?? '—'}</span>
                    {sale.employeeEmail ? <span className="muted">{sale.employeeEmail}</span> : null}
                    <span>Активировал: {sale.session?.activatedByName ?? '—'}</span>
                  </div>
                </td>
              </tr>
            )) : <tr><td className="empty" colSpan={6}>Продаж нет</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
