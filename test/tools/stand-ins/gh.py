"""A stand-in for `gh` in the tests of ci_mutants.py (dogfood-57 ruling 7).

Each call's arguments are appended as one JSON line to
STAND_IN_STATE/gh-calls.jsonl. `run list` names run 4242, `run view --log`
prints a report line, and `run view` otherwise says the run completed with
success; `run watch` returns at once. It starts no hosted run and uses no
network.
"""
import json
import os
import sys

state = os.environ["STAND_IN_STATE"]
args = sys.argv[1:]
with open(f"{state}/gh-calls.jsonl", "a") as log:
    log.write(json.dumps(args) + "\n")
if args[:2] == ["run", "list"]:
    print("4242")
elif args[:2] == ["run", "view"] and "--log" in args:
    print("mutants\tMUTANT ok   control SURVIVED")
elif args[:2] == ["run", "view"]:
    print("completed success")
sys.exit(0)
