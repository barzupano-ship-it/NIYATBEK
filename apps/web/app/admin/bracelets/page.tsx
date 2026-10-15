'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Countdown } from '@/components/Countdown';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { addMinutes, formatDateTime, formatMinutes, formatMoney, paymentLabel } from '@/lib/format';
import { Bracelet, BraceletDetails, BraceletStatus, Sale, Tariff } from '@/lib/types';

type ListResponse = { serverNow: string; items: Bracelet[] };

export default function BraceletsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<BraceletStatus | ''>('');
  const [items, setItems] = useState<Bracelet[]>([]);
  const [serverNow, setServerNow] = useState(new Date().toISOString());
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Bracelet | null>(null);
  const [mode, setMode] = useState<'activate' | 'extend' | 'return' | 'uid' | 'history' | null>(null);
  const [history, setHistory] = useState<BraceletDetails | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    const [bracelets, tariffList] = await Promise.all([
      api<ListResponse>(`/api/bracelets?${params.toString()}`),
      api<Tariff[]>('/api/tariffs?active=true'),
    ]);
    setItems(bracelets.items);
    setServerNow(bracelets.serverNow);
    setTariffs(tariffList);
  }, [search, status]);

  useEffect(() => {
    let stop = false;
    const run = () => load().catch((err: unknown) => { if (!stop) setError(err instanceof Error ? err.message : 'Ошибка загрузки'); });
    void run();
    const id = window.setInterval(run, 15000);
    return () => { stop = true; window.clearInterval(id); };
  }, [load]);

  const reload = useCallback(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, [load]);

  function open(bracelet: Bracelet, next: NonNullable<typeof mode>) {
    setSelected(bracelet);
    setMode(next);
    setError(null);
    if (next === 'history') {
      api<BraceletDetails>(`/api/bracelets/${bracelet.id}`)
        .then(setHistory)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Не удалось загрузить историю'));
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Браслеты</h1>
          <p>Ручная регистрация без RFID-считывателя. UID можно привязать позже.</p>
        </div>
        <button className="primary" onClick={() => { setCreating(true); setError(null); }}>+ Добавить браслет</button>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}
      <div className="toolbar">
        <input placeholder="Поиск по номеру или UID" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select value={status} onChange={(event) => setStatus(event.target.value as BraceletStatus | '')}>
          <option value="">Все статусы</option>
          <option value="READY">Готов</option>
          <option value="ACTIVE">Активен</option>
          <option value="EXPIRED">Истёк</option>
          <option value="BLOCKED">Заблокирован</option>
        </select>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Номер</th>
              <th>UID</th>
              <th>Назначенное время</th>
              <th>Тариф</th>
              <th>Статус</th>
              <th>Осталось</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td className="empty" colSpan={7}>Браслетов пока нет</td></tr>
            ) : items.map((bracelet) => (
              <tr key={bracelet.id}>
                <td>
                  <strong>{bracelet.number}</strong>
                  {bracelet.comment ? <div className="muted">{bracelet.comment}</div> : null}
                </td>
                <td>{bracelet.uid ?? '—'}</td>
                <td>{formatMinutes(bracelet.activeSession?.plannedDurationMinutes ?? bracelet.assignedDurationMinutes)}</td>
                <td>{formatMoney(bracelet.assignedPrice)}</td>
                <td><StatusBadge status={bracelet.status} /></td>
                <td>
                  {bracelet.activeSession && bracelet.status === 'ACTIVE' ? (
                    <Countdown endsAt={bracelet.activeSession.endsAt} serverNow={serverNow} running onExpire={reload} />
                  ) : bracelet.status === 'EXPIRED' ? '00:00:00' : '—'}
                </td>
                <td className="actions">
                  {bracelet.status === 'READY' ? <button className="tiny primary" onClick={() => open(bracelet, 'activate')}>Активировать</button> : null}
                  {bracelet.status === 'ACTIVE' ? <button className="tiny primary" onClick={() => open(bracelet, 'extend')}>Продлить</button> : null}
                  {bracelet.status === 'ACTIVE' || bracelet.status === 'EXPIRED' ? (
                    <button className="tiny" onClick={() => open(bracelet, 'return')}>Вернуть</button>
                  ) : null}
                  <button className="tiny" onClick={() => open(bracelet, 'uid')}>UID</button>
                  <button className="tiny" onClick={() => open(bracelet, 'history')}>История</button>
                  {bracelet.status === 'BLOCKED' ? (
                    <button className="tiny" onClick={() => patch(bracelet.id, { blocked: false }, 'Браслет разблокирован')}>Разблокировать</button>
                  ) : bracelet.status !== 'ACTIVE' ? (
                    <button className="tiny danger" onClick={() => patch(bracelet.id, { blocked: true }, 'Браслет заблокирован')}>Блок</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {creating ? (
        <CreateBraceletModal
          tariffs={tariffs}
          onClose={() => setCreating(false)}
          onCreated={() => { setCreating(false); setNotice('Браслет добавлен и готов к активации'); reload(); }}
        />
      ) : null}
      {selected && mode === 'activate' ? (
        <ActivateModal
          bracelet={selected}
          serverNow={serverNow}
          onClose={() => setMode(null)}
          onDone={(message) => { setMode(null); setNotice(message); reload(); }}
        />
      ) : null}
      {selected && mode === 'extend' && selected.activeSession ? (
        <ExtendModal
          bracelet={selected}
          tariffs={tariffs}
          onClose={() => setMode(null)}
          onDone={(message) => { setMode(null); setNotice(message); reload(); }}
        />
      ) : null}
      {selected && mode === 'return' ? (
        <ReturnModal
          bracelet={selected}
          onClose={() => setMode(null)}
          onDone={(message) => { setMode(null); setNotice(message); reload(); }}
        />
      ) : null}
      {selected && mode === 'uid' ? (
        <UidModal
          bracelet={selected}
          onClose={() => setMode(null)}
          onDone={(message) => { setMode(null); setNotice(message); reload(); }}
        />
      ) : null}
      {selected && mode === 'history' ? (
        <Modal title="История" onClose={() => { setMode(null); setHistory(null); }}>
          <h2>История {selected.number}</h2>
          <p className="note">Предыдущие посещения, продления и продажи сохраняются.</p>
          {history == null ? <p>Загрузка…</p> : history.history.length ? history.history.map((session) => (
            <article key={session.id} style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
              <div><StatusBadge status={session.sessionStatus} /> {formatMinutes(session.plannedDurationMinutes)}</div>
              <div>Начало: {formatDateTime(session.startedAt)}</div>
              <div>Окончание: {formatDateTime(session.endsAt)}</div>
              <div>Активировал: {session.activatedBy.name}</div>
              {session.sale ? <div>Билет: {formatMoney(session.sale.amount)} · {paymentLabel[session.sale.paymentMethod]} · {session.sale.employeeName}</div> : <div className="muted">Без продажи</div>}
              {session.extensions.map((item) => (
                <div key={item.id}>+{formatMinutes(item.addedMinutes)} · {item.createdBy.name}{item.sale ? ` · ${formatMoney(item.sale.amount)}` : ' · без оплаты'}</div>
              ))}
            </article>
          )) : <p>Записей пока нет</p>}
        </Modal>
      ) : null}
    </section>
  );

  async function patch(id: string, body: { blocked: boolean }, message: string) {
    setError(null);
    try {
      await api(`/api/bracelets/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNotice(message);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить браслет');
    }
  }
}

function CreateBraceletModal({ tariffs, onClose, onCreated }: { tariffs: Tariff[]; onClose: () => void; onCreated: () => void }) {
  const [number, setNumber] = useState('');
  const [uid, setUid] = useState('');
  const [tariffId, setTariffId] = useState(tariffs.find((item) => item.durationMinutes === 120)?.id ?? tariffs[0]?.id ?? '');
  const [customDuration, setCustomDuration] = useState('90');
  const [customPrice, setCustomPrice] = useState('0');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const tariff = tariffs.find((item) => item.id === tariffId);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api('/api/bracelets', {
        method: 'POST',
        body: JSON.stringify({
          number,
          uid: uid.trim() || undefined,
          tariffId,
          comment: comment.trim() || undefined,
          customDurationMinutes: tariff?.isCustom ? Number(customDuration) : undefined,
          customPrice: tariff?.isCustom ? Number(customPrice) : undefined,
        }),
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить браслет');
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal title="Добавить браслет" onClose={onClose}>
      <h2>Добавить браслет</h2>
      <form className="form" onSubmit={onSubmit}>
        <label>Номер браслета<input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="WB-0001" required /></label>
        <label>UID чипа<input value={uid} onChange={(event) => setUid(event.target.value)} placeholder="Необязательно" /></label>
        <label>
          Назначенное время
          <select value={tariffId} onChange={(event) => setTariffId(event.target.value)} required>
            {tariffs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}{item.isCustom ? '' : ` · ${formatMoney(item.price)}`}
              </option>
            ))}
          </select>
        </label>
        {tariff?.isCustom ? (
          <>
            <label>Продолжительность, минут<input type="number" min={1} max={1440} value={customDuration} onChange={(event) => setCustomDuration(event.target.value)} required /></label>
            <label>Цена тарифа<input type="number" min={0} step="0.01" value={customPrice} onChange={(event) => setCustomPrice(event.target.value)} required /></label>
          </>
        ) : tariff ? <p className="note">Тариф: {formatMoney(tariff.price)}. Это справочная цена, продажа создаётся отдельно.</p> : null}
        <label>Комментарий<textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={3} /></label>
        {error ? <div className="banner error">{error}</div> : null}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>Отмена</button>
          <button className="primary" disabled={pending || !tariffId}>{pending ? 'Сохраняем…' : 'Добавить'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ActivateModal({ bracelet, serverNow, onClose, onDone }: { bracelet: Bracelet; serverNow: string; onClose: () => void; onDone: (message: string) => void }) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleId, setSaleId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const end = useMemo(() => addMinutes(serverNow, bracelet.assignedDurationMinutes), [serverNow, bracelet.assignedDurationMinutes]);

  useEffect(() => {
    api<{ items: Sale[] }>(`/api/sales?unlinked=true&braceletId=${bracelet.id}`)
      .then((result) => setSales(result.items))
      .catch(() => setSales([]));
  }, [bracelet.id]);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const result = await api<{ session: { startedAt: string; endsAt: string } }>(`/api/bracelets/${bracelet.id}/activate`, {
        method: 'POST',
        body: JSON.stringify(saleId ? { saleId } : {}),
      });
      onDone(`${bracelet.number}: старт ${formatDateTime(result.session.startedAt)}, окончание ${formatDateTime(result.session.endsAt)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось активировать');
      setPending(false);
    }
  }

  return (
    <Modal title="Активировать" onClose={onClose}>
      <h2>Активировать {bracelet.number}?</h2>
      <p>Назначенное время: {formatMinutes(bracelet.assignedDurationMinutes)}</p>
      <p>Начало: {formatDateTime(serverNow)}</p>
      <p>Окончание: {formatDateTime(end)}</p>
      <p className="note">Точные метки записываются на сервере в момент подтверждения.</p>
      <label>
        Продажа билета
        <select value={saleId} onChange={(event) => setSaleId(event.target.value)}>
          <option value="">Без продажи</option>
          {sales.map((sale) => (
            <option key={sale.id} value={sale.id}>{formatMoney(sale.amount)} · {paymentLabel[sale.paymentMethod]} · {sale.description}</option>
          ))}
        </select>
      </label>
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions">
        <button className="ghost" onClick={onClose}>Отмена</button>
        <button className="primary" disabled={pending} onClick={() => void confirm()}>{pending ? 'Активируем…' : 'Подтвердить активацию'}</button>
      </div>
    </Modal>
  );
}

function ExtendModal({ bracelet, tariffs, onClose, onDone }: { bracelet: Bracelet; tariffs: Tariff[]; onClose: () => void; onDone: (message: string) => void }) {
  const presets = useMemo(() => {
    const fromTariffs = tariffs.filter((item) => item.durationMinutes).map((item) => item.durationMinutes as number);
    return Array.from(new Set([15, 30, 60, ...fromTariffs])).sort((a, b) => a - b);
  }, [tariffs]);
  const [minutes, setMinutes] = useState(30);
  const [custom, setCustom] = useState('30');
  const [charge, setCharge] = useState(false);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);

  async function confirm() {
    const additionalMinutes = minutes || Number(custom);
    setPending(true);
    setError(null);
    try {
      const result = await api<{ session: { endsAt: string }; replayed: boolean }>(`/api/bracelets/${bracelet.id}/extend`, {
        method: 'POST',
        body: JSON.stringify({
          additionalMinutes,
          idempotencyKey,
          ...(charge ? { amount: Number(amount), paymentMethod } : {}),
        }),
      });
      onDone(result.replayed ? 'Это продление уже было сохранено' : `${bracelet.number} продлён до ${formatDateTime(result.session.endsAt)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось продлить');
      setPending(false);
    }
  }

  return (
    <Modal title="Продлить" onClose={onClose}>
      <h2>Продлить {bracelet.number}</h2>
      <div className="checks">
        {presets.map((value) => (
          <button key={value} type="button" className={`tiny ${minutes === value ? 'selected' : ''}`} onClick={() => { setMinutes(value); setCustom(String(value)); }}>{formatMinutes(value)}</button>
        ))}
      </div>
      <label>
        Или своё время, минут
        <input type="number" min={1} max={1440} value={custom} onChange={(event) => { setCustom(event.target.value); setMinutes(Number(event.target.value)); }} />
      </label>
      <label>
        <span><input type="checkbox" checked={charge} onChange={(event) => setCharge(event.target.checked)} /> Оформить продажу продления</span>
      </label>
      {charge ? (
        <>
          <label>Сумма<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
          <label>
            Способ оплаты
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              {Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </>
      ) : <p className="note">Без отмеченной продажи финансовая операция не создаётся.</p>}
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions">
        <button className="ghost" onClick={onClose}>Отмена</button>
        <button className="primary" disabled={pending} onClick={() => void confirm()}>Подтвердить продление</button>
      </div>
    </Modal>
  );
}

function ReturnModal({ bracelet, onClose, onDone }: { bracelet: Bracelet; onClose: () => void; onDone: (message: string) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    try {
      await api(`/api/bracelets/${bracelet.id}/return`, { method: 'POST', body: JSON.stringify({}) });
      onDone(`${bracelet.number} снова готов к выдаче. История посещения сохранена.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось вернуть браслет');
      setPending(false);
    }
  }

  return (
    <Modal title="Вернуть браслет" onClose={onClose}>
      <h2>Вернуть {bracelet.number}?</h2>
      <p>Текущая сессия будет закрыта. Посещение, продажи и продления останутся в истории. Браслет получит статус «Готов».</p>
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions">
        <button className="ghost" onClick={onClose}>Отмена</button>
        <button className="primary" disabled={pending} onClick={() => void confirm()}>Вернуть в готовность</button>
      </div>
    </Modal>
  );
}

function UidModal({ bracelet, onClose, onDone }: { bracelet: Bracelet; onClose: () => void; onDone: (message: string) => void }) {
  const [uid, setUid] = useState(bracelet.uid ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api(`/api/bracelets/${bracelet.id}`, { method: 'PATCH', body: JSON.stringify({ uid: uid.trim() || null }) });
      onDone(uid.trim() ? `UID привязан к ${bracelet.number}` : `UID снят с ${bracelet.number}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить UID');
      setPending(false);
    }
  }

  return (
    <Modal title="UID" onClose={onClose}>
      <h2>UID {bracelet.number}</h2>
      <p className="note">Если браслет зарегистрирован по номеру, приложите его к считывателю и вставьте полученный UID.</p>
      <form className="form" onSubmit={confirm}>
        <label>UID чипа<input value={uid} onChange={(event) => setUid(event.target.value)} placeholder="04:A1:22:9C" /></label>
        {error ? <div className="banner error">{error}</div> : null}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>Отмена</button>
          <button className="primary" disabled={pending}>Сохранить</button>
        </div>
      </form>
    </Modal>
  );
}
