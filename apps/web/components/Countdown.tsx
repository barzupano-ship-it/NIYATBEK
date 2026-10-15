'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCountdown } from '@/lib/format';

export function Countdown({
  endsAt,
  serverNow,
  running,
  onExpire,
}: {
  endsAt: string;
  serverNow: string;
  running: boolean;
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

  const remainingMs = Math.max(0, new Date(endsAt).getTime() - (now + offset));

  useEffect(() => {
    if (running && remainingMs === 0 && !fired.current) {
      fired.current = true;
      onExpire?.();
    }
  }, [running, remainingMs, onExpire]);

  return <span className="countdown">{formatCountdown(Math.floor(remainingMs / 1000))}</span>;
}
