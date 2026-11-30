'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { formatDateTimeFull } from '@/lib/format';
import {
  canAccess,
  DEFAULT_STAFF_PERMISSIONS,
  PERMISSION_LABELS,
  PERMISSIONS,
  Permission,
} from '@/lib/permissions';

type Employee = {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF' | string;
  active: boolean;
  permissions: string[];
  createdAt: string;
};

const roleLabel: Record<string, string> = {
  ADMIN: 'Администратор',
  STAFF: 'Сотрудник',
};

function PermissionChecks({
  value,
  onChange,
  disabled,
}: {
  value: Permission[];
  onChange: (next: Permission[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="permission-grid">
      {PERMISSIONS.map((key) => {
        const checked = value.includes(key);
        return (
          <label key={key} className={`permission-item${checked ? ' on' : ''}`}>
            <input
              type="checkbox"
              disabled={disabled}
              checked={checked}
              onChange={(event) => {
                if (event.target.checked) onChange([...value, key]);
                else onChange(value.filter((item) => item !== key));
              }}
            />
            <span>{PERMISSION_LABELS[key]}</span>
          </label>
        );
      })}
    </div>
  );
}

export default function EmployeesPage() {
  const router = useRouter();
  const me = getUser();
  const [items, setItems] = useState<Employee[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'STAFF'>('STAFF');
  const [permissions, setPermissions] = useState<Permission[]>([...DEFAULT_STAFF_PERMISSIONS]);
  const [pending, setPending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPermissions, setEditPermissions] = useState<Permission[]>([]);

  const load = useCallback(async () => {
    const result = await api<{ items: Employee[] }>('/api/users');
    setItems(result.items);
  }, []);

  useEffect(() => {
    if (!canAccess(me, 'EMPLOYEES')) {
      router.replace('/admin/sell');
      return;
    }
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Ошибка загрузки'));
  }, [load, me, router]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          password,
          role,
          active: true,
          permissions: role === 'ADMIN' ? [...PERMISSIONS] : permissions,
        }),
      });
      setName('');
      setEmail('');
      setPassword('');
      setRole('STAFF');
      setPermissions([...DEFAULT_STAFF_PERMISSIONS]);
      setNotice('Сотруднику выдан доступ');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать сотрудника');
    } finally {
      setPending(false);
    }
  }

  async function patch(id: string, body: Record<string, unknown>, okMessage: string) {
    setError(null);
    setNotice(null);
    try {
      await api(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNotice(okMessage);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить');
    }
  }

  async function resetPassword(item: Employee) {
    const next = window.prompt(`Новый пароль для ${item.name}`);
    if (!next || next.trim().length < 6) {
      setError('Пароль должен быть не короче 6 символов');
      return;
    }
    await patch(item.id, { password: next.trim() }, `Пароль для ${item.name} обновлён`);
  }

  async function savePermissions(item: Employee) {
    await patch(item.id, { permissions: editPermissions }, `Доступы ${item.name} обновлены`);
    setEditingId(null);
  }

  if (!canAccess(me, 'EMPLOYEES')) return null;

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Сотрудники</h1>
          <p>Выдавайте и отключайте доступ к отдельным функциям системы.</p>
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner ok">{notice}</div> : null}

      <form className="card form" style={{ padding: 16, marginBottom: 16 }} onSubmit={create}>
        <strong>Выдать доступ</strong>
        <label>
          Имя
          <input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Али" />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            placeholder="cashier@smartpark.local"
          />
        </label>
        <label>
          Пароль
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={6}
            placeholder="минимум 6 символов"
          />
        </label>
        <label>
          Роль
          <select
            value={role}
            onChange={(event) => {
              const next = event.target.value as 'ADMIN' | 'STAFF';
              setRole(next);
              if (next === 'ADMIN') setPermissions([...PERMISSIONS]);
              else setPermissions([...DEFAULT_STAFF_PERMISSIONS]);
            }}
          >
            <option value="STAFF">Сотрудник</option>
            <option value="ADMIN">Администратор</option>
          </select>
        </label>
        <div>
          <strong style={{ display: 'block', marginBottom: 8 }}>Функции</strong>
          <PermissionChecks
            value={permissions}
            disabled={role === 'ADMIN'}
            onChange={setPermissions}
          />
          {role === 'ADMIN' ? <p className="note">Администратор получает все функции автоматически.</p> : null}
        </div>
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Создаём…' : 'Дать доступ'}
        </button>
      </form>

      <div className="card table-scroll">
        <table>
          <thead>
            <tr>
              <th>Сотрудник</th>
              <th>Роль / статус</th>
              <th>Доступы к функциям</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td className="empty" colSpan={4}>Сотрудников пока нет</td></tr>
            ) : items.map((item) => {
              const editing = editingId === item.id;
              const perms = (item.permissions ?? []) as Permission[];
              return (
                <tr key={item.id}>
                  <td className="stack">
                    <strong>{item.name}</strong>
                    <span className="muted">{item.email}</span>
                    <span className="muted">с {formatDateTimeFull(item.createdAt)}</span>
                  </td>
                  <td className="stack">
                    <span>{roleLabel[item.role] ?? item.role}</span>
                    <span className={`badge ${item.active ? 'ACTIVE' : 'BLOCKED'}`}>
                      {item.active ? 'Доступ есть' : 'Отключён'}
                    </span>
                  </td>
                  <td>
                    {editing ? (
                      <PermissionChecks
                        value={editPermissions}
                        disabled={item.role === 'ADMIN'}
                        onChange={setEditPermissions}
                      />
                    ) : (
                      <div className="permission-tags">
                        {perms.length === 0 ? <span className="muted">Нет функций</span> : null}
                        {perms.map((key) => (
                          <span key={key} className="permission-tag">{PERMISSION_LABELS[key] ?? key}</span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="actions">
                    {editing ? (
                      <>
                        <button className="tiny primary" type="button" onClick={() => void savePermissions(item)}>
                          Сохранить доступы
                        </button>
                        <button className="tiny" type="button" onClick={() => setEditingId(null)}>Отмена</button>
                      </>
                    ) : (
                      <button
                        className="tiny primary"
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditPermissions([...(item.permissions as Permission[])]);
                        }}
                      >
                        Настроить функции
                      </button>
                    )}
                    <button
                      className="tiny"
                      type="button"
                      onClick={() =>
                        void patch(
                          item.id,
                          { role: item.role === 'ADMIN' ? 'STAFF' : 'ADMIN' },
                          `Роль ${item.name} изменена`,
                        )
                      }
                    >
                      {item.role === 'ADMIN' ? 'Сделать сотрудником' : 'Сделать админом'}
                    </button>
                    <button className="tiny" type="button" onClick={() => void resetPassword(item)}>
                      Сменить пароль
                    </button>
                    <button
                      className={`tiny ${item.active ? 'danger' : 'primary'}`}
                      type="button"
                      onClick={() =>
                        void patch(
                          item.id,
                          { active: !item.active },
                          item.active ? `Доступ ${item.name} отключён` : `Доступ ${item.name} включён`,
                        )
                      }
                    >
                      {item.active ? 'Отключить вход' : 'Включить вход'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
