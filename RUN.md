# RUN.md — StylePrompt AI · Dev run doc

How to reproduce the local dev environment and run the app. Two servers:

| Server | Port | Log |
|---|---|---|
| Backend (FastAPI / uvicorn) | `127.0.0.1:8000` | `backend/server.log` |
| Frontend (Vite + React) | `localhost:5173` | `frontend/dev.log` |

App: **http://localhost:5173** · API docs: **http://localhost:8000/docs**

---

## 1. Reproduce the artifacts (fresh checkout)

### Backend
```bash
cd backend
uv sync                      # creates .venv from pyproject.toml + uv.lock
cp .env.example .env         # then fill in real values (see README table)
```
- `.env` currently has Supabase commented out → the backend runs in **local dev
  mode**: uploads go to `backend/.local-data/uploads`, history/comparisons to
  `backend/.local-data/store.json`. No external DB needed.
- `GEMINI_API_KEY` must be a real key or analysis calls will 503.

### Frontend
```bash
cd frontend
npm install                  # from package-lock.json
cp .env.example .env         # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
```
- `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are public by design (client
  bundle). Auth (email/Google/guest) comes from this Supabase project; the app
  degrades gracefully when they're placeholders.

## 2. Run the servers

Start the backend first (the frontend proxies `/api` and `/uploads` to it):

```bash
# terminal 1 — backend
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
# (or: uv run uvicorn app.main:app --reload --port 8000)

# terminal 2 — frontend
cd frontend
npm run dev                  # vite on localhost:5173
```

Detached with logging (used for the live Preview):
```bash
cd backend &&  nohup .venv/Scripts/python.exe -m uvicorn app.main:app \
  --host 127.0.0.1 --port 8000 >> server.log 2>&1 &
cd frontend && nohup npm run dev >> dev.log 2>&1 &
```

## 3. Verify

- `curl http://127.0.0.1:8000/api/health` → `{"status":"ok","ai_configured":true,...}`
- `curl -o /dev/null -w "%{http_code}" http://localhost:5173` → `200`
- Full E2E smoke test: `cd backend && uv run pytest`
- Frontend typecheck/build: `cd frontend && npm run build`

## Notes

- Vite proxies `/api` → `:8000` and `/uploads` → `:8000` (see `vite.config.ts`),
  so the frontend never needs the backend's CORS origin changed in dev.
- `CORS_ORIGINS` in `backend/.env` defaults to `http://localhost:5173`.
- Ports are the project defaults (8000 / 5173) — no port adaptation needed on
  this machine; both were verified free before launch.
