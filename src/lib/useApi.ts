import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

interface Loaded<T> {
  path: string;
  data?: T;
  error?: unknown;
}

/** Loads a GET endpoint. Pass null to wait. `reload` keeps the old data on screen while it refreshes. */
export function useApi<T>(path: string | null) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    api
      .get<T>(path, controller.signal)
      .then((data) => setLoaded({ path, data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ path, error });
      });
    return () => controller.abort();
  }, [path, version]);

  // Results for a previous path are ignored, so one ride's data never shows under another's address.
  const current = loaded?.path === path ? loaded : null;
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: current?.data, error: current?.error, loading: path !== null && !current, reload };
}
