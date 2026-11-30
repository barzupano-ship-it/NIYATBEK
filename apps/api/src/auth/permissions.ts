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

export const ALL_PERMISSIONS: Permission[] = [...PERMISSIONS];

export const DEFAULT_STAFF_PERMISSIONS: Permission[] = ['SELL', 'ACTIVE', 'ACCOUNTING'];

export function normalizePermissions(input?: string[] | null, role?: string): Permission[] {
  if (role === 'ADMIN') return [...ALL_PERMISSIONS];
  const allowed = new Set<Permission>(PERMISSIONS);
  const list = (input ?? [])
    .map((item) => String(item).trim().toUpperCase())
    .filter((item): item is Permission => allowed.has(item as Permission));
  return [...new Set(list)];
}

export function hasPermission(user: { role?: string; permissions?: string[] | null }, permission: Permission) {
  if (user.role === 'ADMIN') return true;
  return (user.permissions ?? []).includes(permission);
}
