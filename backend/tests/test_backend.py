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

def test_weekly_summary_no_logs(api_client, base_url):
    # Use a far-future week with no logs
    r = api_client.post(f"{base_url}/api/summary/weekly", json={"week_start": "2030-01-07"}, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert data["overall_status"] == "slow_progress"
    assert "No workouts" in data["overall_summary"] or "log" in data["overall_summary"].lower()
    assert data["exercises"] == []


def test_weekly_summary_with_logs(api_client, base_url, created_log):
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
    assert data.get("overall_status") in {"consistent_increment", "slow_progress", "lacking"}
    assert isinstance(data.get("overall_summary"), str) and len(data["overall_summary"]) > 0
    assert isinstance(data.get("exercises"), list)
    for ex in data["exercises"]:
        assert ex.get("name")
        assert ex.get("status") in {"consistent_increment", "slow_progress", "lacking"}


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
