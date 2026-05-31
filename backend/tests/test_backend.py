"""Backend tests for Gainz Log - covers all endpoints in /app/backend/server.py."""
import os
import time
import pytest
import requests

# ------------------------- Health -------------------------

def test_health_root(api_client, base_url):
    r = api_client.get(f"{base_url}/api/")
    assert r.status_code == 200
    data = r.json()
    assert data.get("ok") is True
    assert data.get("service") == "gainz-log"


# ------------------------- Split: parse-text -------------------------

SAMPLE_SPLIT_TEXT = """
Day 1 - Chest + Triceps
- Barbell Bench Press 4x6-8
- Incline Dumbbell Press 3x8-10
- Cable Flyes 3x10-12
- Tricep Pushdown 3x10-12

Day 2 - Back + Biceps
- Deadlift 4x5
- Pull Ups 3x8-10
- Barbell Row 3x8-10
- Barbell Curl 3x10

Day 3 - Legs
- Back Squat 4x6-8
- Romanian Deadlift 3x8-10
- Leg Press 3x10-12
- Calf Raise 4x12

Day 4 - Shoulders
- Overhead Press 4x6-8
- Lateral Raise 3x12-15
- Rear Delt Fly 3x12-15

Day 5 - Arms
- Close-Grip Bench 3x8
- Hammer Curl 3x10
- Skullcrusher 3x10

Day 6 - Full Body
- Front Squat 3x8
- Pendlay Row 3x8
- Push Press 3x6
"""


@pytest.fixture(scope="module")
def parsed_split(api_client, base_url):
    r = api_client.post(f"{base_url}/api/split/parse-text", json={"text": SAMPLE_SPLIT_TEXT}, timeout=120)
    assert r.status_code == 200, f"parse-text failed: {r.status_code} {r.text[:300]}"
    data = r.json()
    return data


def test_split_parse_text_structure(parsed_split):
    assert isinstance(parsed_split.get("days"), list)
    assert len(parsed_split["days"]) >= 6
    for d in parsed_split["days"]:
        assert "day_index" in d
        assert isinstance(d["day_index"], int)
        assert 0 <= d["day_index"] <= 6
        assert isinstance(d.get("exercises"), list)
        for ex in d["exercises"]:
            assert ex.get("name")
            assert "sets" in ex
            assert "reps" in ex


# ------------------------- Split: parse-pdf -------------------------

PDF_URL = "https://customer-assets.emergentagent.com/job_8236cf38-0027-4f69-91b7-4af674a49846/artifacts/qeq44224_Optimized_6_Day_Workout_Split_v2.pdf"


@pytest.fixture(scope="module")
def sample_pdf_bytes():
    r = requests.get(PDF_URL, timeout=60)
    assert r.status_code == 200, f"PDF download failed: {r.status_code}"
    return r.content


def test_split_parse_pdf(base_url, sample_pdf_bytes):
    files = {"file": ("split.pdf", sample_pdf_bytes, "application/pdf")}
    r = requests.post(f"{base_url}/api/split/parse-pdf", files=files, timeout=180)
    assert r.status_code == 200, f"parse-pdf failed: {r.status_code} {r.text[:300]}"
    data = r.json()
    assert isinstance(data.get("days"), list)
    # Expect 6 days
    assert len(data["days"]) >= 6, f"Expected >=6 days, got {len(data['days'])}"
    # All day_index in valid range
    for d in data["days"]:
        assert 0 <= d["day_index"] <= 6
        assert d.get("title")


# ------------------------- Split: save / get / update -------------------------

@pytest.fixture(scope="module")
def saved_split(api_client, base_url, parsed_split):
    parsed_split["name"] = "TEST_Split"
    r = api_client.post(f"{base_url}/api/split", json=parsed_split, timeout=60)
    assert r.status_code == 200, f"save split failed: {r.text[:300]}"
    data = r.json()
    assert data.get("is_active") is True
    assert "_id" not in data
    assert data.get("id")
    return data


def test_split_save_marks_active(saved_split):
    assert saved_split["is_active"] is True
    assert saved_split["name"] == "TEST_Split"


def test_split_get_active(api_client, base_url, saved_split):
    r = api_client.get(f"{base_url}/api/split")
    assert r.status_code == 200
    data = r.json()
    assert data is not None
    assert data["id"] == saved_split["id"]
    assert data["is_active"] is True
    assert "_id" not in data


