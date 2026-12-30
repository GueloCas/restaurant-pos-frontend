import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/lib/chime.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { createChime, chimeNotes, chimeStorageKey } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

function memoryStorage(initial = {}) { const data = { ...initial }; return { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = value; }, data }; }
/** Audio falso: `startsRunning` imita un navegador que ya dejó sonar; si no, queda suspendido hasta `allow()`. */
function fakeAudio(startsRunning) {
  const audio = { state: startsRunning ? 'running' : 'suspended', allowed: startsRunning, started: [], created: 0, currentTime: 10, destination: {} };
  audio.allow = () => { audio.allowed = true; };
  audio.resume = async () => { if (audio.allowed) audio.state = 'running'; };
  audio.createOscillator = () => { const node = { type: '', frequency: { value: 0 }, connect() {}, start(at) { audio.started.push({ at, hz: node.frequency.value }); }, stop() {} }; return node; };
  audio.createGain = () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} });
  return audio;
}
function setup({ running = true, stored = {} } = {}) {
  const audio = fakeAudio(running); const storage = memoryStorage(stored); let gesture = null; let created = 0;
  const chime = createChime({ storage, createContext: () => { created++; return audio; }, onGesture: callback => { gesture = callback; return () => { gesture = null; }; } });
  return { chime, audio, storage, touch: () => gesture?.(), waiting: () => gesture !== null, created: () => created };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('the tone is two short notes built with oscillators, no audio files', () => {
  assert.equal(chimeNotes.length, 2);
  assert.ok(chimeNotes[1].hz > chimeNotes[0].hz);
  assert.ok(chimeNotes.every(note => note.seconds > 0 && note.seconds <= 0.3));
});

test('it starts off, makes no sound and creates no audio context', () => {
  const { chime, audio, created } = setup();
  assert.deepEqual(chime.get(), { enabled: false, blocked: false });
  assert.equal(chime.play(), false);
  chime.sync();
  assert.equal(audio.started.length, 0);
  assert.equal(created(), 0);
});

test('turning it on remembers it, plays once to test it and then sounds on play', async () => {
  const { chime, audio, storage } = setup();
  assert.equal(await chime.enable(), true);
  assert.equal(storage.data[chimeStorageKey], 'on');
  assert.deepEqual(chime.get(), { enabled: true, blocked: false });
  assert.equal(audio.started.length, 2);
  assert.equal(chime.play(), true);
  assert.equal(audio.started.length, 4);
  assert.deepEqual(audio.started.slice(0, 2).map(note => note.hz), chimeNotes.map(note => note.hz));
  chime.disable();
  assert.equal(storage.data[chimeStorageKey], 'off');
  assert.equal(chime.play(), false);
  assert.equal(audio.started.length, 4);
});

test('a device that had it on starts on, and says so when the browser blocks the sound until a touch', async () => {
  const { chime, audio, touch, waiting } = setup({ running: false, stored: { [chimeStorageKey]: 'on' } });
  assert.equal(chime.get().enabled, true);
  chime.sync();
  assert.deepEqual(chime.get(), { enabled: true, blocked: true });
  assert.equal(waiting(), true);
  assert.equal(chime.play(), false);
  assert.equal(audio.started.length, 0);
  audio.allow(); touch(); await tick();
  assert.deepEqual(chime.get(), { enabled: true, blocked: false });
  assert.equal(chime.play(), true);
  assert.equal(audio.started.length, 2);
});

test('turning it on while the browser blocks audio reports it instead of pretending', async () => {
  const { chime, audio, touch } = setup({ running: false });
  assert.equal(await chime.enable(), false);
  assert.deepEqual(chime.get(), { enabled: true, blocked: true });
  assert.equal(audio.started.length, 0);
  audio.allow(); touch(); await tick();
  assert.equal(chime.get().blocked, false);
});

test('without Web Audio it stays on but blocked, and never throws', async () => {
  const chime = createChime({ storage: memoryStorage(), createContext: () => null, onGesture: () => () => undefined });
  assert.equal(await chime.enable(), false);
  assert.deepEqual(chime.get(), { enabled: true, blocked: true });
  assert.equal(chime.play(), false);
});

test('subscribers hear every state change and a broken storage does not stop it', async () => {
  const { chime } = setup();
  let heard = 0; const stop = chime.subscribe(() => heard++);
  await chime.enable(); chime.disable(); stop(); await chime.enable();
  assert.equal(heard >= 2, true);
  const broken = createChime({ storage: { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } }, createContext: () => fakeAudio(true), onGesture: () => () => undefined });
  assert.equal(broken.get().enabled, false);
  assert.equal(await broken.enable(), true);
});
