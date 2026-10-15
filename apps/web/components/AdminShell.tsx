'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clearSession, getUser } from '@/lib/api';

const links = [
  { href: '/admin/bracelets', label: 'Браслеты' },
  { href: '/admin/active', label: 'Активные браслеты' },
  { href: '/admin/tariffs', label: 'Тарифы' },
  { href: '/admin/accounting', label: 'Бухгалтерия' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = getUser();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="mark">SP</div>
          <div>
            <strong>SmartPark</strong>
            <small>Операторская</small>
          </div>
        </div>
        <nav className="nav">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={pathname === link.href ? 'active' : ''}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="user">
          <div>{user?.name ?? 'Администратор'}</div>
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
      <main className={pathname === '/admin/accounting' ? 'content content-wide' : 'content'}>{children}</main>
    </div>
  );
}
