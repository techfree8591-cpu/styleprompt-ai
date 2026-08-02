# StylePrompt AI

> Turn any reference image into a reusable, professional AI image-generation prompt — without prompt-engineering knowledge.

StylePrompt AI analyzes the **visual style** of an image (lighting, palette, composition, typography, texture, mood, camera, effects) and returns a structured Style DNA + a copy-paste-ready generation prompt and negative prompt. It never copies or reproduces the original image.

## Architecture

```
┌─────────────────────┐        ┌──────────────────────┐        ┌──────────────┐
│  React + Tailwind   │  JWT   │       FastAPI        │        │    Google    │
│  (Vite, mobile-first)│──────▶│   /api/analyze ...   │──────▶│  Gemini 2.5  │
│  Supabase JS (auth) │        │  VisionProvider (ifc)│        │  (vision)    │
└─────────┬───────────┘        └──────────┬───────────┘
          │ RLS-protected PostgREST       │ service-role (server-side only)
          ▼                                ▼
   ┌──────────────────┐            ┌───────────────┐
   │    Supabase      │◀───────────│  Supabase     │
   │  (Postgres +     │  signed     │  Storage      │
   │   Storage + RLS) │  URLs       │ (private)     │
   └──────────────────┘            └───────────────┘
```

- **Frontend** authenticates with Supabase directly (Email, Google, Anonymous guest). It never holds secrets.
- **Backend** verifies the Supabase JWT, validates the image, calls the vision provider, uploads the image to private storage, and persists the analysis row as the user (service role, RLS enforced for reads).
- **AI provider is isolated** behind the `VisionProvider` interface — swap Gemini for OpenAI/Claude later without touching the app or the API contract.

## Repository layout

```
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routes + auth dependency
│   │   ├── core/           # settings, security
│   │   ├── models/         # Pydantic schemas (API contract)
│   │   ├── providers/      # VisionProvider interface + OpenAI impl
│   │   ├── prompts/        # style-analysis system prompt + JSON schema
│   │   └── services/       # analysis orchestrator + Supabase store
│   ├── supabase/schema.sql # tables, RLS, storage bucket, triggers
│   ├── tests/
│   └── pyproject.toml      # uv-managed
└── frontend/
    ├── src/
    │   ├── components/     # reusable UI (UploadZone, PromptCard, ...)
    │   ├── pages/          # Auth, Home, Results, History, Settings
    │   ├── context/        # auth + toast providers
    │   ├── lib/            # supabase client, api client, export helpers
    │   └── types.ts        # shared types mirroring backend contract
    ├── package.json        # Vite + React + Tailwind v4
    └── .env.example
```

## Backend setup (FastAPI + uv)

```bash
cd backend
uv sync                       # install deps into .venv
cp .env.example .env          # then fill in real values (see below)
uv run uvicorn app.main:app --reload --port 8000
```

Interactive docs: http://localhost:8000/docs

### Backend environment variables

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | **Primary provider.** Secret, only stored server-side. |
| `GEMINI_MODEL` | Default `gemini-2.5-flash` (vision + JSON output). |
| `OPENAI_API_KEY` | Optional fallback provider. Only stored server-side. |
| `OPENAI_MODEL` | Default `gpt-4o` (vision-capable). |
| `SUPABASE_URL` | Project URL, e.g. `https://xyz.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only**. Used to upload storage + insert rows. Never ship to clients. |
| `SUPABASE_JWT_SECRET` | Used to verify frontend user JWTs (Project Settings → API → JWT secret). |
| `CORS_ORIGINS` | Comma-separated, default `http://localhost:5173` |

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** → run `backend/supabase/schema.sql`. This creates:
   - `users` (profile mirror, auto-created by trigger on signup)
   - `analyses` (history)
   - `saved_styles` (favorites/tags)
   - `subscriptions` (plan tracking — reserved for Phase 3)
   - Row Level Security on every table (users can only see/delete their own rows)
   - Private `uploaded-images` storage bucket (never public; reads via signed URLs)
3. Authentication → Providers → enable **Email**, **Google** (configure OAuth client), and **Anonymous sign-ins** (if you want guest mode).
4. Copy `URL`, `anon key`, `service role key`, and `JWT secret` into `backend/.env` and `frontend/.env`.

## Frontend setup (React + Vite + Tailwind)

```bash
cd frontend
npm install
cp .env.example .env        # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (safe for client)
npm run dev                 # http://localhost:5173 (proxies /api → :8000)
```

Build for production: `npm run build` → `dist/`.

## API contract

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/analyze` | ✅ | Multipart `file` (JPG/PNG/WEBP, ≤10MB). Returns full analysis + prompt + negative prompt. |
| `GET` | `/api/history` | ✅ | User's analyses (newest first), with fresh signed image URLs + favorite flag. |
| `GET` | `/api/analyses/{id}` | ✅ | Single analysis detail. |
| `POST` | `/api/analyses/{id}/favorite` | ✅ | Body `{"favorite": true\|false}` toggles saved style. |
| `GET` | `/api/limits` | ✅ | `{ plan, daily_limit, used_today, unlimited }` for quota UI. |
| `GET` | `/api/health` | — | Liveness check. |

### `POST /api/analyze` response

```jsonc
{
  "id": "uuid",
  "image_url": "signed-url (1h)",
  "ai_provider": "gemini",
  "style_name": "Cyberpunk Poster",
  "style_category": "Graphic Design",
  "style_summary": "…",
  "confidence_score": 0.93,
  "style_dna": {
    "color_palette": ["#0f172a", "#e879f9", "#22d3ee", "#fbbf24"],
    "lighting": "…", "composition": "…", "camera": "eye level, 35mm shallow DOF",
    "textures": ["film grain", "halftone"], "typography": "…",
    "visual_effects": ["bloom", "chromatic aberration"], "mood": ["dark", "neon", "futuristic"]
  },
  "generated_prompt": "A subject … [copy-paste-ready]",
  "negative_prompt": "low quality, blurry, watermark, …",
  "created_at": "…"
}
```

## Security notes

- API keys exist **only** in `backend/.env`; the frontend bundle contains only the Supabase anon key (safe by design).
- Uploads are validated (extension + magic-size check) and size-limited.
- Storage bucket is private; the backend issues short-lived signed URLs per request.
- RLS: `auth.uid() = user_id` on all tables — users can only access their own data.
- Backend verifies the Supabase JWT signature before trusting `user_id`.

## Monetization hooks (Phase 3)

`subscriptions` table + `/api/limits` are wired now. Free tier = 15 analyses/day; a `pro` + `active` subscription row unlocks unlimited. Payment provider integration is intentionally out of scope for the MVP.

## Running the tests

```bash
cd backend && uv run pytest
```

Frontend typecheck/build: `cd frontend && npm run build`
