// The "ears": server speech-to-text and the phone's recorder. No real microphone or internet is used here.
import test from 'node:test'; import assert from 'node:assert/strict'; import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
import { transcribe, cleanTranscript } from '../server/speech.js'; import { createApp } from '../server/app.js'; import { parse, ser } from '../core/parser.js';
const audio = Buffer.alloc(4000, 1), ok = body => ({ ok: true, status: 200, json: async () => body });

test('Hindi audio goes to the accurate Whisper model, as Hindi, with the right file type', async () => {
  let sent; const text = await transcribe(audio, { env: { GROQ_API_KEY: 'k' }, contentType: 'audio/mp4;codecs=mp4a', lang: 'hi-IN', fetchImpl: async (u, o) => { sent = o.body; return ok({ text: ' दूध 60 रुपये ' }); } });
  assert.equal(text, 'दूध 60 रुपये'); assert.equal(sent.get('model'), 'whisper-large-v3'); assert.equal(sent.get('language'), 'hi'); assert.equal(sent.get('file').name, 'speech.m4a'); assert.match(sent.get('prompt'), /दूध/); });
test('busy or over-limit model -> the spare model is tried; a bad key fails at once', async () => {
  const seen = []; const t = await transcribe(audio, { env: { GROQ_API_KEY: 'k' }, fetchImpl: async (u, o) => { seen.push(o.body.get('model')); return seen.length === 1 ? { ok: false, status: 429 } : ok({ text: 'ok' }); } });
  assert.equal(t, 'ok'); assert.deepEqual(seen, ['whisper-large-v3', 'whisper-large-v3-turbo']);
  let n = 0; await assert.rejects(transcribe(audio, { env: { GROQ_API_KEY: 'bad' }, fetchImpl: async () => { n++; return { ok: false, status: 401 }; } })); assert.equal(n, 1); });
test('words "heard" in noise or silence are thrown away, real speech is kept', () => {
  const seg = (text, no_speech_prob, avg_logprob, compression_ratio = 1.2) => ({ text, no_speech_prob, avg_logprob, compression_ratio });
  assert.equal(cleanTranscript({ segments: [seg(' धन्यवाद', .9, -1.4)] }), '');
  assert.equal(cleanTranscript({ segments: [seg(' दो पैकेट दूध', .1, -.3), seg(' हा हा हा हा', .2, -.4, 3.1), seg(' 60 रुपये', .7, -.2)] }), 'दो पैकेट दूध 60 रुपये');
  const hint = 'किराना दुकान का हिसाब। 2 पैकेट दूध 60 रुपये, आधा किलो चीनी 25 रुपये'; assert.equal(cleanTranscript({ text: hint }, hint), ''); assert.equal(cleanTranscript({ text: 'पनीर खत्म है' }, hint + ' पनीर खत्म है'), 'पनीर खत्म है'); });
test('/api/speech: needs login, returns the text, survives a dead speech service', async () => {
  let up = true; const srv = createApp({ env: { APP_SECRET: 's', OTP_MODE: 'return', GROQ_API_KEY: 'k' }, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'dd-')), fetchImpl: async () => up ? ok({ text: 'रमेश को 150 रुपये उधार' }) : { ok: false, status: 503 } });
  await new Promise(r => srv.listen(0, r)); const b = `http://localhost:${srv.address().port}`, J = (p, o) => fetch(b + p, o).then(async r => [r.status, await r.json()]);
  const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const [, o] = await J('/api/auth/request-otp', post({ phone: '9876543210' })), [, v] = await J('/api/auth/verify', post({ phone: '9876543210', code: o.devOtp }));
  const say = () => J('/api/speech?lang=hi', { method: 'POST', headers: { 'content-type': 'audio/webm', authorization: 'Bearer ' + v.token }, body: audio });
  assert.equal((await J('/api/speech?lang=hi', { method: 'POST', body: audio }))[0], 401);
  const [s, r] = await say(); assert.equal(s, 200); assert.deepEqual(parse(r.text, { lang: 'hi' }).map(ser), ['udhaar रमेश 150']);
  up = false; assert.equal((await say())[0], 502); assert.equal((await J('/api/health'))[1].speech, true); srv.close(); });

// ---- the recorder on the phone, with a pretend microphone
function fakePhone({ loud }) {
  const rec = { stopped: 0 };
  class MR { static isTypeSupported = t => t.startsWith('audio/webm'); constructor(s, o) { this.mimeType = o.mimeType; this.state = 'inactive'; rec.opts = o; }
    start() { this.state = 'recording'; } pause() { this.state = 'paused'; } resume() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; rec.stopped++; this.ondataavailable({ data: new Blob([new Uint8Array(5000)]) }); queueMicrotask(() => this.onstop?.()); } }
  class AC { state = 'running'; resume() {} close() {} createMediaStreamSource() { return { connect() {} }; }
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: d => d.fill(loud() ? .2 : .001) }; } }
  globalThis.window = { MediaRecorder: MR, AudioContext: AC }; globalThis.MediaRecorder = MR;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true, userAgent: 'test', mediaDevices: { getUserMedia: async c => { rec.constraints = c; return { getTracks: () => [{ stop() { rec.micOff = true; } }] }; } } } });
  return rec; }
const wait = ms => new Promise(r => setTimeout(r, ms));
test('recorder: speech is sent to the server with noise filters on; silence is never sent', async () => {
  const { createVoice } = await import('../web/js/voice.js'); let isLoud = true, sent = 0; const rec = fakePhone({ loud: () => isLoud });
  const v = createVoice({ onLive() {}, onAutoFinish() {}, onFail() {}, serverSpeech: () => true, transcribe: async (blob, lang) => { sent++; assert.equal(blob.type, 'audio/webm'); assert.equal(lang, 'hi'); return 'दूध 60'; } });
  assert.equal(await v.start('hi', false), true); assert.equal(v.mode(), 'server'); assert.equal(rec.constraints.audio.noiseSuppression, true); await wait(260);
  assert.equal(await v.finish('hi'), 'दूध 60'); assert.equal(sent, 1); assert.equal(rec.micOff, true);
  isLoud = false; await v.start('hi', false); await wait(260); assert.equal(await v.finish('hi'), ''); assert.equal(sent, 1); });
test('recorder: hands-free mode finishes by itself after the speaker goes quiet', async () => {
  const { createVoice } = await import('../web/js/voice.js'); let isLoud = true, done = 0; fakePhone({ loud: () => isLoud });
  const v = createVoice({ onLive() {}, onAutoFinish: () => done++, onFail() {}, serverSpeech: () => true, transcribe: async () => 'x' });
  await v.start('hi', true); await wait(300); assert.equal(done, 0); isLoud = false; await wait(1800); assert.equal(done, 1); v.cancel(); });
test('no speech key on the server -> falls back to the built-in recognition, in Hindi', async () => {
  const { createVoice } = await import('../web/js/voice.js'); fakePhone({ loud: () => true }); let made;
  globalThis.window.SpeechRecognition = class { constructor() { made = this; } start() {} stop() {} };
  const v = createVoice({ onLive() {}, onAutoFinish() {}, onFail() {}, serverSpeech: () => false, transcribe: async () => 'x' });
  assert.equal(await v.start('hi', false), true); assert.equal(v.mode(), 'browser'); assert.equal(made.lang, 'hi-IN'); v.cancel(); });
