"""Local, review-only reconciliation of model events with approved tasks."""
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json


def setup(db):
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("""CREATE TABLE IF NOT EXISTS commitments (
        task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
        identity TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
        history TEXT NOT NULL DEFAULT '[]')""")


def record(db, task_id, action, excerpt=""):
    row = db.execute("""SELECT history,due_date FROM commitments
                       JOIN tasks ON tasks.id=task_id WHERE task_id=?""", (task_id,)).fetchone()
    if row:
        history = json.loads(row["history"])
        history.append(dict(action=action, due_date=row["due_date"], excerpt=excerpt,
                            at=datetime.now(timezone.utc).isoformat()))
        db.execute("UPDATE commitments SET history=?,revision=revision+1 WHERE task_id=?",
                   (json.dumps(history), task_id))


def reconcile(result, threads, saved):
    """Require one thread and a stable model key. Never match on title alone."""
    candidates = result["suggestions"] + result.get("closures", [])
    for item in candidates:
        scopes = {threads.get(i) for i in item["source_ids"]}
        key = item.pop("event_key", "")
        if key and len(scopes) == 1 and all(scopes):
            item["identity"] = hashlib.sha256(json.dumps([scopes.pop(), key]).encode()).hexdigest()
    counts = Counter(c.get("identity") for c in candidates)
    updates, drafts = [], []
    conflicts = 0
    for item in candidates:
        identity = item.get("identity")
        terminal = item["status"] in ("completed", "cancelled")
        if identity and counts[identity] > 1:
            conflicts += 1
            continue
        old = saved.get(identity)
        if not old:
            if not terminal:
                drafts.append(item)
            continue
        if old["done"]:
            continue
        if not terminal and (item["status"] == "uncertain" or not item["due_date"]
                             or item["due_date"] == old["due_date"]):
            continue
        updates.append(dict(task_id=old["id"], title=old["title"], revision=old["revision"],
                            previous=old["due_date"], identity=identity,
                            action=item["status"] if terminal else "rescheduled",
                            due_date=None if terminal else item["due_date"],
                            excerpt=item["source_excerpt"]))
    return {**result, "suggestions": drafts, "task_count": len(drafts),
            "updates": updates, "conflicts": conflicts}
