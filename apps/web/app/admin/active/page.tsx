'use client';

import { useCallback, useEffect, useState } from 'react';
import { Countdown } from '@/components/Countdown';
import { Modal } from '@/components/Modal';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { toTotalMinutes } from '@/lib/duration';
import { RFID_EVENT, cleanUid } from '@/lib/rfid';
import { formatDateTime, formatDateTimeFull, formatMinutes, formatMoney, paymentLabel } from '@/lib/format';
import { VisitStatus, VisitView } from '@/lib/types';

type Response = { serverNow: string; items: VisitView[] };

type CloseReceipt = {
  number: string;
  guestName: string | null;
  cardUid: string | null;
  lostCard: boolean;
  ticketAmount: string;
  extensionsAmount: string;
  debtAmount: string;
  overdueMinutes: number;
  totalAmount: string;
  startedAt: string;
  endsAt: string;
  closedAt: string;
  lines: Array<{ label: string; amount: string }>;
};

export default function ActivePage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VisitStatus | ''>('');
  const [items, setItems] = useState<VisitView[]>([]);
  const [serverNow, setServerNow] = useState(new Date().toISOString());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extendTarget, setExtendTarget] = useState<VisitView | null>(null);
  const [closeTarget, setCloseTarget] = useState<VisitView | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    const sessions = await api<Response>(`/api/visits/active?${params.toString()}`);
    setItems(sessions.items);
    setServerNow(sessions.serverNow);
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

  useEffect(() => {
    if (closeTarget) return;
    function onScan(event: Event) {
      const uid = (event as CustomEvent<string>).detail;
      if (!uid) return;
      setSearch(uid);
      setNotice(`Считана карта ${uid}`);
    }
    window.addEventListener(RFID_EVENT, onScan);
    return () => window.removeEventListener(RFID_EVENT, onScan);
  }, [closeTarget]);

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Активные билеты</h1>
          <p>После окончания таймер считает просрочку и задолженность по тарифу.</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}
      <div className="toolbar">
        <input placeholder="Поиск по номеру, имени или карте" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select value={status} onChange={(event) => setStatus(event.target.value as VisitStatus | '')}>
          <option value="">Открытые</option>
          <option value="ACTIVE">Активен</option>
          <option value="EXPIRED">Истёк</option>
        </select>
      </div>
      <div className="card table-desktop table-scroll">
        <table>
          <thead>
            <tr>
              <th>Билет</th>
              <th>Карта</th>
              <th>Гость</th>
              <th>Тариф</th>
              <th>Начало</th>
              <th>Окончание</th>
              <th>Таймер</th>
              <th>Задолженность</th>
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td className="empty" colSpan={10}>Нет открытых билетов</td></tr>
            ) : items.map((visit) => (
              <tr key={visit.id} className={visit.status === 'EXPIRED' || visit.remainingSeconds < 0 ? 'row-expired' : undefined}>
                <td><strong>{visit.number}</strong></td>
                <td>{visit.cardUid ?? '—'}</td>
                <td>{visit.guestName ?? '—'}</td>
                <td>
                  {formatMinutes(visit.plannedDurationMinutes)}
                  {visit.extensionMinutes > 0 ? <div className="muted">+{formatMinutes(visit.extensionMinutes)}</div> : null}
                </td>
                <td>{formatDateTime(visit.startedAt)}</td>
                <td>{formatDateTime(visit.endsAt)}</td>
                <td>
                  <Countdown
                    endsAt={visit.endsAt}
                    serverNow={serverNow}
                    running={visit.status === 'ACTIVE' || visit.status === 'EXPIRED'}
                    ratePerMinute={visit.ratePerMinute}
                    onExpire={reload}
                  />
                </td>
                <td>
                  <DebtCell visit={visit} serverNow={serverNow} />
                </td>
                <td><StatusBadge status={visit.status} /></td>
                <td className="actions">
                  {visit.status !== 'COMPLETED' ? (
                    <button className="tiny primary" onClick={() => setExtendTarget(visit)}>Продлить</button>
                  ) : null}
                  <button className="tiny" onClick={() => setCloseTarget(visit)}>Закрыть</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="visit-cards">
        {items.length === 0 ? (
          <div className="card empty">Нет открытых билетов</div>
        ) : items.map((visit) => (
          <article
            key={`m-${visit.id}`}
            className={`visit-card${visit.status === 'EXPIRED' || visit.remainingSeconds < 0 ? ' row-expired' : ''}`}
          >
            <div className="visit-card-top">
              <div>
                <strong>{visit.number}</strong>
                <div>{visit.guestName ?? '—'}</div>
              </div>
              <StatusBadge status={visit.status} />
            </div>
            <div className="visit-card-meta">
              <div>
                <span>Карта</span>
                <strong>{visit.cardUid ?? '—'}</strong>
              </div>
              <div>
                <span>Тариф</span>
                <strong>
                  {formatMinutes(visit.plannedDurationMinutes)}
                  {visit.extensionMinutes > 0 ? ` +${formatMinutes(visit.extensionMinutes)}` : ''}
                </strong>
              </div>
              <div>
                <span>Окончание</span>
                <strong>{formatDateTime(visit.endsAt)}</strong>
              </div>
              <div>
                <span>Таймер</span>
                <Countdown
                  endsAt={visit.endsAt}
                  serverNow={serverNow}
                  running={visit.status === 'ACTIVE' || visit.status === 'EXPIRED'}
                  ratePerMinute={visit.ratePerMinute}
                  onExpire={reload}
                />
              </div>
              <div>
                <span>Задолженность</span>
                <DebtCell visit={visit} serverNow={serverNow} />
              </div>
            </div>
            <div className="visit-card-actions">
              {visit.status !== 'COMPLETED' ? (
                <button className="tiny primary" onClick={() => setExtendTarget(visit)}>Продлить</button>
              ) : null}
              <button className="tiny" onClick={() => setCloseTarget(visit)}>Закрыть</button>
            </div>
          </article>
        ))}
      </div>
      {extendTarget ? (
        <ExtendModal
          visit={extendTarget}
          onClose={() => setExtendTarget(null)}
          onDone={(message) => { setExtendTarget(null); setNotice(message); reload(); }}
        />
      ) : null}
      {closeTarget ? (
        <CloseModal
          visit={closeTarget}
          serverNow={serverNow}
          onClose={() => setCloseTarget(null)}
          onRefresh={reload}
          onDone={(message) => { setCloseTarget(null); setNotice(message); }}
        />
      ) : null}
    </section>
  );
}

