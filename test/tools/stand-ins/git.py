"""A stand-in for `git` in the tests of ci_mutants.py (dogfood-57 ruling 7).

Each call's arguments, after any `-C <dir>`, are appended as one JSON line to
STAND_IN_STATE/git-calls.jsonl. It answers from STAND_IN_STATE/tree.json,
the files of the tree under test by path: `cat-file -t` names a tree,
`cat-file -e` and `show` find a path of that tree or fail, and the commands
that make objects print a made-up id. `fetch`, `update-index` and `push`
do nothing and succeed. It touches no repository and uses no network.
"""
import json
import os
import sys

state = os.environ["STAND_IN_STATE"]
args = sys.argv[1:]
if args[:1] == ["-C"]:
    args = args[2:]
with open(f"{state}/git-calls.jsonl", "a") as log:
    log.write(json.dumps(args) + "\n")
files = json.load(open(f"{state}/tree.json"))


def say(text):
    sys.stdout.write(text)
    sys.exit(0)


def path_of(spec):
    return spec.split(":", 1)[1]


command = args[0]
if command == "cat-file" and args[1] == "-t":
    say("tree\n")
if command == "cat-file" and args[1] == "-e":
    sys.exit(0 if path_of(args[2]) in files else 1)
if command == "show":
    path = path_of(args[1])
    if path in files:
        say(files[path])
    sys.exit(128)
if command == "hash-object":
    sys.stdin.read()
    say("b" * 40 + "\n")
if command in ("rev-parse", "commit-tree", "write-tree"):
    say("c" * 40 + "\n")
sys.exit(0)
