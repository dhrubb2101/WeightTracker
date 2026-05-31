# Gainz Log — Workout Progress Tracker

## Overview
Dark-mode Expo (React Native) + FastAPI mobile app for tracking weekly gym progress. Single-user (no auth). Users enter a weekly split via PDF, typed text, or voice (Whisper transcription), then log daily workouts (weight × reps) per exercise. The app visualizes per-exercise top weight in a Mon–Sun grid and uses Claude Sonnet 4.5 to grade weekly progress vs last week.

## Tech Stack
- Frontend: Expo SDK 54, expo-router, react-native-keyboard-controller, expo-audio (recorder), expo-document-picker, @expo/vector-icons (Ionicons).
- Backend: FastAPI + Motor (MongoDB), pypdf, emergentintegrations (Claude Sonnet 4.5 chat, Whisper-1 STT).
- AI: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) via Emergent Universal LLM Key.

## Core Features
- Onboarding with three split entry methods: PDF upload, typed text, voice note.
- Split screen: Mon–Sun day cards, add/edit/delete exercises, AI exercise search ("ChatGPT"-style).
- Inline "Log" today's workout from each exercise (sets with weight & reps), upsert per day.
- Progress screen: per-exercise 7-cell Mon→Sun grid showing top set weight; ▲/▼/● diff vs last week.
- Summary screen: on-demand AI weekly summary with overall status (PROGRESSING / MAINTAINING / LAGGING) + per-exercise breakdown.

## API Endpoints
- `GET /api/` — health
- `POST /api/split/parse-text` — Claude parses raw text → structured Split
- `POST /api/split/parse-pdf` — extracts PDF text via pypdf → Claude → Split
- `POST /api/transcribe` — Whisper-1 transcribes audio file → text
- `GET /api/split` / `POST /api/split` / `PUT /api/split/{id}` — split CRUD (single active)
- `POST /api/exercise/search` — Claude returns related exercise names
- `POST /api/logs` — upsert workout log (exercise_id + date)
- `GET /api/logs/week?week_start=YYYY-MM-DD` — 7-day log window
- `DELETE /api/logs/{id}`
- `POST /api/summary/weekly` — Claude weekly comparison summary

## Mongo Collections
- `splits` — one active split (others archived with `is_active=false`)
- `workout_logs` — one row per (exercise_id, date) with top_weight and sets[]

## Status
Backend: 17/17 automated tests passing (parse-text, parse-pdf, split CRUD, exercise search, logs CRUD/upsert, week query, weekly summary).
Frontend: rendered & navigable; flows wired to live API.

## Testing Notes
- Sample split PDF (6-day split) parses correctly into 6 days × 5 exercises.
- LiteLLM transient "Budget exceeded" can occur if many AI calls fire back-to-back on the Emergent key; resolves after a short wait.
