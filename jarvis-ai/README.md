# J.A.R.V.I.S. — Personal AI Assistant

A full-stack, production-oriented personal AI assistant inspired by JARVIS, built with **React, Vite, Tailwind CSS, Framer Motion, Node.js, Express, MongoDB, Mongoose, JWT authentication, and OpenAI**.

---

## Key Features

- **Futuristic Holographic HUD**: Glassmorphism, neon cyan/violet accents, animated `JarvisOrb`, live voice waveform, subtle canvas particles, and responsive desktop/mobile navigation.
- **Dashboard**: Time-aware personalized greeting, live clock, AI core health status, usage metrics, recent conversations, quick action modules, and personal task summary.
- **AI Chat System**:
  - Real-time Server-Sent Events (SSE) streaming with Stop Generation support
  - Conversation history stored in MongoDB
  - Markdown + Prism syntax-highlighted code blocks with copy buttons
  - Edit user messages, delete messages, regenerate AI responses, attach uploaded files as context, and save insights to memory
- **Personal AI Memory**: Explicit, privacy-first memory management (`identity`, `preference`, `goal`, `project`, `interest`, `instruction`, `general`) with search and relevance injection into AI prompts.
- **Voice Assistant**: Browser Web Speech API (`SpeechRecognition`) + `SpeechSynthesis` with voice selection, waveform visualizer, interrupt speech, and compatibility fallback.
- **Modular AI Tooling**: Safe expression calculator (recursive-descent parser, no `eval`), date/time tool, personal tasks & notes tools, Open-Meteo live weather tool, configurable live web search, and explicit confirmation prompts for sensitive/external actions.
- **Personal Productivity**: Full CRUD tasks with priority/due dates/reminders, searchable/pinnable personal notes, and daily summary metrics.
- **Coding Studio**: Explain, generate, debug, review, improve, design project structure, or explain errors across multiple languages.
- **File & Document Assistant**: Private Multer upload (PDF, TXT, MD, CSV, JSON, code files up to 10MB), text extraction via `pdf-parse`, AI summarization, and document Q&A.
- **Live Web Search**: Configurable Tavily or Serper backend integration with cited source links (never invents results when unconfigured).
- **Security**: HTTP-only JWT cookies, bcrypt password hashing, Helmet headers, CORS allowlist, rate limiting, `express-mongo-sanitize`, strict user ownership checks, and confirmation dialogs for destructive actions.

---

## Project Architecture

```text
jarvis-ai/
├── frontend/
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/       # JarvisOrb, VoiceWaveform, ParticleField, MarkdownRenderer, ConfirmModal
│       ├── context/          # AuthContext, ToastContext
│       ├── hooks/            # useVoiceAssistant
│       ├── layouts/          # MainLayout (desktop sidebar + mobile drawer)
│       ├── pages/            # Dashboard, Chat, Voice, Memory, Productivity, Coding, Files, Search, Settings, Login, Register
│       ├── routes/           # AppRoutes, ProtectedRoute
│       ├── services/         # Axios + SSE client & API wrappers
│       ├── App.jsx
│       └── main.jsx
├── backend/
│   ├── config/           # env.js, db.js
│   ├── controllers/      # auth, ai, conversation, memory, task, file, settings
│   ├── middleware/       # authMiddleware, errorMiddleware, rateLimitMiddleware, uploadMiddleware
│   ├── models/           # User, Conversation, Memory, Task, Note, UploadedFile
│   ├── routes/           # REST API endpoints
│   ├── services/         # aiService, memoryService, searchService, fileService, toolService
│   ├── tests/            # Node built-in test suite
│   ├── uploads/          # Private uploaded documents (gitignored)
│   ├── app.js
│   ├── server.js
│   └── .env.example
├── README.md
└── .gitignore
```

---

## Beginner Installation & Setup Guide

### 1. Prerequisites
- **Node.js** v18+ (tested on Node v24)
- **MongoDB Atlas** account (free M0 cluster) or local MongoDB
- **OpenAI API Key** from https://platform.openai.com/
- *(Optional)* **Tavily API Key** (`https://tavily.com`) or **Serper API Key** for live Web Search

### 2. Configure Backend Environment Variables
Copy `backend/.env.example` to `backend/.env` and fill in your credentials:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/jarvis_ai?retryWrites=true&w=majority
JWT_SECRET=replace_with_a_64_character_random_secret
JWT_EXPIRES_IN=7d
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
SEARCH_PROVIDER=tavily
TAVILY_API_KEY=tvly-...
CLIENT_URL=http://localhost:5173
```

> **Security note:** Never commit `backend/.env` or expose any API keys in `frontend/`.

### 3. Install Dependencies

```bash
# Backend
cd jarvis-ai/backend
npm install

# Frontend
cd ../frontend
npm install
```

### 4. Run Locally (Development)

Open two terminals:

**Terminal 1 — Backend:**
```bash
cd jarvis-ai/backend
npm run dev
```

**Terminal 2 — Frontend:**
```bash
cd jarvis-ai/frontend
npm run dev
```

Open `http://localhost:5173` in your browser, create your profile, and start interacting with JARVIS.

