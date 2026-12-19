# Put Dukaan Diary online (permanent) — click by click

## 0. Before you start
Use a FRESH extract of this folder. Do NOT copy your `.env` file into it (that file holds secrets and must never go to GitHub).

## 1. Neon (database) — 2 minutes
1. neon.tech → log in → **Create project** (any name, e.g. dukaan-diary, pick the region nearest India if offered).
2. On the project page click **Connect** → copy the **connection string** (starts with `postgresql://`). Keep it for step 3.

## 2. GitHub (code) — 5 minutes
1. Open your new empty repository (Private).
2. Click **uploading an existing file** (or Add file → Upload files).
3. Open this `dd` folder on your computer, select EVERYTHING inside it (core, server, web, tests, package.json, render.yaml, .gitignore, README.md, DEPLOY.md, .env.example) and drag it into the browser.
   Check the list: there must be NO file called `.env`. Folders must keep their names.
4. Click **Commit changes**.

## 3. Render (server) — 5 minutes
1. render.com → **New +** → **Web Service** → connect your GitHub → pick the new repository.
2. Settings: Runtime **Node** · Build Command `npm install` · Start Command `npm start` · Instance type **Free**.
3. Open **Environment** → add these variables:
   - `DATABASE_URL` = the Neon connection string from step 1
   - `APP_SECRET` = any long random text (e.g. mash 40 random letters/numbers). Keep it forever.
   - `OTP_MODE` = `console`
   - `GROQ_API_KEY` = free key from console.groq.com → API Keys. **Needed for good Hindi voice** (this is the app's ears).
   - `GEMINI_API_KEY` = free key from aistudio.google.com → Get API key (optional backup brain for dialects and unusual sentences)
4. Click **Create Web Service** and wait for "Live".
5. Open your address (looks like https://dukaan-diary-xxxx.onrender.com). Add `/api/health` to check it says `"ok":true` and `"speech":true`. If speech is `false`, the Groq key is missing or misspelt.

## 4. Login codes while testing
Real SMS/email comes in Step 6. For now the 6-digit code appears in Render → your service → **Logs**.
Testing with friends who cannot see the logs? Set `OTP_MODE` = `return` and the code is shown on the login screen. Anyone can then log in as any number, so switch it back to `console` before real shops use it.

## 5. Install on your phone
Open the address in Chrome on your phone → tap **⬇ Install app** (or Chrome menu ⋮ → Install app / Add to Home screen). On iPhone use Safari → Share → Add to Home Screen.

## 6. Test the voice
1. Log in → tap the mascot → allow the microphone → speak → tap **✓ Save entry**. The line under the mascot shows exactly what was heard (🗣 …).
2. The mic listens in Hindi by default. The **🎙 Mic language** button under the mascot switches it to English.
3. Try: "दो पैकेट दूध साठ रुपये" · "रमेश को डेढ़ सौ रुपये उधार" · "ब्राउन ब्रेड नहीं है" · then the same with a fan or TV on, and in your own dialect.
4. The microphone only works on `https://` addresses (Render gives you one) and on `localhost`.

## Good to know
- Free Render servers go to sleep after some idle time; the first open can take up to a minute. Check Render's current free plan limits.
- To update the app later: change files in GitHub → Render redeploys automatically. Change `VERSION` in `web/sw.js` when screens change, so phones show the "Update" button.