def test_split_update(api_client, base_url, saved_split):
    days = saved_split["days"]
    # Add an exercise to day 0
    if days and days[0].get("exercises") is not None:
        days[0]["exercises"].append({"id": "test-ex-id", "name": "TEST_Pec Deck", "sets": 3, "reps": "10-12"})
    body = {"name": "TEST_Split_Updated", "days": days}
    r = api_client.put(f"{base_url}/api/split/{saved_split['id']}", json=body, timeout=60)
    assert r.status_code == 200, f"update failed: {r.text[:300]}"
    data = r.json()
    assert data["name"] == "TEST_Split_Updated"
    names = [e["name"] for e in data["days"][0]["exercises"]]
    assert "TEST_Pec Deck" in names
    assert "_id" not in data


def test_split_update_not_found(api_client, base_url):
    r = api_client.put(f"{base_url}/api/split/nonexistent-id-xxxx", json={"days": []}, timeout=30)
    assert r.status_code == 404


# ------------------------- Exercise search -------------------------

def test_exercise_search(api_client, base_url):
    r = api_client.post(f"{base_url}/api/exercise/search", json={"query": "lateral raise"}, timeout=120)
    assert r.status_code == 200, f"{r.status_code} {r.text[:300]}"
    data = r.json()
    assert "results" in data
    assert isinstance(data["results"], list)
    assert 1 <= len(data["results"]) <= 8
    for item in data["results"]:
        assert isinstance(item, str)
        assert len(item) > 0


def test_exercise_search_empty(api_client, base_url):
    r = api_client.post(f"{base_url}/api/exercise/search", json={"query": ""}, timeout=30)
    assert r.status_code == 200
    assert r.json().get("results") == []


# ------------------------- Logs CRUD -------------------------

EXERCISE_ID = "test-ex-bench-001"
TEST_DATE = "2026-01-05"  # Monday


