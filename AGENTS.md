# AGENTS.md

## Project
RiVL is a web app for habit and gym tracking, with XP, streaks,
squads, 1v1 duels, friends and a post feed.

## Stack
- Main app: index.html (HTML, CSS and JavaScript in one large file).
- Sign-in and sync use Firebase. Data is also saved in localStorage.
- Motion and GSAP load from a CDN.
- It has a web app manifest, push reminders and light and dark themes.
- Screens change using the URL hash.

## Design rules
Follow CLAUDE.md for all design and UX work.

## Protect user data
- Never rename or remove localStorage keys or database fields
  without a migration that keeps existing data.
- Do not change Firebase settings or security rules without asking.
- Never put private keys or secrets in the code.

## How to work
- Read the related code before changing it. Search index.html for
  existing functions and styles and reuse them.
- Do one task at a time and change only what it needs.
- Show a short plan and wait for approval before large changes.
- Do not add frameworks, build tools or libraries without asking.
- Do not split or rewrite index.html unless asked.

## Check before saying it is done
- The app loads with no console errors.
- The changed flow works on a phone-sized screen.
- Both light and dark themes look right.
- Data is still there after a refresh.
- Habits, gym, arena and sign-in still work if your change touched
  shared code.
- Say what you tested and what you could not test.

## Git
- Keep commits small, with a clear message.
- Do not commit or push unless asked.