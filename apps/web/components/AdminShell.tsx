'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { RfidListener } from '@/components/RfidListener';
import { clearSession, getUser } from '@/lib/api';
import { canAccess, Permission } from '@/lib/permissions';

const allLinks: Array<{ href: string; label: string; permission: Permission }> = [
  { href: '/admin/sell', label: 'Продажа', permission: 'SELL' },
  { href: '/admin/active', label: 'Активные', permission: 'ACTIVE' },
  { href: '/admin/tariffs', label: 'Тарифы', permission: 'TARIFFS' },
  { href: '/admin/stats', label: 'Статистика', permission: 'ACCOUNTING' },
  { href: '/admin/accounting', label: 'Бухгалтерия', permission: 'ACCOUNTING' },
  { href: '/admin/employees', label: 'Сотрудники', permission: 'EMPLOYEES' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = getUser();
  const links = allLinks.filter((link) => canAccess(user, link.permission));

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="mark">SP</div>
          <div>
            <strong>SmartPark</strong>
            <small>{user?.role === 'ADMIN' ? 'Админ-панель' : 'Касса'}</small>
          </div>
        </div>
        <nav className="nav">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={pathname === link.href ? 'active' : ''}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="reader">
          <strong>DK-RF202U</strong>
          <small>Приложите карту к считывателю — номер попадёт в программу</small>
        </div>
        <div className="user">
          <div>{user?.name ?? 'Пользователь'}</div>
          <small style={{ opacity: 0.75 }}>{user?.role === 'ADMIN' ? 'Администратор' : 'Сотрудник'}</small>
          <button
            className="ghost"
            style={{ marginTop: 10, color: 'white' }}
            onClick={() => {
              clearSession();
              router.replace('/login');
            }}
          >
            Выйти
          </button>
        </div>
      </aside>
      <main
        className={
          pathname === '/admin/accounting' || pathname === '/admin/employees' || pathname === '/admin/stats'
            ? 'content content-wide'
            : 'content'
        }
      >
        {children}
      </main>
      <RfidListener />
    </div>
  );
}
