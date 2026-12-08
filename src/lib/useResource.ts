import { useCallback, useEffect, useRef, useState } from 'react';

export interface Resource<T> {
  /** Último dato cargado para la clave actual. Se conserva mientras se recarga. */
  data: T | null;
  /** Error de la última carga. Una actualización automática fallida no lo pisa si ya hay datos. */
  error: unknown;
  /** true mientras no hay respuesta para la clave y la recarga actuales. */
  loading: boolean;
  /** Vuelve a cargar y marca loading hasta que llegue la respuesta. */
  reload: () => void;
}

interface Snapshot<T> { key: string; revision: number; data: T | null; error: unknown }

/**
 * Carga datos con AbortController y descarta las respuestas que llegan tarde.
 * - key: identifica lo que se carga (por ejemplo, el tenant o el id del pedido). Con null no se carga nada.
 *   Al cambiar la clave se descarta lo anterior y se vuelve a cargar.
 * - load: recibe la señal de cancelación y la clave. Puede cambiar en cada render.
 * - refreshMs: si se indica, se actualiza en segundo plano cada N ms mientras la pestaña está visible.
 */
export function useResource<T>(key: string | null, load: (signal: AbortSignal, key: string) => Promise<T>, options: { refreshMs?: number } = {}): Resource<T> {
  const { refreshMs } = options;
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    loadRef.current(controller.signal, key).then(
      data => { if (!controller.signal.aborted) setSnapshot({ key, revision, data, error: null }); },
      error => { if (!controller.signal.aborted) setSnapshot({ key, revision, data: null, error }); },
    );
    return () => controller.abort();
  }, [key, revision]);

  useEffect(() => {
    if (key === null || !refreshMs) return;
    let controller: AbortController | null = null;
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      loadRef.current(current.signal, key).then(
        data => { if (!current.signal.aborted) setSnapshot(previous => previous?.key === key ? { ...previous, data, error: null } : previous); },
        () => { /* Se conservan los últimos datos válidos; la próxima actualización vuelve a intentar. */ },
      );
    }, refreshMs);
    return () => { clearInterval(timer); controller?.abort(); };
  }, [key, refreshMs]);

  const reload = useCallback(() => setRevision(value => value + 1), []);
  const current = key !== null && snapshot?.key === key ? snapshot : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: key !== null && (current === null || current.revision !== revision),
    reload,
  };
}
