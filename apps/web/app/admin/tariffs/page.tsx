'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { splitDuration, toTotalMinutes } from '@/lib/duration';
import { formatMinutes, formatMoney } from '@/lib/format';
import { canAccess, firstAllowedPath } from '@/lib/permissions';
import { Tariff } from '@/lib/types';

export default function TariffsPage() {
  const router = useRouter();
  const me = getUser();
  const [items, setItems] = useState<Tariff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [durationMin, setDurationMin] = useState('45');
  const [durationSec, setDurationSec] = useState('0');
  const [price, setPrice] = useState('300');
  const [debtPerMinute, setDebtPerMinute] = useState('1.5');
  const [isCustom, setIsCustom] = useState(false);

  async function load() {
    setItems(await api<Tariff[]>('/api/tariffs'));
  }

  useEffect(() => {
    if (!canAccess(me, 'TARIFFS')) {
      router.replace(firstAllowedPath(me));
      return;
    }
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, [me, router]);

  if (!canAccess(me, 'TARIFFS')) return null;

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const durationMinutes = isCustom ? undefined : toTotalMinutes(durationMin, durationSec);
      if (!isCustom && (!durationMinutes || durationMinutes < 1 / 60)) {
        setError('Укажите время тарифа (минуты и/или секунды)');
        return;
      }
      await api('/api/tariffs', {
        method: 'POST',
        body: JSON.stringify({
          name,
          isCustom,
          durationMinutes,
          price: Number(price),
          debtPerMinute: Number(debtPerMinute),
          sortOrder: (items.at(-1)?.sortOrder ?? 0) + 10,
        }),
      });
      setName('');
      setNotice('Тариф добавлен');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить тариф');
    }
  }

  async function save(item: Tariff, patch: Partial<Tariff> & { durationMinutes?: number }) {
    setError(null);
    setNotice(null);
    try {
      await api(`/api/tariffs/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: patch.name ?? item.name,
          isCustom: patch.isCustom ?? item.isCustom,
          durationMinutes: (patch.isCustom ?? item.isCustom)
            ? undefined
            : (patch.durationMinutes ?? item.durationMinutes ?? undefined),
          price: Number(patch.price ?? item.price),
          debtPerMinute: Number(patch.debtPerMinute ?? item.debtPerMinute),
          active: patch.active ?? item.active,
          sortOrder: item.sortOrder,
        }),
      });
      setNotice('Тариф сохранён');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить тариф');
    }
  }

  async function remove(item: Tariff) {
    if (!window.confirm(`Удалить тариф «${item.name}»?`)) return;
    setError(null);
    setNotice(null);
    try {
      await api(`/api/tariffs/${item.id}`, { method: 'DELETE' });
      setNotice(`Тариф «${item.name}» удалён`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить тариф');
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Тарифы</h1>
          <p>Можно задавать минуты, секунды и дробные цены (0.5, 1.5…).</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}
      <form className="card form" style={{ padding: 16, marginBottom: 16 }} onSubmit={create}>
        <strong>Новый вариант времени</strong>
        <label>Название<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
        <label><span><input type="checkbox" checked={isCustom} onChange={(event) => setIsCustom(event.target.checked)} /> Произвольная продолжительность</span></label>
        {isCustom ? null : (
          <div className="duration-fields">
            <label>Минуты<input type="number" min={0} step="0.5" value={durationMin} onChange={(event) => setDurationMin(event.target.value)} /></label>
            <label>Секунды<input type="number" min={0} max={59} step="1" value={durationSec} onChange={(event) => setDurationSec(event.target.value)} /></label>
          </div>
        )}
        <label>Цена билета<input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></label>
        <label>Цена задолженности / мин<input type="number" min={0} step="0.01" value={debtPerMinute} onChange={(event) => setDebtPerMinute(event.target.value)} required /></label>
        <button className="primary" type="submit">Добавить тариф</button>
      </form>
      <div className="card table-scroll">
        <table>
          <thead>
            <tr>
              <th>Название</th>
              <th>Время</th>
              <th>Цена билета</th>
              <th>Задолженность / мин</th>
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <TariffRow key={item.id} item={item} onSave={save} onRemove={remove} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TariffRow({
  item,
  onSave,
  onRemove,
}: {
  item: Tariff;
  onSave: (item: Tariff, patch: Partial<Tariff> & { durationMinutes?: number }) => Promise<void>;
  onRemove: (item: Tariff) => Promise<void>;
}) {
  const split = splitDuration(item.durationMinutes);
  const [price, setPrice] = useState(item.price);
  const [debt, setDebt] = useState(item.debtPerMinute);
  const [name, setName] = useState(item.name);
  const [minutes, setMinutes] = useState(String(split.minutes));
  const [seconds, setSeconds] = useState(String(split.seconds));

  useEffect(() => {
    const next = splitDuration(item.durationMinutes);
    setPrice(item.price);
    setDebt(item.debtPerMinute);
    setName(item.name);
    setMinutes(String(next.minutes));
    setSeconds(String(next.seconds));
  }, [item.id, item.price, item.debtPerMinute, item.name, item.durationMinutes]);

  return (
    <tr>
      <td><input value={name} onChange={(event) => setName(event.target.value)} /></td>
      <td>
        {item.isCustom ? (
          'Задаётся при выдаче'
        ) : (
          <div className="duration-fields compact">
            <input type="number" min={0} step="0.5" value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-label="Минуты" />
            <span className="muted">мин</span>
            <input type="number" min={0} max={59} step="1" value={seconds} onChange={(event) => setSeconds(event.target.value)} aria-label="Секунды" />
            <span className="muted">сек</span>
            <div className="muted" style={{ fontSize: 12 }}>{formatMinutes(item.durationMinutes ?? 0)}</div>
          </div>
        )}
      </td>
      <td><input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></td>
      <td>
        <input type="number" min={0} step="0.01" value={debt} onChange={(event) => setDebt(event.target.value)} />
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{formatMoney(item.debtPerMinute)} / мин</div>
      </td>
      <td>{item.active ? 'Доступен' : 'Скрыт'}</td>
      <td className="actions">
        <button
          className="tiny primary"
          onClick={() =>
            void onSave(item, {
              name,
              price,
              debtPerMinute: debt,
              durationMinutes: item.isCustom ? undefined : toTotalMinutes(minutes, seconds),
            })
          }
        >
          Сохранить
        </button>
        <button className="tiny" onClick={() => void onSave(item, { active: !item.active })}>{item.active ? 'Скрыть' : 'Показать'}</button>
        <button className="tiny danger" onClick={() => void onRemove(item)}>Удалить</button>
      </td>
    </tr>
  );
}