function liveDebt(visit: VisitView, serverNow: string, nowMs: number) {
  const offset = new Date(serverNow).getTime() - Date.now();
  const remainingSeconds = Math.floor((new Date(visit.endsAt).getTime() - (nowMs + offset)) / 1000);
  const overdueSeconds = remainingSeconds < 0 ? Math.abs(remainingSeconds) : 0;
  const rate = visit.ratePerMinute ? Number(visit.ratePerMinute) : NaN;
  const billedMinutes = overdueSeconds > 0 ? Math.ceil(overdueSeconds / 60) : 0;
  const debt =
    billedMinutes > 0 && Number.isFinite(rate) && rate >= 0
      ? (billedMinutes * rate).toFixed(2)
      : '0.00';
  return { overdueSeconds, billedMinutes, debt };
}

function orderTotal(visit: VisitView, debt: string) {
  const ticket = Number(visit.sale?.amount ?? 0);
  const extensions = visit.extensions.reduce((sum, item) => sum + Number(item.sale?.amount ?? 0), 0);
  return (ticket + extensions + Number(debt)).toFixed(2);
}

function DebtCell({ visit, serverNow }: { visit: VisitView; serverNow: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { overdueSeconds, billedMinutes, debt } = liveDebt(visit, serverNow, now);
  if (overdueSeconds <= 0) return <span className="muted">—</span>;
  return (
    <span className="stack">
      <strong className="debt-value">{formatMoney(debt)}</strong>
      <span className="muted">{billedMinutes} мин</span>
    </span>
  );
}

function CloseModal({
  visit,
  serverNow,
  onClose,
  onRefresh,
  onDone,
}: {
  visit: VisitView;
  serverNow: string;
  onClose: () => void;
  onRefresh: () => void;
  onDone: (message: string) => void;
}) {
  const needsCard = Boolean(visit.cardUid);
  const [step, setStep] = useState<'scan' | 'receipt'>(needsCard ? 'scan' : 'receipt');
  const [scannedUid, setScannedUid] = useState<string | null>(null);
  const [lostCard, setLostCard] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CloseReceipt | null>(null);
  const [doneMessage, setDoneMessage] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (step !== 'scan') return;
    function onScan(event: Event) {
      const uid = cleanUid((event as CustomEvent<string>).detail || '');
      if (!uid) return;
      if (visit.cardUid && uid !== visit.cardUid) {
        setError(`Карта ${uid} не совпадает с заказом ${visit.number}`);
        return;
      }
      setError(null);
      setLostCard(false);
      setScannedUid(uid);
      setStep('receipt');
    }
    window.addEventListener(RFID_EVENT, onScan);
    return () => window.removeEventListener(RFID_EVENT, onScan);
  }, [step, visit.cardUid, visit.number]);

  const { billedMinutes, debt } = liveDebt(visit, serverNow, now);
  const total = orderTotal(visit, debt);

  async function confirmClose() {
    setPending(true);
    setError(null);
    try {
      const body = lostCard
        ? { lostCard: true }
        : needsCard
          ? { cardUid: scannedUid ?? visit.cardUid }
          : {};
      const result = await api<{ receipt: CloseReceipt }>(`/api/visits/${visit.id}/close`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setReceipt(result.receipt);
      setDoneMessage(
        lostCard
          ? `${visit.number} закрыт без карты · итого ${formatMoney(result.receipt.totalAmount)}`
          : `${visit.number} закрыт · итого ${formatMoney(result.receipt.totalAmount)}`,
      );
      onRefresh();
      setPending(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось закрыть');
      setPending(false);
    }
  }

  if (receipt) {
    return (
      <Modal title="Чек" onClose={() => onDone(doneMessage)}>
        <ReceiptView receipt={receipt} />
        <div className="modal-actions">
          <button className="primary" onClick={() => onDone(doneMessage)}>Готово</button>
        </div>
      </Modal>
    );
  }

  if (step === 'scan') {
    return (
      <Modal title="Закрытие заказа" onClose={onClose}>
        <h2>Закрыть {visit.number}</h2>
        <p className="note">Приложите карту гостя к считывателю для закрытия заказа.</p>
        <div className="scan-wait" style={{ maxWidth: '100%', padding: '24px 12px' }}>
          <div className="scan-wait-mark">RF</div>
          <strong>Ожидание карты</strong>
          <span className="muted">{visit.cardUid ? `Ожидается: ${visit.cardUid}` : 'Приложите карту'}</span>
        </div>
        {error ? <div className="banner error">{error}</div> : null}
        <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
          <button
            className="danger"
            type="button"
            onClick={() => {
              setLostCard(true);
              setScannedUid(null);
              setError(null);
              setStep('receipt');
            }}
          >
            Потеряли карту
          </button>
          <button className="ghost" type="button" onClick={onClose}>Отмена</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Чек закрытия" onClose={onClose}>
      <h2>Закрытие {visit.number}</h2>
      {lostCard ? <div className="banner error">Закрытие без карты (карта потеряна)</div> : null}
      <div className="receipt">
        <div className="receipt-row"><span>Гость</span><strong>{visit.guestName ?? '—'}</strong></div>
        <div className="receipt-row"><span>Карта</span><strong>{lostCard ? 'Потеряна' : (scannedUid ?? visit.cardUid ?? '—')}</strong></div>
        <div className="receipt-row"><span>Начало</span><strong>{formatDateTimeFull(visit.startedAt)}</strong></div>
        <div className="receipt-row"><span>Окончание</span><strong>{formatDateTimeFull(visit.endsAt)}</strong></div>
        <hr />
        {visit.sale ? (
          <div className="receipt-row">
            <span>Билет · {visit.tariff?.name ?? 'Тариф'} · {paymentLabel[visit.sale.paymentMethod]}</span>
            <strong>{formatMoney(visit.sale.amount)}</strong>
          </div>
        ) : null}
        {visit.extensions.filter((item) => item.sale).map((item) => (
          <div className="receipt-row" key={item.id}>
            <span>Продление · +{formatMinutes(item.addedMinutes)}</span>
            <strong>{formatMoney(item.sale!.amount)}</strong>
          </div>
        ))}
        {Number(debt) > 0 ? (
          <div className="receipt-row debt">
            <span>Задолженность · {billedMinutes} мин</span>
            <strong>{formatMoney(debt)}</strong>
          </div>
        ) : null}
        <hr />
        <div className="receipt-row total">
          <span>Итого к оплате / сумма заказа</span>
          <strong>{formatMoney(total)}</strong>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        <div className="actions">
          {needsCard && !lostCard ? (
            <button className="ghost" type="button" onClick={() => setStep('scan')}>Назад к карте</button>
          ) : null}
          {needsCard && !lostCard ? null : needsCard ? (
            <button className="ghost" type="button" onClick={() => { setLostCard(false); setStep('scan'); }}>Считать карту</button>
          ) : null}
        </div>
        <div className="actions">
          <button className="ghost" type="button" onClick={onClose} disabled={pending}>Отмена</button>
          <button className="primary" type="button" disabled={pending} onClick={() => void confirmClose()}>
            {pending ? 'Закрываем…' : 'Закрыть заказ'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ReceiptView({ receipt }: { receipt: CloseReceipt }) {
  return (
    <div className="receipt">
      <h2 style={{ marginTop: 0 }}>Чек {receipt.number}</h2>
      {receipt.lostCard ? <div className="banner error">Закрыто без карты</div> : null}
      <div className="receipt-row"><span>Гость</span><strong>{receipt.guestName ?? '—'}</strong></div>
      <div className="receipt-row"><span>Карта</span><strong>{receipt.lostCard ? 'Потеряна' : (receipt.cardUid ?? '—')}</strong></div>
      <div className="receipt-row"><span>Закрыто</span><strong>{formatDateTimeFull(receipt.closedAt)}</strong></div>
      <hr />
      {receipt.lines.map((line, index) => (
        <div className="receipt-row" key={`${line.label}-${index}`}>
          <span>{line.label}</span>
          <strong>{formatMoney(line.amount)}</strong>
        </div>
      ))}
      <hr />
      <div className="receipt-row total">
        <span>Полная сумма заказа</span>
        <strong>{formatMoney(receipt.totalAmount)}</strong>
      </div>
    </div>
  );
}

function ExtendModal({ visit, onClose, onDone }: { visit: VisitView; onClose: () => void; onDone: (message: string) => void }) {
  const [minutes, setMinutes] = useState('30');
  const [seconds, setSeconds] = useState('0');
  const [charge, setCharge] = useState(false);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const additionalMinutes = toTotalMinutes(minutes, seconds);
      const result = await api<{ visit: VisitView }>(`/api/visits/${visit.id}/extend`, {
        method: 'POST',
        body: JSON.stringify({
          additionalMinutes,
          idempotencyKey,
          ...(charge ? { amount: Number(amount), paymentMethod } : {}),
        }),
      });
      onDone(`${visit.number} продлён до ${formatDateTime(result.visit.endsAt)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось продлить');
      setPending(false);
    }
  }

  return (
    <Modal title="Продлить" onClose={onClose}>
      <h2>Продлить {visit.number}</h2>
      <div className="checks">
        {[15, 30, 60, 120].map((value) => (
          <button
            key={value}
            type="button"
            className={`tiny ${Number(minutes) === value && Number(seconds || 0) === 0 ? 'selected' : ''}`}
            onClick={() => { setMinutes(String(value)); setSeconds('0'); }}
          >
            {formatMinutes(value)}
          </button>
        ))}
      </div>
      <div className="duration-fields">
        <label>
          Минуты
          <input type="number" min={0} max={1440} step="0.5" value={minutes} onChange={(event) => setMinutes(event.target.value)} />
        </label>
        <label>
          Секунды
          <input type="number" min={0} max={59} step="1" value={seconds} onChange={(event) => setSeconds(event.target.value)} />
        </label>
      </div>
      <label>
        <span><input type="checkbox" checked={charge} onChange={(event) => setCharge(event.target.checked)} /> Оформить оплату</span>
      </label>
      {charge ? (
        <>
          <label>Сумма<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          <label>
            Оплата
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              {Object.entries(paymentLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </>
      ) : null}
      {error ? <div className="banner error">{error}</div> : null}
      <div className="modal-actions">
        <button className="ghost" onClick={onClose}>Отмена</button>
        <button className="primary" disabled={pending} onClick={() => void confirm()}>Подтвердить</button>
      </div>
      {visit.sale ? <p className="note">Билет: {formatMoney(visit.sale.amount)} · {paymentLabel[visit.sale.paymentMethod]}</p> : null}
    </Modal>
  );
}
