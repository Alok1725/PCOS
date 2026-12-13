# PCOS Wellness Platform

A full-stack web app that helps users screen for and manage Polycystic Ovary Syndrome (PCOS). Users upload ultrasound and blood-test reports for AI-assisted risk screening, and track symptoms, mood, water intake, menstrual cycles and supplements.

## Technologies Used

### Frontend (`client/`)
- React 19 + Vite
- Tailwind CSS, Radix UI primitives, `clsx`, `tailwind-merge`
- React Router, Recharts, Lucide icons
- `react-dropzone` (uploads), `jspdf` (PDF export)
- Supabase JS (authentication)

### Backend (`server/`)
- Express 5 (Node.js)
- Supabase (Postgres database, Storage, auth token verification)
- AI: Groq SDK (primary) with Google Gemini (`@google/generative-ai`) as fallback
- `multer` (uploads), `pdf-parse` (PDF text), `tesseract.js` (OCR for blood-report images)

---

## Running the Project Locally

### Prerequisites
- Node.js 18+
- A Supabase project
- A Groq API key and/or a Google Gemini API key (at least one is needed for AI features)

### 1. Clone the repository
```bash
git clone https://github.com/Alok1725/PCOS.git
cd PCOS
```

### 2. Set up the database (Supabase dashboard)
1. In the Supabase **SQL Editor**, run these files from the repo root, in this order:
   `database.sql`, then `database_v2.sql`, `database_v3.sql`, `database_v4.sql`, `database_v5.sql`.
2. In **Storage**, create a bucket named `reports` and keep it **private** (not public). Uploaded medical reports are stored there. (`database_v5.sql` also sets it to private if it already exists.)

### 3. Environment variables
Create `server/.env` and `client/.env`. Do not commit them.

**`server/.env`:**
```env
# Optional, defaults to 3001
PORT=3001
VITE_SUPABASE_URL=your_supabase_project_url
# Server only: never expose this key to the client
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_google_gemini_api_key

# Optional: override the preferred Groq text / vision models
GROQ_MODEL=
GROQ_VISION_MODEL=
# Optional: extra allowed CORS origins, comma-separated
CLIENT_ORIGINS=https://your-frontend.example.com
# Optional: number of reverse proxies in front of the server (defaults to 1 on Render)
TRUST_PROXY=
```

**`client/.env`:**
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
# Optional, defaults to http://localhost:3001
VITE_API_URL=http://localhost:3001
# Optional: Google Maps key for the doctor finder. Without it, a "Find on Google Maps" link is shown.
# Restrict the key by HTTP referrer in Google Cloud.
VITE_GOOGLE_MAPS_KEY=your_google_maps_key
```

### 4. Install dependencies
```bash
cd server && npm install
cd ../client && npm install
```

### 5. Run the development servers (two terminals)
```bash
cd server
npm run dev        # http://localhost:3001
```
```bash
cd client
npm run dev        # http://localhost:5173
```

All `/api` routes require a Supabase access token (`Authorization: Bearer <token>`); the client sends it automatically. `GET /health` is public.

---

## Key Features
- **Report screening:** Upload an ultrasound and/or blood-test report (PDF, JPEG, PNG or WebP, up to 10 MB). Text is extracted (PDF parsing, OCR, or AI vision for ultrasound images) and analyzed by AI into a PCOS risk level, score and recommendations.
- **Lab values explained:** The Results page shows each value on a bar against its usual range, with a text status and a plain-language note.
- **Daily tracking:** Symptoms, mood, water intake, supplements and menstrual cycles, with next-period estimates. Days follow the user's local date. On phones, the dashboard splits into "Today" and "Insights and tools" tabs.
- **AI assistant & insights:** Chat assistant, wellness tips, weekly digest, diet/exercise plans, meal photo scoring and doctor-visit preparation.
- **Community & consult:** Anonymous community posts, doctor reviews and a doctor finder.
- **History & export:** Past assessments, PDF export of results and a data export.
- **Account control:** "Delete Account & Data" in Settings permanently removes the user's records, uploaded files and login.
- **Light and dark themes:** A blue accent on cool white, or on neutral charcoal. Reduced-motion settings are respected.

### Lab ranges used
| Test | Usual range |
|---|---|
| FSH | 3.5 to 12.5 mIU/mL |
| LH to FSH ratio | 2 or lower |
| LH (only when FSH is missing) | 12.6 mIU/mL or lower |
| AMH | 4.7 ng/mL or lower |
| Testosterone | 0.6 ng/mL or lower |
| Fasting insulin | 15 µIU/mL or lower |

Ranges differ between labs and across the cycle. Have a medical professional review them before relying on this app.

---

## Security and reliability
- The server scopes every query to the signed-in user. It uses the Supabase service-role key, so these checks matter in addition to row-level security.
- Row-level security is enabled on the tables, and sensitive tables accept writes only from the server.
- Uploads are checked by their actual file contents, stored in a private bucket, and limited in size.
- Inputs are validated, requests are rate limited per user, and server errors don't expose internal details.
- The client handles expired sessions, logout in another tab, timeouts, offline use and page errors with a message instead of a blank screen.

## Project layout
```
client/            React app (pages, components, lib, utils)
server/            Express API (routes, services, middleware, utils)
database*.sql      Schema and security migrations, run in order
```

## Deploying
- Set the environment variables above on your host, including `VITE_API_URL` and, if you use the doctor finder map, `VITE_GOOGLE_MAPS_KEY` (both are read when the client is built).
- Add your frontend's address to `CLIENT_ORIGINS` and to the redirect URLs in Supabase Authentication.
- Turn on leaked-password protection in Supabase Authentication settings.

> This app provides screening support only and is not a medical diagnosis.
