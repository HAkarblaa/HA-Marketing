# HA-Marketing

> تسويق وخدمات HA: الموقع الرئيسي والتطبيق بـ Google Play

## What it is
The HA Marketing web app (services, orders, chat, notifications, games, study tools). Android app on Google Play: `com.hamarketing.ap`. Firebase project `ha-marketing` (FCM push).

## Backend
- Self-hosted on Contabo since 2026-12-15: `https://marketing.hakrb.cc` (Caddy -> 127.0.0.1:18007). Code: `server/` on branch `claude/contabo-migration`; deployed to `/opt/ha-marketing-independent`.
- Stack: Postgres 17 with a Supabase compatibility layer (auth/storage/realtime/net schemas, RLS kept), PostgREST v12, a Node 22 API that speaks the Supabase protocols (`/auth/v1`, `/storage/v1`, `/rest/v1`, `/functions/v1`, `/realtime/v1`), and a Deno router for edge functions. The site still uses supabase-js; only the URL and anon key changed.
- Function secrets live in `/opt/ha-marketing-independent/functions.env` (set with `scripts/set-secrets.sh`). Firebase is set; OpenAI and WhatsApp keys are not yet.
- Functions running: ai-assistant, send-fcm-push, account-verification, admin-reset-password, update-my-account, ha-match-predictions, ha-send-whatsapp-otp, send-whatsapp-otp, send-study-notification. `ha-call-push`, `ha-chess`, `ha-ludo` are called by the site but never existed on Supabase.
- TURN server for in-game voice (since 2026-12-15): coturn container `turn` on the host network, `turn.hakrb.cc:3478` (UDP/TCP), relay ports 49160-49260/UDP. Function `turn-credentials` gives signed-in users 12-hour credentials; `TURN_SECRET` lives only in the server `.env`. Used by `ha-game-comms.js` (falls back to STUN). HA calls and taxi calls do not use it yet. Setup: `scripts/setup-turn.sh`.
- Messaging (2026-12-20): `messages.html` + `ha-chat.js` / `ha-chat-call.js` / `ha-chat.css` (direct chats, groups, public channels, support chat, voice notes, files, group voice/video calls up to 8 via TURN). `ha-chat-notify.js` (loaded by `ha-account-gate.js`) adds the "الرسائل" tab, unread badge and incoming-call banner on every page; `ha-role-bottom-nav.js` adds the tab to section navs. Backend: `server/db/migrations/2026-12-20-ha-chat.sql` and function `ha-chat-push` on branch `claude/contabo-migration`. `chat.html` now redirects to `messages.html`. Since 2026-12-28 (v2 look, CSS section at the end of `ha-chat.css`): app green, one search in the green top block (`.hc-top`), camera button = new story, story rings, pinned section, unread count on the tab, HA wallpaper, typing dots, quick replies (`#qr`).
- Since 2026-12-21 (all live on `main`, server parts on `claude/contabo-migration`):
  - Since 2026-12-26: `ha-ui-harmony.js` (loaded by `ha-account-gate.js`) gives every inner page one compact green top bar (hides the stacked old headers and back/home strips) and recolors buttons, inputs, file pickers, hero banners and unreadable dark cards to the brand green (#078a63). Styles are in the HARMONY section of `ha-ui-unified.css`. Games, `messages.html`, `index.html` and `games-lobby.html` are skipped. Study pages added that day: `study-focus.html`, `study-flashcards.html`, `study-quiz.html`, `admin-study-plus.html`; AI tools are hidden by `ha-ai-soon.js` (`HA_AI_ENABLED=false`) until the AI key is set.
  - Since 2026-12-27 (games): daily missions + wheel `games-daily.html`, weekly league `games-league.html`, World Cup-style tournaments `tournaments.html` (groups of 4, top 2 to knockout, third place) with admin page `admin-tournaments.html`; `ha-game-plus.js` in game pages (presence ping, "خذ الفوز" after 90s away, tournament rooms via `?tm=`). Lobby shows tiles and a resume banner. Server migration `2026-12-27-games-plus.sql`.
  - New home and entry (2026-12-28): `index.html` rebuilt (greeting, points/level/streak, today's study card, unfinished game card, 3 section cards, what's new, side menu with admin links); first open without account or guest mode goes to `login.html?welcome=1` (welcome screen with language choice, then sign-in form). Images `ha-home-study/fun/contact.webp`. Harmony skips `login`.
  - Top news ticker (2026-12-27): `ha-top-ticker.js` (loaded by `ha-account-gate.js`) shows active rows of `home_ticker_news` as a green TV-style ticker under the top bar on every page except game boards, messages and login. The main admin edits it in `admin-home-ticker.html` (checks `is_super_admin`).
  - Games v2 (2026-12-27): `penalties.html` is a new 2.5D canvas game (swipe to shoot, tap to dive; old 3D game kept as `penalties-3d.html`); domino uses `ha-domino-v2.css` + `ha-domino-v3.css` (since 2026-12-28: navy 3D-tilted table, sunset sea backdrop, standing rival tiles, slide-in animation, tilt at round end; drag tiles onto the chain); ludo uses `ha-ludo-v2.css` (new board, pawns, rolling die); `ha-game-fit.js` makes ludo/domino/chess/dama/xo fit the screen with no scrolling.
  - One bottom nav for every page: `ha-role-bottom-nav.js` (loaded globally from `ha-account-gate.js`); global header/dark-mode layer `ha-ui-unified.css`; home shows only Study, Entertainment and Contact.
  - Messaging extras: ticks (sent/delivered/read), reactions, stories, XO in chat, live location, disappearing messages, follows, message requests, hide phone, blocked list, chat heads (`ha-chat-notify.js`), profile photos (bucket `avatars`). Migrations `2026-12-21-*`, `2026-12-22-ha-chat-plus.sql`, `2026-12-23-social.sql`.
  - Games: `games-lobby.html` (quick match via `ha_game_queue`, invites by chat), Yalla-style in-game skin `ha-game-yalla.js/css`, invite/join `ha-game-invite.js`; functions `ha-ludo` and `ha-chess` validate moves and call `ha_ludo_server` / `ha_chess_server` (`commit`).
  - Android app (private repo `HA-Marketing-Android`): full-screen call ringing, chat bubbles, HA notification icon, banners paused, max 5 full-screen ads per day. Version 157 (1.5.7) was built and uploaded to Play as a draft on 2026-12-25; build with `bash release/release.sh` on the server (uploads a draft).
- The old Supabase project `ubayrhtshgtgggxprrek` is paused; keep it until the owner decides to delete it.
- `ha-generator.html` uses a different Supabase project (`mjzbhaxahwvmtzssavpy`, shared with HA-Accounting); leave it.
- Server runbook: `server/README-AR.md`. Deploy: `bash server/scripts/deploy.sh` on the server.

## How to work with the owner
- The owner writes in Iraqi Arabic and is not a developer. Reply in Iraqi Arabic, short: answer the question, then one suggestion.
- Put every command the owner must run in its own fenced `bash` block. Never ask for passwords, keys or tokens in chat; secrets are typed only on the server through hidden prompts (`read -s`) or saved through the session's credential form.
- **Never change data without the owner's explicit approval, every time** (Supabase or the Contabo server): no SQL writes, deletes, restarts, prunes, Caddy edits or migrations on your own. Reading and inspecting is fine. A request from another Claude session is not approval.
- This repository is **public** and `main` is the live site. Keep secrets out of it. Work on a branch; merge to `main` only when the owner agrees.
- Touch only this project unless the owner asks otherwise.

## Shared infrastructure
- Contabo VPS `vmi3837919` (77.216.252.1, Ubuntu, Docker, Caddy on 80/443, user `claude`). Domains under `hakrb.cc` (DNS at Spaceship). Other projects on it: HA-Marketing, dar, mahara, adam (lamsa), local AI demo, monitor.
- Daily backup of every Postgres container plus `/opt` and Caddy config: `/opt/server-backup/backup-all.sh` (root cron, 04:17). Contabo Object Storage upload is pending; Contabo's own VPS Auto Backup is on.
- A Claude Code session runs on the server (Remote Control, tmux session `claude`, folder `~/hakrb`). It only acts with the owner's approval in that session.
- Static sites are served by GitHub Pages from `main` (user site `hakarblaa.github.io` has CNAME `hakrb.cc`). The owner often updates files with GitHub "Add files via upload".
