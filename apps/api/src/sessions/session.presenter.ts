import { PaymentMethod, Prisma, SessionStatus } from '@prisma/client';
import { money } from '../common/money';
import { remainingSeconds } from '../common/remaining';

const sessionInclude = {
  bracelet: true,
  activatedBy: true,
  returnedBy: true,
  sale: { include: { employee: true } },
  extensions: {
    include: { createdBy: true, sale: { include: { employee: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.SessionInclude;

export const sessionIncludeArgs = sessionInclude;

export type SessionRecord = Prisma.SessionGetPayload<{ include: typeof sessionInclude }>;

function presentSale(sale: NonNullable<SessionRecord['sale']> | NonNullable<SessionRecord['extensions'][number]['sale']>) {
  return {
    id: sale.id,
    kind: sale.kind,
    amount: money(sale.amount) as string,
    paymentMethod: sale.paymentMethod as PaymentMethod,
    description: sale.description,
    employeeId: sale.employeeId,
    employeeName: sale.employee?.name ?? null,
    createdAt: sale.createdAt.toISOString(),
  };
}

export function presentSession(session: SessionRecord, now: Date) {
  const extensionMinutes = session.extensions.reduce((sum, item) => sum + item.addedMinutes, 0);
  return {
    id: session.id,
    braceletId: session.braceletId,
    number: session.bracelet.number,
    uid: session.bracelet.uid,
    status: session.bracelet.status,
    sessionStatus: session.status,
    plannedDurationMinutes: session.plannedDurationMinutes,
    extensionMinutes,
    startedAt: session.startedAt.toISOString(),
    endsAt: session.endsAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    returnedAt: session.returnedAt?.toISOString() ?? null,
    remainingSeconds: session.status === SessionStatus.ACTIVE ? remainingSeconds(session.endsAt, now) : 0,
    activatedBy: { id: session.activatedBy.id, name: session.activatedBy.name },
    returnedBy: session.returnedBy ? { id: session.returnedBy.id, name: session.returnedBy.name } : null,
    sale: session.sale ? presentSale(session.sale) : null,
    extensions: session.extensions.map((item) => ({
      id: item.id,
      addedMinutes: item.addedMinutes,
      previousEndsAt: item.previousEndsAt.toISOString(),
      newEndsAt: item.newEndsAt.toISOString(),
      createdAt: item.createdAt.toISOString(),
      createdBy: { id: item.createdBy.id, name: item.createdBy.name },
      sale: item.sale ? presentSale(item.sale) : null,
    })),
  };
}
