'use client';

import { useEffect } from 'react';
import { emitRfidScan, isReaderUid } from '@/lib/rfid';

const FAST_MS = 80;
const RESET_MS = 180;

export function RfidListener() {
  useEffect(() => {
    let buffer = '';
    let last = 0;

    function reset() {
      buffer = '';
      last = 0;
    }

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('textarea') || target?.getAttribute('type') === 'password') return;

      const now = Date.now();
      if (event.key === 'Enter') {
        if (isReaderUid(buffer)) {
          event.preventDefault();
          event.stopPropagation();
          emitRfidScan(buffer);
        }
        reset();
        return;
      }

      if (event.key.length !== 1) {
        if (event.key !== 'Shift') reset();
        return;
      }

      if (last && now - last > RESET_MS) buffer = '';
      const fast = last !== 0 && now - last <= FAST_MS;
      buffer += event.key;
      last = now;

      if (fast && buffer.length >= 4) {
        event.preventDefault();
      }
    }

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return null;
}
