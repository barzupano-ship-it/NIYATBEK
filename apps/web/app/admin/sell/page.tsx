'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { toTotalMinutes } from '@/lib/duration';
import { RFID_EVENT, cleanUid, isReaderUid } from '@/lib/rfid';
import { formatDateTime, formatMinutes, formatMoney, paymentLabel } from '@/lib/format';
import { PaymentMethod, Tariff, VisitView } from '@/lib/types';

export default function SellPage() {
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [defaultTariffId, setDefaultTariffId] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [cardUid, setCardUid] = useState('');
  const [guestName, setGuestName] = useState('');
  const [tariffId, setTariffId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [customDurationMin, setCustomDurationMin] = useState('1');
  const [customDurationSec, setCustomDurationSec] = useState('30');
  const [customPrice, setCustomPrice] = useState('500');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [last, setLast] = useState<VisitView | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const bufferRef = useRef('');
  const lastKeyRef = useRef(0);

  const tariff = useMemo(() => tariffs.find((item) => item.id === tariffId), [tariffs, tariffId]);

  const openForCard = useCallback((uid: string) => {
    setCardUid(uid);
    setGuestName('');
    setTariffId((current) => current || defaultTariffId);
    setPaymentMethod('CASH');
    setCustomDurationMin('1');
    setCustomDurationSec('30');
    setCustomPrice('500');
    setError(null);
    setScanOpen(true);
  }, [defaultTariffId]);

  useEffect(() => {
    api<Tariff[]>('/api/tariffs?active=true')
      .then((items) => {
        setTariffs(items);
        const preferred = items.find((item) => item.durationMinutes === 120)?.id ?? items[0]?.id ?? '';
        setDefaultTariffId(preferred);
        setTariffId((current) => current || preferred);
      })
      .catch((err: unknown) => setPageError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, []);

  useEffect(() => {
    if (scanOpen) {
      const id = window.setTimeout(() => nameRef.current?.focus(), 30);
      return () => window.clearTimeout(id);
    }
  }, [scanOpen]);

  useEffect(() => {
    function onScanEvent(event: Event) {
      const uid = (event as CustomEvent<string>).detail;
      if (uid) openForCard(uid);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (scanOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('textarea, input, select') || target?.getAttribute('type') === 'password') return;

      const now = Date.now();
      if (event.key === 'Enter') {
        if (isReaderUid(bufferRef.current)) {
          event.preventDefault();
          event.stopPropagation();
          openForCard(cleanUid(bufferRef.current));
        }
        bufferRef.current = '';
        lastKeyRef.current = 0;
        return;
      }

      if (event.key.length !== 1) {
        if (event.key !== 'Shift') {
          bufferRef.current = '';
          lastKeyRef.current = 0;
        }
        return;
      }

      if (lastKeyRef.current && now - lastKeyRef.current > 180) bufferRef.current = '';
      bufferRef.current += event.key;
      lastKeyRef.current = now;
      if (bufferRef.current.length >= 4 && now - (lastKeyRef.current || now) <= 80) {
        event.preventDefault();
      }
    }

    window.addEventListener(RFID_EVENT, onScanEvent);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener(RFID_EVENT, onScanEvent);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openForCard, scanOpen]);

  function closeModal() {
    if (pending) return;
    setScanOpen(false);
    setError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!guestName.trim()) {
      setError('Введите имя клиента');
      nameRef.current?.focus();
      return;
    }
    if (!tariffId) {
      setError('Выберите тариф');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await api<{ visit: VisitView }>('/api/visits/sell', {
        method: 'POST',
        body: JSON.stringify({
          tariffId,
          paymentMethod,
          guestName: guestName.trim(),
          cardUid: cardUid.trim() || undefined,
          customDurationMinutes: tariff?.isCustom ? toTotalMinutes(customDurationMin, customDurationSec) : undefined,
          customPrice: tariff?.isCustom ? Number(customPrice) : undefined,
        }),
      });
      setLast(result.visit);
      setScanOpen(false);
      setCardUid('');
      setGuestName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось продать билет');
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Продажа билета</h1>
          <p>Приложите карту к считывателю — откроется окно с именем клиента и тарифом.</p>
        </div>
      </div>
      {pageError ? <div className="banner error">{pageError}</div> : null}
      {last ? (
        <div className="banner ok">
          Билет <strong>{last.number}</strong>
          {last.guestName ? <> · {last.guestName}</> : null}
          {' · до '}
          {formatDateTime(last.endsAt)}
          {last.cardUid ? <> · карта {last.cardUid}</> : null}
        </div>
      ) : null}

      <div className="card scan-wait">
        <div className="scan-wait-mark">RF</div>
        <h2>Ожидание карты</h2>
        <p className="muted">Приложите карту к DK-RF202U. После считывания откроется окно оформления.</p>
        <button className="ghost" type="button" onClick={() => openForCard('')}>
          Оформить без карты
        </button>
      </div>

      {scanOpen ? (
        <div className="modal-back" onMouseDown={closeModal}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Оформление билета" onMouseDown={(event) => event.stopPropagation()}>
            <h2>Оформление билета</h2>
            <p className="note">
              {cardUid ? <>Карта: <strong>{cardUid}</strong></> : 'Без карты — укажите имя и тариф'}
            </p>
            <form className="form" onSubmit={onSubmit}>
              <label>
                Имя клиента
                <input
                  ref={nameRef}
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                  placeholder="Например: Али"
                  required
                />
              </label>
              <label>
                Тариф
                <select value={tariffId} onChange={(event) => setTariffId(event.target.value)} required>
                  {tariffs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.isCustom ? '' : ` · ${formatMoney(item.price)}`}
                    </option>
                  ))}
                </select>
              </label>
              {tariff?.isCustom ? (
                <>
                  <div className="duration-fields">
                    <label>
                      Минуты
                      <input type="number" min={0} max={1440} step="0.5" value={customDurationMin} onChange={(event) => setCustomDurationMin(event.target.value)} />
                    </label>
                    <label>
                      Секунды
                      <input type="number" min={0} max={59} step="1" value={customDurationSec} onChange={(event) => setCustomDurationSec(event.target.value)} />
                    </label>
                  </div>
                  <label>
                    Цена
                    <input type="number" min={0.01} step="0.01" value={customPrice} onChange={(event) => setCustomPrice(event.target.value)} required />
                  </label>
                </>
              ) : tariff ? (
                <p className="note">
                  {formatMinutes(tariff.durationMinutes ?? 0)} · {formatMoney(tariff.price)}
                </p>
              ) : null}
              <label>
                Способ оплаты
                <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
                  {Object.entries(paymentLabel).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              {error ? <div className="banner error">{error}</div> : null}
              <div className="modal-actions">
                <button type="button" className="ghost" onClick={closeModal} disabled={pending}>Отмена</button>
                <button className="primary" disabled={pending || !tariffId} type="submit">
                  {pending ? 'Оформляем…' : 'Продать билет'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