@pytest.fixture(scope="module")
def created_log(api_client, base_url):
    body = {
        "exercise_id": EXERCISE_ID,
        "exercise_name": "TEST_Bench Press",
        "date": TEST_DATE,
        "sets": [{"weight": 80, "reps": 8}, {"weight": 85, "reps": 6}, {"weight": 90, "reps": 4}],
    }
    r = api_client.post(f"{base_url}/api/logs", json=body, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


def test_create_log(created_log):
    assert created_log["top_weight"] == 90
    assert created_log["day_of_week"] == 0  # Monday
    assert created_log["exercise_name"] == "TEST_Bench Press"
    assert created_log["date"] == TEST_DATE
    assert created_log.get("id")
    assert "_id" not in created_log


def test_log_upsert_no_duplicate(api_client, base_url, created_log):
    body = {
        "exercise_id": EXERCISE_ID,
        "exercise_name": "TEST_Bench Press",
        "date": TEST_DATE,
        "sets": [{"weight": 100, "reps": 5}, {"weight": 95, "reps": 6}],
    }
    r = api_client.post(f"{base_url}/api/logs", json=body, timeout=30)
    assert r.status_code == 200
    data = r.json()
    # Should reuse the existing id (upsert) and update top_weight
    assert data["id"] == created_log["id"]
    assert data["top_weight"] == 100
    # Verify single record via week endpoint
    r2 = api_client.get(f"{base_url}/api/logs/week", params={"week_start": TEST_DATE})
    logs = r2.json().get("logs", [])
    matches = [lg for lg in logs if lg["exercise_id"] == EXERCISE_ID and lg["date"] == TEST_DATE]
    assert len(matches) == 1, f"Expected 1 upsert, got {len(matches)}"


def test_get_week_logs(api_client, base_url, created_log):
    r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": TEST_DATE})
    assert r.status_code == 200
    data = r.json()
    assert data["week_start"] == TEST_DATE
    assert isinstance(data["logs"], list)
    assert any(lg["id"] == created_log["id"] for lg in data["logs"])


def test_get_week_logs_excludes_outside_range(api_client, base_url):
    # Outside week (2026-02-02 Monday onwards) - should not include 2026-01-05 log
    r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": "2026-02-02"})
    assert r.status_code == 200
    logs = r.json().get("logs", [])
    assert not any(lg.get("date") == TEST_DATE for lg in logs)


# ------------------------- Weekly summary -------------------------

VALID_STATUSES = {"consistent_increment", "slow_progress", "lacking"}


def _assert_summary_envelope(data, expected_week_start):
    """Validate required top-level keys + types of the new weekly-summary schema."""
    assert data.get("week_start") == expected_week_start
    assert isinstance(data.get("muscle_groups"), list), "muscle_groups must be a list"
    for mg in data["muscle_groups"]:
        assert isinstance(mg, str) and mg, "muscle_groups items must be non-empty strings"
    assert isinstance(data.get("muscle_groups_summary"), str) and len(data["muscle_groups_summary"]) > 0
    assert data.get("overall_status") in VALID_STATUSES
    assert isinstance(data.get("overall_summary"), str) and len(data["overall_summary"]) > 0
    assert isinstance(data.get("days"), list), "days must be a list"


def test_weekly_summary_no_logs(api_client, base_url):
    """When an active split exists but no logs this week -> placeholder with empty days/muscle_groups."""
    # Use a far-future week with no logs (split was saved earlier in suite via `saved_split` fixture)
    week = "2030-01-07"  # Monday
    r = api_client.post(f"{base_url}/api/summary/weekly", json={"week_start": week}, timeout=30)
    assert r.status_code == 200, r.text[:300]
    data = r.json()
    _assert_summary_envelope(data, week)
    # Placeholder: no logs this week -> empty days, empty muscle_groups
    assert data["days"] == []
    assert data["muscle_groups"] == []
    assert data["overall_status"] == "lacking"


def test_weekly_summary_no_active_split(api_client, base_url):
    """When no active split exists -> placeholder with empty muscle_groups and days arrays.

    We force this by deactivating all splits, calling the endpoint, then restoring the active flag.
    Uses direct MongoDB access via motor to flip is_active.
    """
    import asyncio
    from motor.motor_asyncio import AsyncIOMotorClient

    mongo_url = os.environ.get("MONGO_URL")
    db_name = os.environ.get("DB_NAME")
    if not mongo_url or not db_name:
        # Load backend .env if env not already populated
        from dotenv import load_dotenv
        load_dotenv("/app/backend/.env")
        mongo_url = os.environ.get("MONGO_URL")
        db_name = os.environ.get("DB_NAME")
    if not mongo_url or not db_name:
        pytest.skip("MONGO_URL/DB_NAME not available to manipulate active split flag")

    async def flip(flag_value):
        mc = AsyncIOMotorClient(mongo_url)
        try:
            await mc[db_name].splits.update_many({}, {"$set": {"is_active": flag_value}})
        finally:
            mc.close()

    def _run(coro):
        try:
            return asyncio.run(coro)
        except RuntimeError:
            loop = asyncio.new_event_loop()
            try:
                return loop.run_until_complete(coro)
            finally:
                loop.close()

    # Snapshot existing active split ids so we can restore exactly one of them
    r0 = api_client.get(f"{base_url}/api/split")
    active_before = r0.json()
    active_id = active_before.get("id") if active_before else None

    try:
        _run(flip(False))
        # Verify no active split
        r_check = api_client.get(f"{base_url}/api/split")
        assert r_check.json() is None, "Split deactivation failed"

        week = "2030-02-04"  # Monday
        r = api_client.post(f"{base_url}/api/summary/weekly", json={"week_start": week}, timeout=30)
        assert r.status_code == 200, r.text[:300]
        data = r.json()
        _assert_summary_envelope(data, week)
        assert data["muscle_groups"] == []
        assert data["days"] == []
    finally:
        # Restore: only mark the previously-active split as active again
        if active_id:
            async def restore():
                mc = AsyncIOMotorClient(mongo_url)
                try:
                    await mc[db_name].splits.update_one({"id": active_id}, {"$set": {"is_active": True}})
                finally:
                    mc.close()
            _run(restore())


def test_weekly_summary_with_logs(api_client, base_url, created_log):
    """When logs exist this week -> full per-day structured response from the LLM."""
    # Seed a "last week" log for the same exercise to enable comparison
    last_week_date = "2025-12-29"  # Monday before 2026-01-05
    api_client.post(f"{base_url}/api/logs", json={
        "exercise_id": EXERCISE_ID,
        "exercise_name": "TEST_Bench Press",
        "date": last_week_date,
        "sets": [{"weight": 80, "reps": 6}],
    }, timeout=30)

    r = api_client.post(f"{base_url}/api/summary/weekly", json={"week_start": TEST_DATE}, timeout=180)
    assert r.status_code == 200, r.text[:300]
    data = r.json()
    _assert_summary_envelope(data, TEST_DATE)
    # With logs + active split, we expect a populated response
    assert len(data["days"]) > 0, "Expected at least one day in response when logs exist"
    assert len(data["muscle_groups"]) > 0, "Expected non-empty muscle_groups when split is active"

    # Validate each day
    day_indices_seen = set()
    for day in data["days"]:
        assert isinstance(day.get("day_index"), int)
        assert 0 <= day["day_index"] <= 6
        assert day["day_index"] not in day_indices_seen, "Duplicate day_index"
        day_indices_seen.add(day["day_index"])
        assert isinstance(day.get("day_title"), str) and len(day["day_title"]) > 0
        assert isinstance(day.get("muscles_focused"), list)
        for m in day["muscles_focused"]:
            assert isinstance(m, str) and m
        assert isinstance(day.get("exercises"), list)
        assert isinstance(day.get("day_conclusion"), str) and len(day["day_conclusion"]) > 0

        # Validate each exercise
        for ex in day["exercises"]:
            assert ex.get("name"), "Exercise must have a name"
            assert ex.get("status") in VALID_STATUSES, f"Invalid status: {ex.get('status')}"
            # Optional fields, but if present must be correct type
            if "this_week" in ex:
                assert isinstance(ex["this_week"], (int, float))
            if "last_week" in ex:
                assert isinstance(ex["last_week"], (int, float))
            if "note" in ex:
                assert isinstance(ex["note"], str)
            if "recommendation" in ex:
                assert isinstance(ex["recommendation"], str)

    # The bench-press exercise we logged (this_week top=100 vs last_week top=80) should show up
    # somewhere with a non-lacking status (consistent_increment expected).
    all_exercise_names = [
        ex["name"].lower()
        for day in data["days"]
        for ex in day.get("exercises", [])
    ]
    assert any("bench" in n for n in all_exercise_names), \
        f"Expected the logged bench-press exercise in the response. Got: {all_exercise_names}"


# ------------------------- Delete log + cleanup -------------------------

def test_delete_log(api_client, base_url, created_log):
    r = api_client.delete(f"{base_url}/api/logs/{created_log['id']}")
    assert r.status_code == 200
    assert r.json().get("ok") is True

    # Verify gone in week query
    r2 = api_client.get(f"{base_url}/api/logs/week", params={"week_start": TEST_DATE})
    logs = r2.json().get("logs", [])
    assert not any(lg["id"] == created_log["id"] for lg in logs)


# ------------------------- Cleanup of last-week seed log -------------------------

def test_cleanup_seed_logs(api_client, base_url):
    r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": "2025-12-29"})
    for lg in r.json().get("logs", []):
        if lg.get("exercise_id") == EXERCISE_ID:
            api_client.delete(f"{base_url}/api/logs/{lg['id']}")


# ------------------------- Batch logs endpoint -------------------------

BATCH_DATE = "2026-01-12"  # Monday
BATCH_EX_A = "test-batch-ex-a"
BATCH_EX_B = "test-batch-ex-b"
BATCH_EX_C = "test-batch-ex-c"


def _week_logs_for(api_client, base_url, date, exercise_ids):
    r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": date})
    assert r.status_code == 200
    return [lg for lg in r.json().get("logs", []) if lg.get("exercise_id") in exercise_ids]


def test_batch_logs_cleanup_pre(api_client, base_url):
    """Pre-clean any leftover logs for batch test exercises."""
    for wk in [BATCH_DATE, "2025-12-29", "2026-01-05"]:
        r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": wk})
        for lg in r.json().get("logs", []):
            if lg.get("exercise_id") in {BATCH_EX_A, BATCH_EX_B, BATCH_EX_C}:
                api_client.delete(f"{base_url}/api/logs/{lg['id']}")


def test_batch_logs_create(api_client, base_url):
    """POST /api/logs/batch creates new logs with top_weight=weight and sets=[{weight,reps:0}]."""
    body = {
        "date": BATCH_DATE,
        "entries": [
            {"exercise_id": BATCH_EX_A, "exercise_name": "TEST_Batch Squat", "weight": 100.0},
            {"exercise_id": BATCH_EX_B, "exercise_name": "TEST_Batch Bench", "weight": 80.0},
        ],
    }
    r = api_client.post(f"{base_url}/api/logs/batch", json=body, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["date"] == BATCH_DATE
    assert isinstance(data.get("saved"), list)
    assert len(data["saved"]) == 2
    for lg in data["saved"]:
        assert lg["date"] == BATCH_DATE
        assert lg["day_of_week"] == 0  # Monday
        assert "_id" not in lg
        assert len(lg["sets"]) == 1
        assert lg["sets"][0]["reps"] == 0
        assert lg["sets"][0]["weight"] == lg["top_weight"]
        if lg["exercise_id"] == BATCH_EX_A:
            assert lg["top_weight"] == 100.0
        elif lg["exercise_id"] == BATCH_EX_B:
            assert lg["top_weight"] == 80.0

    # Verify persistence via GET /api/logs/week
    persisted = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A, BATCH_EX_B})
    assert len(persisted) == 2
    weights = {lg["exercise_id"]: lg["top_weight"] for lg in persisted}
    assert weights[BATCH_EX_A] == 100.0
    assert weights[BATCH_EX_B] == 80.0


