# Project Rules: RiVL (Mobile-First Habit, Gym & Social PWA)

You are an autonomous Principal Frontend Engineer and Product Designer working on **RiVL**, a zero-cost, mobile-first Single-Page PWA hosted on Vercel + Firebase.

## 1. Architecture & File Structure
- **Static PWA (No Build Step):** RiVL runs directly from `index.html` with inline CSS/JS, `sw.js` (Service Worker), `firestore.rules`, and `public/exercises.json` (897-exercise local catalog). There is no `package.json`, Vite, or `npm run build` step.
- **Offline-First & Service Worker (`sw.js`):** Whenever you modify `index.html` or `public/exercises.json`, always increment `CACHE_NAME` in `sw.js` (e.g., `rivl-v39` -> `rivl-v40`) so mobile devices pull updates immediately.
- **Zero-Cost Exercise Library:** Never store the 897 exercises in Firestore. Always load from `./public/exercises.json` and merge user-created `customExercises` from `localStorage` + Firestore.

## 2. Strict UI & Design System Rules
- **Color Palette:** Deep midnight-navy backgrounds (`#0A1230`, `#0b132b`, `#1B2868`), warm amber-gold accents (`#FFB36B`), soft cream highlights (`#FFD7A3`), and subtle `1px` borders.
- **Reuse Existing RiVL Classes Only:** Never invent bloated custom cards, external CSS frameworks, or messy inline styles. Always reuse RiVL's existing classes: `.page-head`, `.stack`, `.card`, `.card-head`, `.hsum`, `.hbig`, `.utabs.compact`, `.pillar-chips`, `.chip-row`, `.count-pill`, `.btn`, `.xb`, and `.cal-t`.
- **Calm, Minimal Density:** Keep screens clean and uncluttered at mobile viewport (`390x844`). Avoid middle-dot (`·`) text clutter and avoid putting inline Edit/Delete text buttons inside list rows.

## 3. Mascot & Animation Rules
- **Character Design:** Cute, chubby pear-shaped creature (`#FFB36B` amber body, `#FFD7A3` belly, `#1d2d50` tiny horns, claws, forehead stripes, and a single cute fang).
- **60fps Performance:** Render mascot poses via clean layered inline `<svg>` groups (`renderMascot(pose, size)`) and animate strictly using hardware-accelerated CSS `@keyframes` (`transform` and `opacity` only)—never heavy GIFs, videos, or external libraries.

## 4. Database Safety & Self-Verification
- **Protect Live Firebase Data:** Keep all Firestore changes additive. When testing in a headless browser, isolate or stub cloud writes so real user profiles, habits, and workouts are never polluted with dummy test data.
- **Mandatory Browser Check:** After editing `index.html`, always verify inline JavaScript syntax and run a mobile (`390x844`) headless browser check confirming zero console errors, zero horizontal overflow, and working interactive elements.