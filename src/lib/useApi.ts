import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';

interface State<T> {
  /** The path this result belongs to. */
  path: string | null;
  data: T | null;
  error: ApiError | null;
}

/**
 * Loads `path` on mount and whenever it changes. Pass null to skip loading.
 *
 * Results are stored together with the path they came from, so `loading` is
 * simply "the stored result is for a different path". A `reload()` of the same
 * path keeps the current data on screen while refreshing. The in-flight request
 * is aborted when the path changes, so a slow old response can't overwrite a
 * newer one.
 */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<State<T>>({ path: null, data: null, error: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal })
      .then((data) => setState({ path, data, error: null }))
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        const error = err instanceof ApiError ? err : new ApiError(0, 'unknown', 'Something went wrong');
        setState((prev) => ({ path, data: prev.path === path ? prev.data : null, error }));
      });
    return () => controller.abort();
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = state.path === path;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: path !== null && !current,
    reload,
  };
}
