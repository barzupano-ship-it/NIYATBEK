'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { RfidListener } from '@/components/RfidListener';
import { clearSession, getUser } from '@/lib/api';
import { canAccess, Permission } from '@/lib/permissions';

const STORAGE_KEY = 'smartpark.sidebarCollapsed';

const allLinks: Array<{ href: string; label: string; short: string; permission: Permission }> = [
  { href: '/admin/sell', label: 'Продажа', short: 'Пр', permission: 'SELL' },
  { href: '/admin/active', label: 'Активные', short: 'Ак', permission: 'ACTIVE' },
  { href: '/admin/tariffs', label: 'Тарифы', short: 'Тр', permission: 'TARIFFS' },
  { href: '/admin/stats', label: 'Статистика', short: 'Ст', permission: 'ACCOUNTING' },
  { href: '/admin/accounting', label: 'Бухгалтерия', short: 'Бу', permission: 'ACCOUNTING' },
  { href: '/admin/employees', label: 'Сотрудники', short: 'Сот', permission: 'EMPLOYEES' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = getUser();
  const links = allLinks.filter((link) => canAccess(user, link.permission));
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === '1') setCollapsed(true);
      else if (saved === null && window.matchMedia('(max-width: 900px)').matches) setCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return (
    <div className={`shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <div className="mark">SP</div>
            <div className="sidebar-label">
              <strong>SmartPark</strong>
              <small>{user?.role === 'ADMIN' ? 'Админ-панель' : 'Касса'}</small>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            title={collapsed ? 'Развернуть' : 'Свернуть'}
            onClick={toggleCollapsed}
          >
            {collapsed ? '›' : '‹'}
          </button>
        </div>
        <nav className="nav">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={pathname === link.href ? 'active' : ''}
              title={link.label}
            >
              <span className="nav-short">{link.short}</span>
              <span className="sidebar-label">{link.label}</span>
            </Link>
          ))}
        </nav>
        <div className="reader sidebar-label">
          <strong>DK-RF202U</strong>
          <small>Приложите карту к считывателю — номер попадёт в программу</small>
        </div>
        <div className="user">
          <div className="sidebar-label">{user?.name ?? 'Пользователь'}</div>
          <small className="sidebar-label" style={{ opacity: 0.75 }}>
            {user?.role === 'ADMIN' ? 'Администратор' : 'Сотрудник'}
          </small>
          <button
            className="ghost"
            style={{ marginTop: 10, color: 'white' }}
            title="Выйти"
            onClick={() => {
              clearSession();
              router.replace('/login');
            }}
          >
            <span className="nav-short">Вых</span>
            <span className="sidebar-label">Выйти</span>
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
