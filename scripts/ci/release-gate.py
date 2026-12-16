#!/usr/bin/env python3
"""Fail closed unless the latest attempt of every required job succeeded."""
import json
import sys

REQUIRED = {"web", *(f"e2e-{i}" for i in range(1, 9))}

def state(jobs):
    latest = {}
    for job in jobs:
        name = job.get("name")
        if name in REQUIRED and job["id"] > latest.get(name, {}).get("id", -1):
            latest[name] = job
    failures = [
        f"{name}:{job.get('conclusion') or 'unknown'}"
        for name, job in sorted(latest.items())
        if job.get("status") == "completed" and job.get("conclusion") != "success"
    ]
    if failures:
        return ", ".join(failures)
    if set(latest) != REQUIRED or any(
        job.get("status") != "completed" for job in latest.values()
    ):
        return "pending"
    return "success"

if __name__ == "__main__":
    print(state(json.load(sys.stdin)["jobs"]))
