import type { BrowserContext, Page } from '@playwright/test';

/** Lo que una pestaña hizo con el canal de Realtime, visto desde los mensajes del WebSocket. */
export interface RealtimeLog {
  /** Conexiones WebSocket al servicio de Realtime que se abrieron. */
  sockets: number;
  /** Conexiones que llegaron a abrirse y a recibir algún mensaje del servidor. */
  answered: number;
  /** Uniones (`phx_join`) y salidas (`phx_leave`) de canales de la app (`realtime:pos:…`). */
  joins: string[];
  leaves: string[];
  /** Veces que el servidor confirmó la suscripción a los cambios de la base. */
  subscribed: number;
  /** Eventos de cambios de la base que llegaron a esta pestaña (`postgres_changes`), con su tabla y tipo. */
  changes: { table: string; type: string }[];
  /** Todo mensaje recibido, para depurar. */
  received: number;
}

type Phoenix = { topic: string; event: string; payload: unknown };

/** Phoenix manda objetos (vsn 1) o listas [join_ref, ref, topic, event, payload] (vsn 2). */
function parse(payload: string | Buffer): Phoenix | null {
  try {
    const value: unknown = JSON.parse(typeof payload === 'string' ? payload : payload.toString('utf8'));
    if (Array.isArray(value)) return { topic: String(value[2]), event: String(value[3]), payload: value[4] };
    if (typeof value === 'object' && value !== null) return value as Phoenix;
  } catch { /* mensaje binario o ajeno */ }
  return null;
}

/** Empieza a observar los WebSocket de Realtime de la pestaña. Hay que llamarlo antes de ingresar. */
export function trackRealtime(page: Page): RealtimeLog {
  const log: RealtimeLog = { sockets: 0, answered: 0, joins: [], leaves: [], subscribed: 0, changes: [], received: 0 };
  page.on('websocket', socket => {
    if (!/\/realtime\/v1\/websocket/.test(socket.url())) return;
    log.sockets++;
    let answered = false;
    socket.on('framesent', ({ payload }) => {
      const message = parse(payload);
      if (!message?.topic.startsWith('realtime:pos:')) return;
      if (message.event === 'phx_join') log.joins.push(message.topic);
      if (message.event === 'phx_leave') log.leaves.push(message.topic);
    });
    socket.on('framereceived', ({ payload }) => {
      log.received++;
      if (!answered) { answered = true; log.answered++; }
      const message = parse(payload);
      if (!message) return;
      const body = message.payload as { data?: { table?: string; type?: string }; response?: unknown } | undefined;
      if (message.event === 'postgres_changes' && body?.data) log.changes.push({ table: String(body.data.table), type: String(body.data.type) });
      if (JSON.stringify(message.payload ?? '').includes('Subscribed to PostgreSQL')) log.subscribed++;
    });
  });
  return log;
}

/**
 * Corta Realtime por completo: las peticiones HTTP a /realtime/ se abortan y los WebSocket se cierran apenas se abren, sin
 * llegar nunca al servidor. Devuelve cuántos intentos cortó, para que la prueba compruebe que el corte fue real.
 */
export async function blockRealtime(context: BrowserContext) {
  const cut = { http: 0, sockets: 0 };
  await context.route('**/realtime/**', route => { cut.http++; return route.abort(); });
  await context.routeWebSocket(/\/realtime\//, socket => { cut.sockets++; void socket.close({ code: 1008, reason: 'bloqueado por la prueba' }); });
  return cut;
}
