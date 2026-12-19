// SPEECH-TO-TEXT (the app's "ears"). Free: Groq (Whisper large-v3). Optional paid alternative: Sarvam AI.
// The hint sentence below shows the speech AI how shop talk is written (items, digits, rupees), which matters most for accents and noise.
const HINT = {
  hi: 'किराना दुकान का हिसाब। 2 पैकेट दूध 60 रुपये, आधा किलो चीनी 25 रुपये, ब्रेड और बटर 100 रुपये हुए। रमेश जी को 150 रुपये उधार। पनीर खत्म है।',
  en: 'Kirana shop ledger. 2 packet doodh 60 rupees, aadha kilo chini 25 rupees. Ramesh ko 150 rupees udhaar. Paneer khatam hai.' };
const EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3' };
export const hasSpeech = env => !!(env.GROQ_API_KEY || env.SARVAM_API_KEY);
/** Whisper can "hear" words in pure noise or silence. Drop those parts (its own confidence numbers tell us) and any echo of our hint. */
export function cleanTranscript(j, hint = '') {
  const segs = Array.isArray(j?.segments) && j.segments.length ? j.segments : null;
  const text = (segs ? segs.filter(s => !(s.no_speech_prob > .6 && s.avg_logprob < -1) && !(s.compression_ratio > 2.4)).map(s => s.text).join(' ') : String(j?.text || '')).replace(/\s+/g, ' ').trim();
  return text.split(' ').length >= 8 && hint.includes(text.replace(/[।.\s]+$/, '')) ? '' : text;
}
export async function transcribe(buf, { env, contentType = 'audio/webm', lang = 'hi-IN', fetchImpl = fetch }) {
  const type = String(contentType || 'audio/webm').split(';')[0].trim().toLowerCase(), l = lang.slice(0, 2) === 'en' ? 'en' : 'hi';
  const form = extra => { const fd = new FormData(); fd.append('file', new Blob([buf], { type }), 'speech.' + (EXT[type] || 'webm')); for (const [k, v] of Object.entries(extra)) fd.append(k, v); return fd; };
  if (env.GROQ_API_KEY) {
    // most accurate model first; the faster one is the spare if the first is busy or over its free limit
    const models = [...new Set([env.SPEECH_MODEL || 'whisper-large-v3', 'whisper-large-v3-turbo'])]; let status = 0;
    for (const model of models) {
      const res = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + env.GROQ_API_KEY }, signal: AbortSignal.timeout(20000),
        body: form({ model, language: l, prompt: HINT[l], temperature: '0', response_format: 'verbose_json' }) });
      if (res.ok) return cleanTranscript(await res.json(), HINT[l]);
      status = res.status; if (status !== 429 && status < 500) break;
    }
    throw new Error('Speech service error ' + status);
  }
  if (env.SARVAM_API_KEY) {      // NOTE: written from Sarvam's public API shape, not yet tried with a real key
    const res = await fetchImpl('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': env.SARVAM_API_KEY }, body: form({ model: env.SPEECH_MODEL || 'saarika:v2.5', language_code: l + '-IN' }), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('Speech service error ' + res.status); return String((await res.json()).transcript || '').trim();
  }
  return null;
}