---

## API Documentation

All private routes require a valid `jarvis_token` HTTP-only cookie or `Authorization: Bearer <token>` header.

| Group | Method | Endpoint | Description |
| :--- | :--- | :--- | :--- |
| **Health** | `GET` | `/api/health` | Check server, DB, OpenAI & Search config status |
| **Auth** | `POST` | `/api/auth/register` | Register user & set HTTP-only JWT cookie |
| **Auth** | `POST` | `/api/auth/login` | Authenticate user & set cookie |
| **Auth** | `POST` | `/api/auth/logout` | Clear session cookie |
| **Auth** | `GET` | `/api/auth/me` | Get authenticated user profile |
| **AI** | `POST` | `/api/ai/chat` | Send chat message (non-streaming) |
| **AI** | `POST` | `/api/ai/chat/stream` | Send chat message with SSE streaming |
| **AI** | `POST` | `/api/ai/regenerate` | Regenerate assistant response |
| **AI** | `POST` | `/api/ai/code` | Coding studio analysis (`explain`, `generate`, `debug`, `review`, `improve`, `structure`, `explain_error`) |
| **AI** | `POST` | `/api/ai/search` | Live backend web search + summary |
| **Conversations** | `GET` | `/api/conversations` | List user conversations |
| **Conversations** | `GET` | `/api/conversations/:id` | Get full conversation messages |
| **Conversations** | `POST` | `/api/conversations` | Create empty conversation |
| **Conversations** | `PATCH` | `/api/conversations/:id` | Rename conversation |
| **Conversations** | `DELETE` | `/api/conversations/:id` | Delete conversation |
| **Conversations** | `PATCH` | `/api/conversations/:id/messages/:messageId` | Edit user message |
| **Conversations** | `DELETE` | `/api/conversations/:id/messages/:messageId` | Delete message |
| **Memories** | `GET` | `/api/memories` | List/search memories (`?q=&type=`) |
| **Memories** | `POST` | `/api/memories` | Save user-approved memory |
| **Memories** | `PATCH` | `/api/memories/:id` | Update memory |
| **Memories** | `DELETE` | `/api/memories/:id` | Delete memory |
| **Tasks** | `GET` | `/api/tasks` | List tasks & summary counts |
| **Tasks** | `POST` | `/api/tasks` | Create task |
| **Tasks** | `PATCH` | `/api/tasks/:id` | Update task or mark complete |
| **Tasks** | `DELETE` | `/api/tasks/:id` | Delete task |
| **Notes** | `GET` | `/api/notes` | List/search personal notes (`?q=`) |
| **Notes** | `POST` | `/api/notes` | Create note |
| **Notes** | `PATCH` | `/api/notes/:id` | Update or pin note |
| **Notes** | `DELETE` | `/api/notes/:id` | Delete note |
| **Files** | `POST` | `/api/files/upload` | Upload & extract text from PDF/text/code |
| **Files** | `GET` | `/api/files` | List user files |
| **Files** | `GET` | `/api/files/:id` | Inspect file extracted text |
| **Files** | `POST` | `/api/files/:id/summarize` | AI document summary |
| **Files** | `POST` | `/api/files/:id/ask` | Ask a question about a file |
| **Files** | `DELETE` | `/api/files/:id` | Delete file record & disk file |
| **Settings** | `GET` | `/api/settings` | Fetch user settings |
| **Settings** | `PATCH` | `/api/settings` | Update profile, personality, voice, streaming |
| **Settings** | `DELETE` | `/api/settings/data` | Clear selected user data (`confirm: true`) |
| **Settings** | `DELETE` | `/api/settings/account` | Delete account (`password` + `"DELETE"`) |

---

## Testing & Verification

Run backend tests:
```bash
cd jarvis-ai/backend
npm test
```

Build frontend for production:
```bash
cd jarvis-ai/frontend
npm run build
```

---

## Deployment Guide

1. **Database (MongoDB Atlas)**:
   - Create a cluster on MongoDB Atlas, create a database user, allow network access, and copy the SRV connection string into `MONGODB_URI`.
2. **Backend (Render / Railway / Fly.io)**:
   - Root directory: `jarvis-ai/backend`
   - Build command: `npm install`
   - Start command: `npm start`
   - Set environment variables: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `OPENAI_API_KEY`, `CLIENT_URL=https://your-frontend-domain.com`, and optional `TAVILY_API_KEY`.
3. **Frontend (Vercel / Netlify / Cloudflare Pages)**:
   - Root directory: `jarvis-ai/frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Set environment variable: `VITE_API_URL=https://your-backend-domain.com/api`
4. **Cookies & CORS**:
   - Ensure `CLIENT_URL` on the backend matches your deployed frontend URL exactly (with `https://`) so `SameSite=None; Secure` HTTP-only cookies work across domains.
