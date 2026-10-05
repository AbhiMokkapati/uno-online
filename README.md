# Uno Online

Play Uno with friends in the browser — standard rules, optional house rules, and a shareable join code. No accounts, no database: rooms live in server memory for the duration of the game.

## Stack

- **Frontend**: React + Vite + TypeScript, [Framer Motion](https://www.framer.com/motion/) for the animated hand/table, Socket.IO client.
- **Backend**: Node + Express + Socket.IO, TypeScript. Game state (rooms, decks, turns) lives entirely in memory — no database.
- **Deployment**: Frontend on Vercel, backend on Render, source on GitHub.

## Local development

```bash
# terminal 1 — backend (http://localhost:4000)
cd backend
npm install
npm run dev

# terminal 2 — frontend (http://localhost:5174)
cd frontend
npm install
npm run dev
```

Copy `.env.example` to `.env`/`.env.local` in each folder if you need to override the defaults (they already point at each other on localhost).

## House rules

Configurable per room at creation time (host-only after that):

- **Stacking +2 / +4** — chain a Draw 2 onto a Draw 2 (or Wild +4 onto Wild +4) instead of just drawing.
- **Jump-in** — any player can slap down an identical card out of turn.
- **7-0 rule** — playing a 7 swaps hands with another player; playing a 0 rotates everyone's hand.
- **Draw until playable** — instead of drawing one card and passing, keep drawing until you can play.
- **Allow +4 challenges** — the next player can challenge a Wild Draw 4 if they suspect it was illegal.

## Deploying

This mirrors the setup used for other projects in this account: GitHub for source, Render for the always-on Socket.IO backend (Vercel's serverless functions don't support persistent WebSocket connections), Vercel for the static frontend.

### 1. GitHub

Push this repo to GitHub. Both `backend/` and `frontend/` live in the same repo.

### 2. Render (backend)

1. Go to [render.com](https://render.com) and sign in (GitHub sign-in is easiest).
2. **New** → **Blueprint**, point it at this repo. Render will pick up `render.yaml` at the repo root and configure the `uno-backend` service automatically (root directory `backend`, build `npm install && npm run build`, start `npm start`).
3. When prompted, set the **`FRONTEND_URL`** environment variable — you won't know the final Vercel URL yet, so set it to a placeholder for now (e.g. `http://localhost:5174`) and come back to update it after step 3.
4. Deploy. Note the resulting service URL, e.g. `https://uno-backend.onrender.com`.

The free Render plan sleeps after inactivity — the first request after idling takes a few seconds to wake up.

### 3. Vercel (frontend)

1. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
2. **Add New** → **Project**, import this repo.
3. In the import screen, set **Root Directory** to `frontend`. This matters: without it, Vercel scans the whole repo and tries to deploy the `backend/` folder too, which breaks (Express + persistent sockets don't work as Vercel serverless functions).
4. Add environment variable **`VITE_BACKEND_URL`** = your Render URL from step 2 (e.g. `https://uno-backend.onrender.com`).
5. Deploy. Note the resulting URL, e.g. `https://your-project.vercel.app`.

### 4. Close the loop

Go back to Render → your `uno-backend` service → **Environment**, and set `FRONTEND_URL` to your real Vercel URL. Render will redeploy automatically; once it's back up, CORS will allow the frontend to talk to it.

### 5. Before sharing the link publicly

- Replace the placeholder domain in `frontend/index.html` (`canonical`, `og:url`) and `frontend/public/robots.txt` / `sitemap.xml` with your real Vercel (or custom) domain.
- If you attach a custom domain in Vercel, prefer that over the default `*.vercel.app` URL for the public-facing link.

## Project structure

```
.
├── backend/     # Express + Socket.IO game server (rooms, deck, turn logic)
├── frontend/    # React + Vite client
└── render.yaml  # Render Blueprint for the backend
```
