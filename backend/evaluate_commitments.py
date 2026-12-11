"""Paired fictional Gmail scans. No Gmail access or task database required."""
import argparse
from collections import Counter
import json
from pathlib import Path
import time

from .commitments import reconcile
from .local_ai import EmailItem, LocalAIUnavailable, MODEL, analyze_emails


def scenarios():
    for provider in ("North Clinic", "Acorn Dental", "Harbor Travel", "Lake Lab",
                     "Hill Tutors", "River Vet", "Oak Garage", "West Studio",
                     "Park Tours", "Blue Spa", "Central Fitness", "Sunrise School",
                     "East Repairs", "Forest Guides", "Pine Health"):
        ref = f"{provider} booking AB-204"
        original = f"{ref} is scheduled for March 10, 2027."
        for kind, followup, expected in [
            ("reschedule", f"{ref} moved to March 17, 2027.", "rescheduled"),
            ("cancel", f"{ref} has been cancelled.", "cancelled"),
            ("complete", f"You have completed your visit for {ref}.", "completed"),
            ("repeat", original, None),
            ("other_thread", f"{ref} has been cancelled.", None),
            ("different_booking", f"{provider} booking XY-555 has been cancelled.", None),
        ]:
            yield provider, kind, original, followup, expected


def scan(analyze, body, mid, thread, saved):
    email = EmailItem(id=mid, subject="Booking", body=body, sent_date="2027-03-01")
    return reconcile(analyze([email]), {mid: thread}, saved)


def evaluate(analyze=analyze_emails):
    rows = []
    for provider, kind, original, followup, expected in scenarios():
        start = time.perf_counter()
        row = dict(provider=provider, scenario=kind, expected=expected, passed=False,
                   error=None, predicted=[], extra_tasks=0)
        row["analysis_seconds"] = []

        def timed(emails):
            before = time.perf_counter()
            result = analyze(emails)
            row["analysis_seconds"].append(round(time.perf_counter() - before, 3))
            return result

        try:
            first = scan(timed, original, "first", "t", {})
            drafts = first["suggestions"]
            if len(drafts) != 1 or not drafts[0].get("identity") or drafts[0]["due_date"] != "2027-03-10":
                row["error"] = "initial task, date or identity missing/incorrect"
            else:
                task = dict(drafts[0], revision=1, done=False)
                second = scan(timed, followup, "second", "u" if kind == "other_thread" else "t",
                              {task["identity"]: task})
                actions = [u["action"] for u in second["updates"]]
                row.update(predicted=actions, extra_tasks=second["task_count"])
                if second["conflicts"]:
                    row["detail"] = "Conflicting events"
                elif second["discarded_unsupported"]:
                    row["detail"] = "Unsupported evidence"
                elif actions == ["rescheduled"] and expected == "rescheduled":
                    actual = second["updates"][0]["due_date"]
                    if actual != "2027-03-17":
                        row["detail"] = f"Expected March 17, 2027, got {actual}"
                row["passed"] = (
                    actions == ([expected] if expected else [])
                    and not second["task_count"] and not second["conflicts"]
                    and not second["discarded_unsupported"]
                    and (expected != "rescheduled" or second["updates"][0]["due_date"] == "2027-03-17")
                )
        except (LocalAIUnavailable, ValueError) as exc:
            row["error"] = type(exc).__name__
        row["seconds"] = round(time.perf_counter() - start, 3)
        rows.append(row)
    return dict(cases=len(rows), passed=sum(r["passed"] for r in rows),
                errors=sum(bool(r["error"]) for r in rows),
                false_updates=sum(bool(r["predicted"]) and not r["expected"] for r in rows),
                extra_tasks=sum(r["extra_tasks"] for r in rows),
                failures_by_scenario=dict(Counter(r["scenario"] for r in rows if not r["passed"])),
                results=rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path, default=Path("data/commitment-evaluation.json"))
    args = parser.parse_args()
    report = dict(evaluate(), model=MODEL)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print({k: v for k, v in report.items() if k != "results"})
    if report["errors"]:
        raise SystemExit(1)
