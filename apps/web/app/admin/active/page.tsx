'use client';

import { useCallback, useEffect, useState } from 'react';
import { Countdown } from '@/components/Countdown';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { formatDateTime, formatMinutes, paymentLabel } from '@/lib/format';
import { BraceletStatus, SessionView, Tariff } from '@/lib/types';

type Response = { serverNow: string; items: SessionView[] };

export default function ActiveBraceletsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<BraceletStatus | ''>('');
  const [items, setItems] = useState<SessionView[]>([]);
  const [serverNow, setServerNow] = useState(new Date().toISOString());
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extendTarget, setExtendTarget] = useState<SessionView | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    const [sessions, tariffList] = await Promise.all([
      api<Response>(`/api/sessions/active?${params.toString()}`),
      api<Tariff[]>('/api/tariffs?active=true'),
    ]);
    setItems(sessions.items);
    setServerNow(sessions.serverNow);
    setTariffs(tariffList);
  }, [search, status]);

  useEffect(() => {
    const run = () => load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
    void run();
    const id = window.setInterval(run, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  const reload = useCallback(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, [load]);

  async function returnBracelet(session: SessionView) {
    if (!window.confirm(`Вернуть ${session.number}? Сессия закроется, история посещения сохранится.`)) return;
    setError(null);
    try {
      await api(`/api/bracelets/${session.braceletId}/return`, { method: 'POST', body: JSON.stringify({}) });
      setNotice(`${session.number} возвращён в статус «Готов»`);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось вернуть браслет');
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Активные браслеты</h1>
          <p>Оставшееся время считается по серверным меткам начала и окончания.</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}
      <div className="toolbar">
        <input placeholder="Поиск по номеру или UID" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select value={status} onChange={(event) => setStatus(event.target.value as BraceletStatus | '')}>
          <option value="">Открытые сессии</option>
          <option value="ACTIVE">Активен</option>
          <option value="EXPIRED">Истёк</option>
        </select>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Номер</th>
              <th>UID</th>
              <th>Назначенное время</th>
              <th>Активация</th>
              <th>Окончание</th>
              <th>Осталось</th>
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? <tr><td className="empty" colSpan={8}>Нет открытых сессий</td></tr> : items.map((session) => (
              <tr key={session.id}>
                <td><strong>{session.number}</strong></td>
                <td>{session.uid ?? '—'}</td>
                <td>
                  {formatMinutes(session.plannedDurationMinutes)}
                  {session.extensionMinutes > 0 ? <div className="muted">Продление +{formatMinutes(session.extensionMinutes)}</div> : null}
                </td>
                <td>{formatDateTime(session.startedAt)}</td>
                <td>{formatDateTime(session.endsAt)}</td>
                <td>
                  <Countdown endsAt={session.endsAt} serverNow={serverNow} running={session.status === 'ACTIVE'} onExpire={reload} />
                </td>
                <td><StatusBadge status={session.status} /></td>
                <td className="actions">
                  {session.status === 'ACTIVE' ? <button className="tiny primary" onClick={() => setExtendTarget(session)}>Продлить</button> : null}
                  <button className="tiny" onClick={() => void returnBracelet(session)}>Вернуть</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {extendTarget ? (
        <QuickExtend
          session={extendTarget}
          tariffs={tariffs}
          onClose={() => setExtendTarget(null)}
          onDone={(message) => { setExtendTarget(null); setNotice(message); reload(); }}
        />
      ) : null}
    </section>
  );
}

function QuickExtend({ session, tariffs, onClose, onDone }: { session: SessionView; tariffs: Tariff[]; onClose: () => void; onDone: (message: string) => void }) {
  const presets = Array.from(new Set([15, 30, 60, ...tariffs.flatMap((item) => item.durationMinutes ? [item.durationMinutes] : [])]));
  const [minutes, setMinutes] = useState(15);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  async function confirm() {
    setPending(true);
    try {
      const result = await api<{ session: { endsAt: string } }>(`/api/bracelets/${session.braceletId}/extend`, {
        method: 'POST',
        body: JSON.stringify({ additionalMinutes: minutes, idempotencyKey }),
      });
      onDone(`${session.number} продлён до ${formatDateTime(result.session.endsAt)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось продлить');
      setPending(false);
    }
  }

  return (
    <Modal title="Продлить" onClose={onClose}>
      <h2>Продлить {session.number}</h2>
      <div className="checks">
        {presets.sort((a, b) => a - b).map((value) => (
          <button key={value} className={`tiny ${minutes === value ? 'selected' : ''}`} onClick={() => setMinutes(value)}>{formatMinutes(value)}</button>
        ))}
      </div>
      <p className="note">Продажа не создаётся, пока продление не оформлено как оплата на странице браслетов.</p>
      {session.sale ? <p>Связанный билет: {paymentLabel[session.sale.paymentMethod]} {session.sale.amount}</p> : null}
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions">
        <button className="ghost" onClick={onClose}>Отмена</button>
        <button className="primary" disabled={pending} onClick={() => void confirm()}>Подтвердить</button>
      </div>
    </Modal>
  );
}
