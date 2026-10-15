export type BraceletStatus = 'READY' | 'ACTIVE' | 'EXPIRED' | 'BLOCKED';
export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';

export type Tariff = {
  id: string;
  name: string;
  durationMinutes: number | null;
  price: string;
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
  braceletId?: string | null;
  braceletNumber?: string | null;
  braceletUid?: string | null;
  sessionId?: string | null;
  extensionId?: string | null;
  extensionMinutes?: number | null;
  createdAt: string;
  session?: {
    id: string;
    status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
    plannedDurationMinutes: number;
    startedAt: string;
    endsAt: string;
    endedAt: string | null;
    returnedAt: string | null;
    activatedByName: string | null;
  } | null;
};

export type SessionView = {
  id: string;
  braceletId: string;
  number: string;
  uid: string | null;
  status: BraceletStatus;
  sessionStatus: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  plannedDurationMinutes: number;
  extensionMinutes: number;
  startedAt: string;
  endsAt: string;
  endedAt: string | null;
  returnedAt: string | null;
  remainingSeconds: number;
  activatedBy: { id: string; name: string };
  returnedBy: { id: string; name: string } | null;
  sale: Sale | null;
  extensions: Array<{
    id: string;
    addedMinutes: number;
    previousEndsAt: string;
    newEndsAt: string;
    createdAt: string;
    createdBy: { id: string; name: string };
    sale: Sale | null;
  }>;
};

export type Bracelet = {
  id: string;
  number: string;
  uid: string | null;
  status: BraceletStatus;
  comment: string | null;
  assignedDurationMinutes: number;
  assignedPrice: string;
  tariff: {
    id: string;
    name: string;
    durationMinutes: number | null;
    price: string;
    isCustom: boolean;
  } | null;
  activeSession: SessionView | null;
  createdAt: string;
};

export type BraceletDetails = Bracelet & {
  serverNow: string;
  history: SessionView[];
};
