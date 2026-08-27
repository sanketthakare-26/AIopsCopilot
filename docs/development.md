# AI Ops Copilot — Development & Setup Guide

This document details the environment configuration, dependency installation, service execution, and testing commands for developers working on Stage 1 of the **AI Ops Copilot**.

---

## Environment Setup

### Prerequisites
1. **Node.js**: v18.x or v20.x
2. **Python**: v3.10+
3. **MongoDB**: Local instance running on `mongodb://127.0.0.1:27017` or a MongoDB Atlas URI.

---

## 1. Backend Setup (`backend/`)

```bash
cd backend
npm install
npx playwright install chromium
cp .env.example .env
```

Set configuration in `.env`:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/ai_ops_copilot
FRONTEND_URL=http://localhost:5173
ANALYZER_TIMEOUT_MS=15000
SCREENSHOT_DIR=uploads/screenshots
```

### Development Server
```bash
npm run dev
```
Starts Express backend on `http://localhost:5000` with hot reloading via `tsx`.

### Production Build
```bash
npm run build
npm start
```

---

## 2. Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
```

### Development Server
```bash
npm run dev
```
Starts Vite dev server on `http://localhost:5173` with auto-proxying `/api` requests to backend on port 5000.

### Production Build
```bash
npm run build
```

---

## 3. Python Agent Service Setup (`agent-service/`)

```bash
cd agent-service
python -m venv venv

# On Linux/macOS:
source venv/bin/activate

# On Windows:
venv\Scripts\activate

pip install -r requirements.txt
python main.py
```
Runs placeholder FastAPI agent service on `http://localhost:8000`.

---

## 4. Running Automated Tests

### Backend Tests (Vitest)
```bash
cd backend
npm test
```
Executes unit and integration test suites covering:
- URL validation & security checks
- Deterministic error normalization & SHA-256 signature hashing
- Web Analyzer exception handling & Playwright fallback
- REST API endpoint behavior & pagination
