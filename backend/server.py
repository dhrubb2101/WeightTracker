from fastapi import FastAPI, APIRouter, UploadFile, File, Form, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import json
import logging
import tempfile
import uuid
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

from pydantic import BaseModel, Field

from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText

from pypdf import PdfReader


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
CLAUDE_MODEL = "claude-sonnet-4-5-20250929"

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI()
api_router = APIRouter(prefix="/api")


# ============================= Models =============================


class ExerciseSet(BaseModel):
    weight: float
    reps: int


class Exercise(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    sets: int = 3
    reps: str = "8-12"  # range string


class SplitDay(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    day_index: int  # 0..6 (0 = Monday)
    title: str
    exercises: List[Exercise] = []


class Split(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str = "My Split"
    days: List[SplitDay] = []
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class WorkoutLog(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exercise_id: str
    exercise_name: str
    date: str  # YYYY-MM-DD
    day_of_week: int  # 0..6 (Monday = 0)
    sets: List[ExerciseSet] = []
    top_weight: float = 0.0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class LogCreate(BaseModel):
    exercise_id: str
    exercise_name: str
    date: str
    sets: List[ExerciseSet]


class BatchLogEntry(BaseModel):
    exercise_id: str
    exercise_name: str
    weight: float


class BatchLogRequest(BaseModel):
    date: str
    entries: List[BatchLogEntry]


class SplitUpdate(BaseModel):
    name: Optional[str] = None
    days: List[SplitDay]


class ParseRequest(BaseModel):
    text: str


class SearchRequest(BaseModel):
    query: str


class SummaryRequest(BaseModel):
    week_start: Optional[str] = None  # YYYY-MM-DD (Monday)


# ============================= Helpers =============================


def _strip_mongo(doc: dict) -> dict:
    if doc is None:
        return doc
    doc.pop("_id", None)
    return doc


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _monday_of(date_str: str) -> str:
    d = datetime.strptime(date_str, "%Y-%m-%d")
    return (d - timedelta(days=d.weekday())).strftime("%Y-%m-%d")


def _day_index(date_str: str) -> int:
    d = datetime.strptime(date_str, "%Y-%m-%d")
    return d.weekday()  # Mon = 0


SPLIT_PARSER_SYSTEM = """You are a strict JSON extractor for gym workout splits.
Output ONLY valid JSON, no prose, no markdown fences. Schema:
{
  "name": "string (short title for the split)",
  "days": [
    {
      "day_index": 0,
      "title": "Day 1 - Chest + Biceps",
      "exercises": [
        {"name": "Incline Dumbbell Press", "sets": 2, "reps": "6-10"}
      ]
    }
  ]
}
Rules:
- day_index: 0=Monday, 1=Tuesday, ... 6=Sunday. If the input says "Day 1" map to 0, "Day 2" -> 1, etc.
- Keep exercise names clean (Title Case, no bullet chars).
- sets: integer (default 3 if unknown). reps: string range like "8-12" or "10" (default "8-12").
- Include EVERY exercise mentioned. Do not invent.
- Return ONLY the JSON object.
"""


async def _claude_parse_split(raw_text: str) -> dict:
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "EMERGENT_LLM_KEY missing")
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"split-parse-{uuid.uuid4()}",
        system_message=SPLIT_PARSER_SYSTEM,
    ).with_model("anthropic", CLAUDE_MODEL)
    msg = UserMessage(text=f"Parse this workout split into the JSON schema:\n\n{raw_text}")
    resp = await chat.send_message(msg)
    text = resp.strip() if isinstance(resp, str) else str(resp).strip()
    # Strip code fences if present
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
        text = text.strip()
    # Best-effort JSON extraction
    try:
        return json.loads(text)
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            return json.loads(text[start : end + 1])
        raise HTTPException(500, f"Could not parse split JSON: {text[:200]}")


def _ensure_full_split(parsed: dict) -> Split:
    name = parsed.get("name") or "My Split"
    days_in = parsed.get("days") or []
    days: List[SplitDay] = []
    seen_indices = set()
    for d in days_in:
        di = int(d.get("day_index", 0))
        if di in seen_indices:
            continue
        seen_indices.add(di)
        exs = []
        for ex in d.get("exercises") or []:
            exs.append(
                Exercise(
                    name=str(ex.get("name", "Exercise")).strip(),
                    sets=int(ex.get("sets") or 3),
                    reps=str(ex.get("reps") or "8-12"),
                )
            )
        days.append(
            SplitDay(
                day_index=di,
                title=str(d.get("title") or f"Day {di+1}"),
                exercises=exs,
            )
        )
    days.sort(key=lambda x: x.day_index)
    return Split(name=name, days=days, is_active=True)


# ============================= Routes =============================


@api_router.get("/")
async def root():
    return {"ok": True, "service": "gainz-log"}


# ---- Split ----


@api_router.get("/split")
async def get_active_split():
    doc = await db.splits.find_one({"is_active": True}, {"_id": 0})
    return doc  # may be None


@api_router.post("/split/parse-text")
async def parse_split_text(body: ParseRequest):
    parsed = await _claude_parse_split(body.text)
    split = _ensure_full_split(parsed)
    return split.dict()


@api_router.post("/split/parse-pdf")
async def parse_split_pdf(file: UploadFile = File(...)):
    content = await file.read()
    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        reader = PdfReader(tmp_path)
        text = "\n".join((p.extract_text() or "") for p in reader.pages)
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass
    if not text.strip():
        raise HTTPException(400, "Could not extract text from PDF")
    parsed = await _claude_parse_split(text)
    split = _ensure_full_split(parsed)
    return split.dict()


@api_router.post("/split")
async def save_split(split: Split):
    # Deactivate any previous, then insert new active
    await db.splits.update_many({"is_active": True}, {"$set": {"is_active": False}})
    payload = split.dict()
    payload["is_active"] = True
    payload["created_at"] = payload["created_at"].isoformat() if isinstance(payload["created_at"], datetime) else payload["created_at"]
    await db.splits.insert_one(payload.copy())
    return _strip_mongo(payload)


@api_router.put("/split/{split_id}")
async def update_split(split_id: str, body: SplitUpdate):
    update = {"days": [d.dict() for d in body.days]}
    if body.name:
        update["name"] = body.name
    res = await db.splits.update_one({"id": split_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(404, "Split not found")
    doc = await db.splits.find_one({"id": split_id}, {"_id": 0})
    return doc


# ---- Voice / Transcribe ----


@api_router.post("/transcribe")
async def transcribe_audio(file: UploadFile = File(...)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "EMERGENT_LLM_KEY missing")
    # Determine extension
    name = file.filename or "audio.m4a"
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else "m4a"
    if ext not in {"mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm"}:
        ext = "m4a"
    content = await file.read()
    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        result = await stt.transcribe(file=tmp_path, model="whisper-1", response_format="text")
        text = result if isinstance(result, str) else getattr(result, "text", str(result))
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass
    return {"text": text}


# ---- Exercise AI search ----


SEARCH_SYSTEM = """You are an expert strength coach. Given a short query, return a JSON array of up to 8 matching or related exercise names (concise, Title Case, no descriptions, no bullets). Output ONLY a JSON array of strings. Example: ["Barbell Bench Press", "Incline Dumbbell Press"]"""


@api_router.post("/exercise/search")
async def exercise_search(body: SearchRequest):
    q = body.query.strip()
    if not q:
        return {"results": []}
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "EMERGENT_LLM_KEY missing")
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"search-{uuid.uuid4()}",
        system_message=SEARCH_SYSTEM,
    ).with_model("anthropic", CLAUDE_MODEL)
    resp = await chat.send_message(UserMessage(text=f"Query: {q}"))
    text = resp.strip() if isinstance(resp, str) else str(resp).strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
        text = text.strip()
    try:
        arr = json.loads(text)
    except Exception:
        start = text.find("[")
        end = text.rfind("]")
        arr = json.loads(text[start : end + 1]) if start >= 0 else []
    arr = [str(x).strip() for x in arr if str(x).strip()][:8]
    return {"results": arr}


# ---- Logs ----


@api_router.post("/logs")
async def upsert_log(body: LogCreate):
    top_weight = max((s.weight for s in body.sets), default=0.0)
    doy = _day_index(body.date)
    existing = await db.workout_logs.find_one(
        {"exercise_id": body.exercise_id, "date": body.date}, {"_id": 0}
    )
    if existing:
        update = {
            "sets": [s.dict() for s in body.sets],
            "top_weight": top_weight,
            "exercise_name": body.exercise_name,
            "day_of_week": doy,
        }
        await db.workout_logs.update_one(
            {"id": existing["id"]}, {"$set": update}
        )
        existing.update(update)
        return existing
    log = WorkoutLog(
        exercise_id=body.exercise_id,
        exercise_name=body.exercise_name,
        date=body.date,
        day_of_week=doy,
        sets=body.sets,
        top_weight=top_weight,
    )
    payload = log.dict()
    payload["created_at"] = payload["created_at"].isoformat()
    await db.workout_logs.insert_one(payload.copy())
    return _strip_mongo(payload)


@api_router.delete("/exercise/{exercise_id}/logs")
async def delete_exercise_logs(exercise_id: str):
    """Delete all workout logs for a given exercise (used when removing the exercise from the split)."""
    res = await db.workout_logs.delete_many({"exercise_id": exercise_id})
    return {"deleted_count": res.deleted_count, "exercise_id": exercise_id}


@api_router.delete("/logs/{log_id}")
async def delete_log(log_id: str):
    await db.workout_logs.delete_one({"id": log_id})
    return {"ok": True}


@api_router.post("/logs/batch")
async def batch_upsert_logs(body: BatchLogRequest):
    """Upsert one log per exercise for a given date. weight = top_weight, sets = [{weight, reps:0}]."""
    doy = _day_index(body.date)
    saved = []
    for entry in body.entries:
        if entry.weight <= 0:
            # Treat 0 as "remove for that day"
            await db.workout_logs.delete_one(
                {"exercise_id": entry.exercise_id, "date": body.date}
            )
            continue
        existing = await db.workout_logs.find_one(
            {"exercise_id": entry.exercise_id, "date": body.date}, {"_id": 0}
        )
        if existing:
            update = {
                "top_weight": entry.weight,
                "sets": [{"weight": entry.weight, "reps": 0}],
                "exercise_name": entry.exercise_name,
                "day_of_week": doy,
            }
            await db.workout_logs.update_one({"id": existing["id"]}, {"$set": update})
            existing.update(update)
            saved.append(existing)
        else:
            log = WorkoutLog(
                exercise_id=entry.exercise_id,
                exercise_name=entry.exercise_name,
                date=body.date,
                day_of_week=doy,
                sets=[ExerciseSet(weight=entry.weight, reps=0)],
                top_weight=entry.weight,
            )
            payload = log.dict()
            payload["created_at"] = payload["created_at"].isoformat()
            await db.workout_logs.insert_one(payload.copy())
            saved.append(_strip_mongo(payload))
    return {"saved": saved, "date": body.date}


@api_router.get("/logs/week")
async def get_week_logs(week_start: Optional[str] = None):
    if not week_start:
        week_start = _monday_of(_today_str())
    start_d = datetime.strptime(week_start, "%Y-%m-%d")
    end_d = start_d + timedelta(days=6)
    end_str = end_d.strftime("%Y-%m-%d")
    cursor = db.workout_logs.find(
        {"date": {"$gte": week_start, "$lte": end_str}}, {"_id": 0}
    )
    logs = await cursor.to_list(length=2000)
    return {"week_start": week_start, "logs": logs}


# ---- Weekly Summary ----


SUMMARY_SYSTEM = """You are a strength coach AI analyzing a lifter's weekly training.

You will receive: the user's full split (with day titles and exercises), this week's logged weights (top set per exercise per date), and last week's logged weights for comparison.

For EACH exercise the user trained this week, compare top weight this week vs last week and classify as:
  - "consistent_increment": weight went up (positive PR)
  - "slow_progress": weight stayed exactly the same
  - "lacking": weight dropped, or the user missed the exercise this week

Output ONLY valid JSON, no prose, no markdown fences. Use this exact schema:
{
  "muscle_groups": ["Chest", "Triceps", "Back", "Biceps", "Legs", "Shoulders"],
  "muscle_groups_summary": "1-sentence overview of what muscles this split focuses on.",
  "overall_status": "consistent_increment" | "slow_progress" | "lacking",
  "overall_summary": "2-3 sentence motivational overall summary of the week.",
  "days": [
    {
      "day_index": 0,
      "day_title": "Day 1 - Chest + Triceps",
      "muscles_focused": ["Chest", "Triceps"],
      "exercises": [
        {
          "name": "Barbell Bench Press",
          "status": "consistent_increment",
          "this_week": 85,
          "last_week": 80,
          "note": "Up 5kg, solid PR.",
          "recommendation": "Try 87.5kg next week or add 1 rep at 85kg."
        }
      ],
      "day_conclusion": "1-2 sentence verdict for this day: what went well, what to focus on next session, recommendations like 'increase weight on bench, add reps on flyes'."
    }
  ]
}

Rules:
- Include EVERY day in the split that has at least one exercise. Order by day_index (0..6).
- For exercises not trained this week, set status="lacking", this_week=0, and note="Skipped this week".
- For exercises trained this week but no last_week data, set status="consistent_increment" (it's their baseline PR) and note like "First logged session — baseline 50kg."
- Recommendations should be specific: increase weight by X kg, add 1 rep, focus on form, deload, etc.
- muscle_groups: deduplicated list across the whole split.
- Keep prose concise and energetic (lifter-friendly).
"""


@api_router.post("/summary/weekly")
async def weekly_summary(body: SummaryRequest):
    week_start = body.week_start or _monday_of(_today_str())
    start_d = datetime.strptime(week_start, "%Y-%m-%d")
    last_start = (start_d - timedelta(days=7)).strftime("%Y-%m-%d")
    last_end = (start_d - timedelta(days=1)).strftime("%Y-%m-%d")
    end_str = (start_d + timedelta(days=6)).strftime("%Y-%m-%d")

    this_week = await db.workout_logs.find(
        {"date": {"$gte": week_start, "$lte": end_str}}, {"_id": 0}
    ).to_list(2000)
    last_week = await db.workout_logs.find(
        {"date": {"$gte": last_start, "$lte": last_end}}, {"_id": 0}
    ).to_list(2000)
    split_doc = await db.splits.find_one({"is_active": True}, {"_id": 0})

    if not split_doc:
        return {
            "week_start": week_start,
            "muscle_groups": [],
            "muscle_groups_summary": "No active split yet.",
            "overall_status": "slow_progress",
            "overall_summary": "Create a split first to get a personalized weekly report.",
            "days": [],
        }

    if not this_week:
        return {
            "week_start": week_start,
            "muscle_groups": [],
            "muscle_groups_summary": "Your split is set, but no workouts logged this week.",
            "overall_status": "lacking",
            "overall_summary": "No workouts logged this week yet. Log a session to see your progress!",
            "days": [],
        }

    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "EMERGENT_LLM_KEY missing")

    def compact(logs):
        return [
            {
                "exercise_id": item.get("exercise_id"),
                "name": item.get("exercise_name"),
                "date": item.get("date"),
                "day_of_week": item.get("day_of_week"),
                "top_weight": item.get("top_weight"),
            }
            for item in logs
        ]

    payload = {
        "split": {
            "name": split_doc.get("name"),
            "days": [
                {
                    "day_index": d.get("day_index"),
                    "title": d.get("title"),
                    "exercises": [
                        {"id": e.get("id"), "name": e.get("name"), "sets": e.get("sets"), "reps": e.get("reps")}
                        for e in d.get("exercises", [])
                    ],
                }
                for d in split_doc.get("days", [])
            ],
        },
        "this_week": compact(this_week),
        "last_week": compact(last_week),
    }

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"summary-{uuid.uuid4()}",
        system_message=SUMMARY_SYSTEM,
    ).with_model("anthropic", CLAUDE_MODEL)
    resp = await chat.send_message(
        UserMessage(text=f"Data:\n{json.dumps(payload, indent=2)}\n\nProduce the JSON summary now.")
    )
    text = resp.strip() if isinstance(resp, str) else str(resp).strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
        text = text.strip()
    try:
        data = json.loads(text)
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        data = json.loads(text[start : end + 1]) if start >= 0 else {}
    data["week_start"] = week_start
    return data


# ============================= App wiring =============================

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
