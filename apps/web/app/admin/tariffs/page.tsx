'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatMinutes, formatMoney } from '@/lib/format';
import { Tariff } from '@/lib/types';

export default function TariffsPage() {
  const [items, setItems] = useState<Tariff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('45');
  const [price, setPrice] = useState('300');
  const [isCustom, setIsCustom] = useState(false);

  async function load() {
    setItems(await api<Tariff[]>('/api/tariffs'));
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api('/api/tariffs', {
        method: 'POST',
        body: JSON.stringify({
          name,
          isCustom,
          durationMinutes: isCustom ? undefined : Number(duration),
          price: Number(price),
          sortOrder: (items.at(-1)?.sortOrder ?? 0) + 10,
        }),
      });
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить тариф');
    }
  }

  async function save(item: Tariff, patch: Partial<Tariff>) {
    setError(null);
    try {
      await api(`/api/tariffs/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: patch.name ?? item.name,
          isCustom: patch.isCustom ?? item.isCustom,
          durationMinutes: (patch.isCustom ?? item.isCustom) ? undefined : (patch.durationMinutes ?? item.durationMinutes ?? undefined),
          price: Number(patch.price ?? item.price),
          active: patch.active ?? item.active,
          sortOrder: item.sortOrder,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить тариф');
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Тарифы</h1>
          <p>Продолжительность и цена назначаются браслету при регистрации. Сами по себе тарифы не создают продаж.</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      <form className="card form" style={{ padding: 16, marginBottom: 16 }} onSubmit={create}>
        <strong>Новый вариант времени</strong>
        <label>Название<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
        <label><span><input type="checkbox" checked={isCustom} onChange={(event) => setIsCustom(event.target.checked)} /> Произвольная продолжительность</span></label>
        {isCustom ? null : <label>Минуты<input type="number" min={1} value={duration} onChange={(event) => setDuration(event.target.value)} required /></label>}
        <label>Цена<input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></label>
        <button className="primary" type="submit">Добавить тариф</button>
      </form>
      <div className="card">
        <table>
          <thead>
            <tr><th>Название</th><th>Время</th><th>Цена</th><th>Статус</th><th></th></tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <TariffRow key={item.id} item={item} onSave={save} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TariffRow({ item, onSave }: { item: Tariff; onSave: (item: Tariff, patch: Partial<Tariff>) => Promise<void> }) {
  const [price, setPrice] = useState(item.price);
  const [name, setName] = useState(item.name);
  return (
    <tr>
      <td><input value={name} onChange={(event) => setName(event.target.value)} /></td>
      <td>{item.isCustom ? 'Задаётся при выдаче' : formatMinutes(item.durationMinutes ?? 0)}</td>
      <td><input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></td>
      <td>{item.active ? 'Доступен' : 'Скрыт'}</td>
      <td className="actions">
        <button className="tiny primary" onClick={() => void onSave(item, { name, price })}>Сохранить</button>
        <button className="tiny" onClick={() => void onSave(item, { active: !item.active })}>{item.active ? 'Скрыть' : 'Показать'}</button>
      </td>
    </tr>
  );
}
