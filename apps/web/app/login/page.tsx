'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, setSession, AuthUser } from '@/lib/api';
import { firstAllowedPath } from '@/lib/permissions';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@smartpark.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSession(result.accessToken, result.user);
      router.replace(firstAllowedPath(result.user));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-wrap">
      <form className="card login form" onSubmit={onSubmit}>
        <div className="brand">
          <div className="mark">SP</div>
          <div>
            <strong>SmartPark</strong>
            <small>Касса</small>
          </div>
        </div>
        <h1>Вход</h1>
        <label>
          Email
          <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
        </label>
        <label>
          Пароль
          <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required />
        </label>
        {error ? <div className="banner error">{error}</div> : null}
        <button className="primary" disabled={pending} type="submit">
          {pending ? 'Входим…' : 'Войти'}
        </button>
        <p className="note">Локальный администратор: admin@smartpark.local / admin123</p>
      </form>
    </main>
  );
}
