import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const load = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { createCoalescer } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/lib/coalesce.ts')).toString('base64')}`);
const live = await import(`data:text/javascript;base64,${Buffer.from(load('../src/lib/live.ts')).toString('base64')}`);

/** Reloj manual: el tiempo solo avanza con `advance`. */
function fakeClock() {
  let now = 0; let nextId = 1; const timers = new Map();
  return {
    now: () => now,
    setTimeout: (callback, ms) => { const id = nextId++; timers.set(id, { at: now + ms, callback }); return id; },
    clearTimeout: id => { timers.delete(id); },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].callback();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

test('a burst of events becomes a single call after the quiet period', () => {
  const clock = fakeClock(); let calls = 0;
  const burst = createCoalescer(() => calls++, { quietMs: 300, maxWaitMs: 1500 }, clock);
  burst.push(); clock.advance(100); burst.push(); clock.advance(100); burst.push();
  clock.advance(299);
  assert.equal(calls, 0);
  clock.advance(1);
  assert.equal(calls, 1);
  clock.advance(5000);
  assert.equal(calls, 1);
});

test('separate bursts make separate calls', () => {
  const clock = fakeClock(); let calls = 0;
  const burst = createCoalescer(() => calls++, { quietMs: 300 }, clock);
  burst.push(); clock.advance(300);
  burst.push(); clock.advance(300);
  assert.equal(calls, 2);
});

test('a burst that never goes quiet still fires by the maximum wait', () => {
  const clock = fakeClock(); const firedAt = [];
  const burst = createCoalescer(() => firedAt.push(clock.now()), { quietMs: 300, maxWaitMs: 1000 }, clock);
  for (let t = 0; t < 2500; t += 100) { burst.push(); clock.advance(100); }
  assert.ok(firedAt.length >= 2, `fired ${firedAt.length} times`);
  assert.equal(firedAt[0], 1000);
});

test('flush fires at once only when something is pending, and cancel drops it', () => {
  const clock = fakeClock(); let calls = 0;
  const burst = createCoalescer(() => calls++, { quietMs: 300 }, clock);
  burst.flush();
  assert.equal(calls, 0);
  burst.push(); burst.flush();
  assert.equal(calls, 1);
  assert.equal(clock.pending(), 0);
  burst.push(); burst.cancel(); clock.advance(10_000);
  assert.equal(calls, 1);
});

test('live signals reach every listener until it unsubscribes', () => {
  const seen = [];
  const stop = live.subscribeLive(signal => seen.push(['a', signal]));
  const stopB = live.subscribeLive(signal => seen.push(['b', signal]));
  live.emitLive('change'); stop(); live.emitLive('resync'); stopB();
  live.emitLive('change');
  assert.deepEqual(seen, [['a', 'change'], ['b', 'change'], ['b', 'resync']]);
});
