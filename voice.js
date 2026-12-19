// MICROPHONE.
// Best path ("server"): record the audio and let the server's speech AI (Whisper) write it down. It is built for Hindi,
//   dialects and noisy shops, and behaves the same on Android, iPhone and laptop.
// Fallback ("browser"): the phone's built-in recognition, used only when the server has no speech key or the phone is offline.
const MAX_MS = 60000, SILENCE_MS = 1500;                     // longest single recording · pause that ends a hands-free sentence
export function createVoice({ onLive, onAutoFinish, onFail, serverSpeech, transcribe }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canRec = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  const pick = () => canRec && serverSpeech() && navigator.onLine ? 'server' : SR ? 'browser' : 'none';
  let cur = 'none';
  // ---- browser recognition (fallback)
  let rec = null, buf = '', live = '', timer = null, active = false;
  const stopRec = () => { active = false; clearTimeout(timer); const r = rec; rec = null; try { r && r.stop(); } catch {} };
  function startRec(lang, auto) {
    const r = rec = new SR(); r.lang = lang === 'hi' ? 'hi-IN' : 'en-IN'; r.interimResults = true; active = true;
    r.continuous = !/android/i.test(navigator.userAgent);    // Android repeats every earlier word in continuous mode -> garbage sentences
    r.onresult = e => { let it = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) buf += x[0].transcript + ' '; else it += x[0].transcript; }
      live = (buf + it).trim(); onLive(live); clearTimeout(timer); if (auto) timer = setTimeout(onAutoFinish, 2300); };
    r.onend = () => { if (active && rec === r) { try { r.start(); } catch {} } };
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { active = false; onFail(); } };
    try { r.start(); } catch {} return true; }
  // ---- recording for the server
  let stream = null, mr = null, chunks = [], actx = null, tick = null, spoke = false;
  const stopMeter = () => { clearInterval(tick); tick = null; try { actx?.close(); } catch {} actx = null; };
  const release = () => { stopMeter(); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  // Listens to the loudness so we know (a) whether anybody spoke at all and (b) when a hands-free sentence has ended.
  // The "quiet" level is learnt continuously, so a fan, traffic or a TV in the shop does not count as speech.
  function meter(auto) {
    const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
    const d = new Float32Array(an.fftSize), t0 = Date.now(); let floor = .004, voiced = 0, last = t0, fired = false, idle = false;
    tick = setInterval(() => {
      if (!mr || mr.state !== 'recording' || fired) { idle = true; return; } const now = Date.now(); if (idle) { idle = false; last = now; }   // coming back from a pause
      if (actx.state !== 'running') spoke = true;            // meter blocked by the browser: let the server decide
      else { an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; const rms = Math.sqrt(s / d.length), loud = rms > Math.max(.012, floor * 2.5);
        floor += (rms - floor) * (loud ? .003 : .1); if (loud) { voiced += 50; last = now; if (voiced >= 150) spoke = true; } }
      if ((auto && spoke && actx.state === 'running' && now - last > SILENCE_MS) || now - t0 > MAX_MS) { fired = true; onAutoFinish(); }
    }, 50); }
  async function startServer(auto) {
    const AC = window.AudioContext || window.webkitAudioContext; try { actx = AC ? new AC() : null; } catch { actx = null; }   // made before the permission prompt: iPhone needs it inside the tap
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
    catch { stopMeter(); onFail(); return false; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t));
    try { mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 }); } catch { mr = new MediaRecorder(stream); }
    chunks = []; spoke = false; mr.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); }; mr.start();
    if (actx) { try { await actx.resume(); } catch {} meter(auto); } else spoke = true;
    return true; }
  return {
    mode: () => cur === 'none' ? pick() : cur,
    reset() { buf = ''; live = ''; chunks = []; },
    get text() { return (live || buf).trim(); },
    async start(lang, auto) { cur = pick(); if (cur === 'server') { if (await startServer(auto)) return true; cur = 'none'; return false; } if (cur === 'browser') return startRec(lang, auto); return false; },
    pause() { if (cur === 'browser') stopRec(); else if (mr && mr.state === 'recording') mr.pause(); },
    async resume(lang, auto) { if (cur === 'browser') return startRec(lang, auto); if (mr && mr.state === 'paused') { mr.resume(); return true; } return false; },
    /** Returns the sentence that was heard ('' when nobody spoke). Throws only when the speech server could not be reached. */
    async finish(lang) {
      const was = cur; cur = 'none';
      if (was === 'browser') { stopRec(); return this.text; }
      const m = mr; mr = null; if (!m) return '';
      if (m.state !== 'inactive') { const done = new Promise(r => { m.onstop = r; }); try { m.stop(); } catch {} await done; }
      release(); const blob = new Blob(chunks, { type: (m.mimeType || 'audio/webm').split(';')[0] }); chunks = [];
      if (!spoke || blob.size < 1200) return '';              // silence: nothing to send (also stops the speech AI from inventing words)
      return await transcribe(blob, lang); },
    cancel() { cur = 'none'; stopRec(); const m = mr; mr = null; try { m && m.state !== 'inactive' && m.stop(); } catch {} release(); chunks = []; },
  };
}
