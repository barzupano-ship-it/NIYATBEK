export const PERMISSIONS = [
  'SELL',
  'ACTIVE',
  'TARIFFS',
  'ACCOUNTING',
  'ACCOUNTING_RESET',
  'EMPLOYEES',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  SELL: 'Продажа билетов',
  ACTIVE: 'Активные билеты',
  TARIFFS: 'Тарифы',
  ACCOUNTING: 'Бухгалтерия',
  ACCOUNTING_RESET: 'Сброс бухгалтерии',
  EMPLOYEES: 'Сотрудники и доступы',
};

export const DEFAULT_STAFF_PERMISSIONS: Permission[] = ['SELL', 'ACTIVE', 'ACCOUNTING'];

export function canAccess(
  user: { role?: string; permissions?: string[] } | null | undefined,
  permission: Permission,
) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return (user.permissions ?? []).includes(permission);
}

export function firstAllowedPath(user: { role?: string; permissions?: string[] } | null | undefined) {
  if (canAccess(user, 'EMPLOYEES')) return '/admin/employees';
  if (canAccess(user, 'SELL')) return '/admin/sell';
  if (canAccess(user, 'ACTIVE')) return '/admin/active';
  if (canAccess(user, 'ACCOUNTING')) return '/admin/accounting';
  if (canAccess(user, 'TARIFFS')) return '/admin/tariffs';
  return '/login';
}