def test_batch_logs_update_no_duplicate(api_client, base_url):
    """Second batch call for same exercise+date should UPDATE existing log (not duplicate)."""
    body = {
        "date": BATCH_DATE,
        "entries": [
            {"exercise_id": BATCH_EX_A, "exercise_name": "TEST_Batch Squat", "weight": 110.0},
            {"exercise_id": BATCH_EX_B, "exercise_name": "TEST_Batch Bench", "weight": 82.5},
        ],
    }
    r = api_client.post(f"{base_url}/api/logs/batch", json=body, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["saved"]) == 2

    # Verify via GET /api/logs/week - still only 1 entry per exercise
    persisted = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A, BATCH_EX_B})
    assert len(persisted) == 2, f"Expected 2 logs (no duplicates), got {len(persisted)}"
    weights = {lg["exercise_id"]: lg["top_weight"] for lg in persisted}
    assert weights[BATCH_EX_A] == 110.0, "top_weight should update to 110"
    assert weights[BATCH_EX_B] == 82.5, "top_weight should update to 82.5"
    # Verify single set with reps=0
    for lg in persisted:
        assert len(lg["sets"]) == 1
        assert lg["sets"][0]["reps"] == 0


def test_batch_logs_weight_zero_deletes(api_client, base_url):
    """weight=0 for an existing exercise+date should DELETE that log."""
    # First confirm BATCH_EX_A exists for BATCH_DATE
    pre = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A})
    assert len(pre) == 1

    body = {
        "date": BATCH_DATE,
        "entries": [
            {"exercise_id": BATCH_EX_A, "exercise_name": "TEST_Batch Squat", "weight": 0.0},
        ],
    }
    r = api_client.post(f"{base_url}/api/logs/batch", json=body, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    # Deleted entries should not appear in saved
    assert data["saved"] == [] or all(lg["exercise_id"] != BATCH_EX_A for lg in data["saved"])

    # Verify deletion via GET /api/logs/week
    post = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A})
    assert len(post) == 0, "weight=0 should delete the log"

    # BATCH_EX_B should still exist (untouched)
    other = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_B})
    assert len(other) == 1


