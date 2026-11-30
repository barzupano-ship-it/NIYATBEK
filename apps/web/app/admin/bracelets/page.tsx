'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function LegacyBraceletsRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/sell');
  }, [router]);
  return null;
}
