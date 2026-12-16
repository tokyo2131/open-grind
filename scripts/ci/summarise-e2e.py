#!/usr/bin/env python3
"""Summarise Playwright's JSON report without exposing session data."""
import json
import os
from pathlib import Path
import sys

def walk(suite):
    for spec in suite.get("specs", []):
        for test in spec.get("tests", []):
            yield spec, test
    for child in suite.get("suites", []):
        yield from walk(child)

def clean(value):
    return str(value).replace("\n", " ").replace("|", "\\|").replace("<", "&lt;").replace(">", "&gt;")[:250]

def main():
    path = Path(sys.argv[1])
    lines = ["## Browser regression results", ""]
    if not path.is_file():
        lines.append("No report produced. Inspect setup, cancellation or runner timeout.")
        result = 1
    else:
        data = json.loads(path.read_text())
        stats = data["stats"]
        lines.append(" | ".join(f"{k}: {stats.get(k, 0)}" for k in ("expected", "unexpected", "flaky", "skipped")))
        lines += ["", "| Spec | Test | Outcome |", "|---|---|---|"]
        for suite in data.get("suites", []):
            for spec, test in walk(suite):
                if test.get("status") in {"unexpected", "flaky"}:
                    lines.append(f"| {clean(spec.get('file'))}:{spec.get('line', '')} | {clean(spec.get('title'))} | {clean(test['status'])} |")
        result = int(bool(stats.get("unexpected") or data.get("errors")))
    text = "\n".join(lines) + "\n"
    print(text)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            out.write(text)
    return result

if __name__ == "__main__":
    sys.exit(main())
