'use client';

import { useEffect, useState } from 'react';

/**
 * Reads the current URL query string on the client without requiring a
 * Suspense boundary (unlike next/navigation's useSearchParams).
 */
export function useQueryParams(): URLSearchParams | null {
  const [params, setParams] = useState<URLSearchParams | null>(null);
  useEffect(() => {
    const sync = () => setParams(new URLSearchParams(window.location.search));
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  return params;
}