def test_batch_logs_mixed_create_update_delete(api_client, base_url):
    """A single batch call can mix new creates, updates, and zero-weight deletes."""
    body = {
        "date": BATCH_DATE,
        "entries": [
            # New exercise C - create
            {"exercise_id": BATCH_EX_C, "exercise_name": "TEST_Batch Deadlift", "weight": 140.0},
            # Existing exercise B - update
            {"exercise_id": BATCH_EX_B, "exercise_name": "TEST_Batch Bench", "weight": 85.0},
            # Existing exercise A already deleted (re-create now)
            {"exercise_id": BATCH_EX_A, "exercise_name": "TEST_Batch Squat", "weight": 105.0},
        ],
    }
    r = api_client.post(f"{base_url}/api/logs/batch", json=body, timeout=30)
    assert r.status_code == 200, r.text

    persisted = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A, BATCH_EX_B, BATCH_EX_C})
    weights = {lg["exercise_id"]: lg["top_weight"] for lg in persisted}
    assert weights == {BATCH_EX_A: 105.0, BATCH_EX_B: 85.0, BATCH_EX_C: 140.0}


def test_batch_logs_empty_entries(api_client, base_url):
    """Empty entries list should be a no-op and return 200."""
    r = api_client.post(f"{base_url}/api/logs/batch", json={"date": BATCH_DATE, "entries": []}, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert data["saved"] == []
    assert data["date"] == BATCH_DATE


def test_batch_logs_cleanup_post(api_client, base_url):
    """Cleanup all batch test logs."""
    r = api_client.get(f"{base_url}/api/logs/week", params={"week_start": BATCH_DATE})
    for lg in r.json().get("logs", []):
        if lg.get("exercise_id") in {BATCH_EX_A, BATCH_EX_B, BATCH_EX_C}:
            api_client.delete(f"{base_url}/api/logs/{lg['id']}")
    # Verify cleanup
    leftover = _week_logs_for(api_client, base_url, BATCH_DATE, {BATCH_EX_A, BATCH_EX_B, BATCH_EX_C})
    assert leftover == []
