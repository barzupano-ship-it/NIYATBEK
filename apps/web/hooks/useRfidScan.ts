'use client';

import { useEffect } from 'react';
import { RFID_EVENT } from '@/lib/rfid';

export function useRfidScan(onScan: (uid: string) => void) {
  useEffect(() => {
    function handle(event: Event) {
      const uid = (event as CustomEvent<string>).detail;
      if (uid) onScan(uid);
    }
    window.addEventListener(RFID_EVENT, handle);
    return () => window.removeEventListener(RFID_EVENT, handle);
  }, [onScan]);
}
