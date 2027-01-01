"""A stand-in for `tl` in the tests of evidence.py (dogfood-58 ruling 7).

Each call's arguments are appended as one JSON line to
STAND_IN_STATE/tl-calls.jsonl. STAND_IN_STATE/tl.json holds the answers by
the call's first argument (`status`, `next`, `check`, `review`, `session`):
each an object with `stdout`, `stderr` and `exit`, all optional. An answer
to `check` with a `tree` prints what `tl check waive` prints, the JSON
document of its operation, that tree and the note it was given. A command
with no answer prints nothing and exits 0. It writes no log and uses no
network.
"""
import json
import os
import sys

state = os.environ["STAND_IN_STATE"]
args = sys.argv[1:]
with open(f"{state}/tl-calls.jsonl", "a") as log:
    log.write(json.dumps(args) + "\n")
with open(f"{state}/tl.json") as file:
    answers = json.load(file)
answer = answers.get(args[0] if args else "", {})
stdout = answer.get("stdout", "")
if "tree" in answer:
    stdout = json.dumps(
        {"opId": "op-1", "tree": answer["tree"], "note": args[-1]}
    )
sys.stdout.write(stdout)
sys.stderr.write(answer.get("stderr", ""))
sys.exit(answer.get("exit", 0))
