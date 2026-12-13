"""Independent check of timestamp findings, with Python's CSV reader and datetime."""
from collections import defaultdict
import csv
from datetime import datetime
import json
from pathlib import Path
from statistics import median
import sys

folder = Path(sys.argv[1]) / "data/realKnownCause"
results = json.loads(Path(__file__).with_name("results.json").read_text())
for expected in results:
    path = folder / (expected["name"] + ".csv")
    with path.open(encoding="utf8", newline="") as f:
        entries = [(datetime.fromisoformat(r["timestamp"]), float(r["value"]))
                   for r in csv.DictReader(f)]
    groups = defaultdict(list)
    for timestamp, value in entries:
        groups[timestamp].append(value)
    deltas = [(b[0] - a[0]).total_seconds() for a, b in zip(entries, entries[1:])]
    typical = median(d for d in deltas if d > 0)
    actual = dict(name=path.stem, rows=len(entries), stepMs=typical * 1000,
                  repeats=sum(len(v) > 1 for v in groups.values()),
                  discarded=len(entries) - len(groups),
                  different=sum(x != v[-1] for v in groups.values() for x in v),
                  rewinds=sum(d < 0 for d in deltas),
                  gaps=sum(d > 1.5 * typical for d in deltas))
    if actual != expected:
        raise AssertionError((actual, expected))
print("Verified", len(results), "files and", sum(x["rows"] for x in results), "rows")
