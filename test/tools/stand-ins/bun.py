"""A stand-in for `bun` in the tests of runner.py (dogfood-57 ruling 7).

Each call is recorded in STAND_IN_STATE/calls, with its arguments and the
bytes of each file STAND_IN_WATCH names (paths relative to the directory it
runs in) as the call finds them. It answers with the call's prepared answer
from STAND_IN_STATE/answers.json, in order: the Vitest JSON report it
writes to the path of `--outputFile.json=`, or none, then whether it kills
itself, as a crash, and its exit code. It uses no network.
"""
import json
import os
import signal
import sys

state = os.environ["STAND_IN_STATE"]
calls = f"{state}/calls"
os.makedirs(calls, exist_ok=True)
index = len(os.listdir(calls))
watched = json.loads(os.environ["STAND_IN_WATCH"])
record = {
    "args": sys.argv[1:],
    "files": {path: open(path, "rb").read().hex() for path in watched},
}
with open(f"{calls}/{index:03d}.json", "w") as written:
    json.dump(record, written)

answer = json.load(open(f"{state}/answers.json"))[index]
prefix = "--outputFile.json="
out = next(arg[len(prefix):] for arg in sys.argv if arg.startswith(prefix))
here = os.path.realpath(os.getcwd())
if answer["report"] is not None:
    results = [
        {"name": os.path.join(here, each["file"]), "assertionResults": each["cases"]}
        for each in answer["report"]
    ]
    with open(out, "w") as written:
        json.dump({"testResults": results}, written)
if answer.get("crash"):
    os.kill(os.getpid(), signal.SIGKILL)
sys.exit(answer.get("exit", 0))
