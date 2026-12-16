# DineCast (PlatePulse)

**DineCast** is a role-based campus dining, meal feedback, waste tracking, and turnout intelligence application built with a clean three-part monorepo architecture.

## Monorepo Structure

```text
├── frontend/     # React + TypeScript + Tailwind CSS (Vite) for Student, Manager & Admin portals
├── backend/      # Node.js + Express + TypeScript REST API, RBAC, PostgreSQL queries, ML fallback & CSV export
├── ml-service/   # Python + FastAPI + Scikit-Learn microservice for Hinglish/English NLP & turnout prediction
├── docker-compose.yml
└── .env.example
```

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS, React Router, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, PostgreSQL (`pg`), JWT + `bcryptjs`, `zod`
- **Database:** PostgreSQL 16 (`messes`, `users`, `menus`, `feedbacks`, `attendance_logs`, `waste_audits`, `audit_logs`)
- **ML Microservice:** Python, FastAPI, Scikit-Learn (`TfidfVectorizer` + `LogisticRegression`, `RandomForestRegressor`), `joblib`

---

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api/health`
- ML Microservice: `http://localhost:8000/health`

---

## Deploying the Backend to Vercel

Import the repository as a Vercel project and set its **Root Directory** to `backend`. Vercel uses the default Express app exported from `src/app.ts`. Add these environment variables in the Vercel project settings:

- `DATABASE_URL`: production PostgreSQL connection string
- `JWT_SECRET`: a strong, unique secret (at least 32 characters)
- `NODE_ENV`: `production`
- `CORS_ORIGIN`: exact deployed frontend origin, including `https://`
- `GMAIL_USER` and `GMAIL_APP_PASSWORD`: only if registration email verification is enabled

Apply the database schema to the production database with `npm run db:migrate` from `backend/` before sending traffic. Run `npm run db:seed` only if you intend to create the demo accounts; change or remove their default passwords before making the deployment public. Keep production credentials in Vercel environment variables, not in `.env` or Git.

---

## Local Development Setup (Layer by Layer)

### 1. Environment & PostgreSQL

Copy `.env.example` to `.env` and ensure PostgreSQL is running locally (default `postgresql://dinecast:dinecast_pass@localhost:5432/dinecast`):

```bash
cp .env.example .env
```

### 2. Backend (`backend/`)

For student email verification, enable 2-Step Verification on the sender Google account and create a Google App Password. Put the sender address in `GMAIL_USER` and the App Password in `GMAIL_APP_PASSWORD` in `.env`. Never use or commit your regular Google account password. The backend applies its schema migrations when it starts.

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev:backend
```

Seeded demo accounts (password: `DineCast@123`):
- **Student:** `ananya@dinecast.edu` (Saffron Hall)
- **Manager:** `manager.saffron@dinecast.edu` (Saffron Hall)
- **Manager:** `manager.cedar@dinecast.edu` (Cedar Commons)
- **Admin:** `admin@dinecast.edu`

### 3. ML Microservice (`ml-service/`)

```bash
cd ml-service
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m app.train
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend (`frontend/`)

```bash
npm run dev:frontend
```

Open `http://localhost:5173`.

---

## Verification Steps

1. **Backend tests & build** (uses `pg-mem` + `supertest`, tests RBAC, anonymous `user_id = NULL`, ML offline fallbacks, CSV formula safety, and `audit_logs`):
   ```bash
   npm run typecheck
   npm run test:backend
   npm run build
   ```
2. **ML service tests**:
   ```bash
   cd ml-service
   pytest
   ```
3. **End-to-End Resilience Check**:
   - Stop `ml-service` while `backend` and `frontend` are running.
   - Submit a Hinglish review (`"Paneer ekdum mast tha"`) as a student — feedback succeeds via backend fallback classifier.
   - Open Manager Ops — turnout forecast falls back to `fallback_average` (`fallback_sql`) without breaking the page.
