'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCountdown, formatMoney } from '@/lib/format';

function calcDebt(overdueSeconds: number, ratePerMinute: string | null | undefined) {
  if (!ratePerMinute || overdueSeconds <= 0) return '0.00';
  const rate = Number(ratePerMinute);
  if (!Number.isFinite(rate) || rate < 0) return '0.00';
  const minutes = Math.ceil(overdueSeconds / 60);
  return (minutes * rate).toFixed(2);
}

export function Countdown({
  endsAt,
  serverNow,
  running,
  ratePerMinute,
  showDebt = false,
  onExpire,
}: {
  endsAt: string;
  serverNow: string;
  running: boolean;
  ratePerMinute?: string | null;
  showDebt?: boolean;
  onExpire?: () => void;
}) {
  const offset = useMemo(() => new Date(serverNow).getTime() - Date.now(), [serverNow]);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);

  useEffect(() => {
    fired.current = false;
  }, [endsAt]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remainingMs = new Date(endsAt).getTime() - (now + offset);
  const remainingSeconds = Math.floor(remainingMs / 1000);
  const overdue = remainingSeconds < 0;
  const overdueSeconds = overdue ? Math.abs(remainingSeconds) : 0;
  const debt = calcDebt(overdueSeconds, ratePerMinute);

  useEffect(() => {
    if (running && remainingSeconds <= 0 && !fired.current) {
      fired.current = true;
      onExpire?.();
    }
  }, [running, remainingSeconds, onExpire]);

  return (
    <span className={`countdown${overdue ? ' expired debt' : ''}`}>
      <span>{overdue ? `+${formatCountdown(overdueSeconds)}` : formatCountdown(Math.max(0, remainingSeconds))}</span>
      {showDebt && overdue ? <span className="debt-amount">долг {formatMoney(debt)}</span> : null}
    </span>
  );
}
