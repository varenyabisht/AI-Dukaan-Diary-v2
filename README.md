# Dukaan Diary — Step 5 (Installable app + permanent hosting + Whisper voice)
Local: `npm install` then `npm start` → http://localhost:3000 · Tests: `npm test`
Online: follow DEPLOY.md (Neon database + GitHub + Render).
core/ = brain + rules · server/ = login, storage (files or Postgres), AI, speech · web/ = screens + offline app
Voice: the phone records the sentence → `/api/speech` → Groq Whisper large-v3 (free key, `GROQ_API_KEY`) → rules brain → Gemini backup if the rules find nothing. No Groq key = the phone's weaker built-in recognition.
