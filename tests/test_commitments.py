import json
import pytest
from fastapi.testclient import TestClient

from backend import app, gmail, local_ai
from backend.evaluate_commitments import evaluate


def model(body, mid, status, due="", key="clinic AB-204"):
    return dict(title="Attend appointment", category="visit", priority="normal",
                status=status, due_date=due, evidence=body, source_ids=[mid], event_key=key)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app, "DB_PATH", tmp_path / "test.sqlite")
    return TestClient(app.app)


def test_review_history_and_replay(client, monkeypatch):
    events = []
    monkeypatch.setattr(local_ai, "_chat", lambda payload: {
        "message": {"content": json.dumps({"events": events})}})
    monkeypatch.setattr(gmail, "get_message", lambda mid: dict(
        id=mid, thread_id="thread", has_text=True, subject="Visit",
        reference_date="2027-03-01", body=events[0]["evidence"] + " Private tail."))

    def scan(mid, status, body, due=""):
        events[:] = [model(body, mid, status, due)]
        return client.post("/api/ai/gmail", json={"message_ids": [mid]}).json()

    draft = scan("a", "upcoming", "Visit on March 10", "2027-03-10")["suggestions"][0]
    assert client.get("/api/tasks").json() == []
    assert client.post("/api/tasks", json=draft).status_code == 201
    url = "/api/tasks/" + draft["id"]
    move = scan("b", "upcoming", "Moved to March 17", "2027-03-17")["updates"][0]
    assert client.get("/api/tasks").json()[0]["due_date"] == "2027-03-10"
    assert client.post(url + "/approve", json=move).is_success
    assert client.post(url + "/approve", json=move).status_code == 409
    cancel = scan("c", "cancelled", "Visit cancelled")["updates"][0]
    assert client.patch(url, json={"title": "New title"}).is_success
    assert client.post(url + "/approve", json=cancel).status_code == 409
    cancel = scan("c", "cancelled", "Visit cancelled")["updates"][0]
    assert client.post(url + "/approve", json=cancel).is_success
    task, = client.get("/api/tasks").json()
    assert task["done"] and task["due_date"] == "2027-03-17"
    assert [h["action"] for h in task["history"]] == ["created", "rescheduled", "edited", "cancelled"]
    assert "Private tail" not in str(task)
    assert client.delete(url).is_success
    assert client.post("/api/tasks", json=draft).is_success


def test_scenarios_with_simulated_extraction(monkeypatch):
    def simulated(emails):
        msg, = emails
        body = msg.body
        status = ("cancelled" if "cancelled" in body else
                  "completed" if "completed" in body else "upcoming")
        due = "2027-03-17" if "moved" in body else "2027-03-10"
        event = model(body, msg.id, status, due, "XY" if "XY-555" in body else "AB")
        monkeypatch.setattr(local_ai, "_chat", lambda payload: {
            "message": {"content": json.dumps({"events": [event]})}})
        return local_ai.analyze_emails(emails)

    result = evaluate(simulated)
    assert result["passed"] == result["cases"] == 90
    assert not result["false_updates"]


def test_conflicting_or_unlinked_events(monkeypatch):
    from backend.commitments import reconcile

    msg = local_ai.EmailItem(id="a", body="Visit moved to March 17. Visit cancelled.")
    move = model("Visit moved to March 17", "a", "upcoming", "2027-03-17")
    cancel = model("Visit cancelled", "a", "cancelled")
    events = [move, cancel]
    monkeypatch.setattr(local_ai, "_chat", lambda payload: {
        "message": {"content": json.dumps({"events": events})}})
    result = reconcile(local_ai.analyze_emails([msg]), {"a": "thread"}, {})
    assert result["conflicts"] == 2 and not result["suggestions"] and not result["updates"]
    events[:] = [move, dict(move, due_date="2027-03-19")]
    assert not local_ai.analyze_emails([msg])["suggestions"]
    events[:] = [dict(move, event_key="")]
    draft, = reconcile(local_ai.analyze_emails([msg]), {"a": "thread"}, {})["suggestions"]
    assert "identity" not in draft


def test_local_dashboard_report(client, tmp_path, monkeypatch):
    monkeypatch.setattr(app, "ROOT", tmp_path)
    url = "/api/evaluation/commitments"
    assert client.get(url).json() is None
    path = tmp_path / "data" / "commitment-evaluation.json"
    path.parent.mkdir()
    path.write_text('{"results":[]}')
    assert client.get(url).status_code == 422
    case = dict(provider="Test", scenario="repeat", expected=None, predicted=[],
                passed=True, error=None, extra_tasks=0, seconds=1.2)
    path.write_text(json.dumps(dict(model="fixture", results=[case])))
    assert client.get(url).json()["results"][0]["analysis_seconds"] == []
    case.update(analysis_seconds=[0.2, 0.8])
    path.write_text(json.dumps(dict(model="fixture", results=[case])))
    assert client.get(url).json()["results"][0]["analysis_seconds"] == [0.2, 0.8]
