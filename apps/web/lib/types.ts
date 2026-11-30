export type VisitStatus = 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';

export type Tariff = {
  id: string;
  name: string;
  durationMinutes: number | null;
  price: string;
  debtPerMinute: string;
  isCustom: boolean;
  active: boolean;
  sortOrder: number;
};

export type Sale = {
  id: string;
  kind: 'TICKET' | 'EXTENSION';
  amount: string;
  paymentMethod: PaymentMethod;
  description: string;
  employeeId: string;
  employeeName: string | null;
  employeeEmail?: string | null;
  visitId?: string | null;
  visitNumber?: string | null;
  guestName?: string | null;
  cardUid?: string | null;
  cardUseCount?: number;
  cardReused?: boolean;
  extensionId?: string | null;
  extensionMinutes?: number | null;
  createdAt: string;
  visit?: {
    id: string;
    number: string;
    guestName?: string | null;
    cardUid?: string | null;
    status: VisitStatus;
    plannedDurationMinutes: number;
    startedAt: string;
    endsAt: string;
    endedAt: string | null;
    openedByName: string | null;
  } | null;
};

export type VisitView = {
  id: string;
  number: string;
  guestName: string | null;
  cardUid: string | null;
  status: VisitStatus;
  plannedDurationMinutes: number;
  extensionMinutes: number;
  startedAt: string;
  endsAt: string;
  endedAt: string | null;
  remainingSeconds: number;
  overdueSeconds: number;
  ratePerMinute: string | null;
  debtAmount: string;
  tariff: {
    id: string;
    name: string;
    durationMinutes: number | null;
    price: string;
    debtPerMinute: string;
  } | null;
  openedBy: { id: string; name: string };
  closedBy: { id: string; name: string } | null;
  sale: {
    id: string;
    kind: 'TICKET' | 'EXTENSION';
    amount: string;
    paymentMethod: PaymentMethod;
    description: string;
    createdAt: string;
  } | null;
  extensions: Array<{
    id: string;
    addedMinutes: number;
    previousEndsAt: string;
    newEndsAt: string;
    createdAt: string;
    createdBy: { id: string; name: string };
    sale: {
      id: string;
      amount: string;
      paymentMethod: PaymentMethod;
      description: string;
      createdAt: string;
    } | null;
  }>;
};
