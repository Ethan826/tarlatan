"""Bounded oracle for the shared-session-record design, sections 1, 3, 5.

Version 2 (2026-12-05, after the design's approval; open items C6 and
C9). Version 1's results are in the design's "Oracle" section.

Contents are frozensets of edit labels: agent edits 'aN', hand edits
'hN'. The session line is a list of nodes (implementation, correction,
review), and R is the start tree of the last review on the line, as
`reviewedTreeOf` reads it. Back-up targets are the open and every usable
node on the line, as `backUpTargets` lists them.

Semantics, never using the procedure's fold or rules: a close or a
correct is valid when no unlogged hand edit is in the worktree, every
label in W xor R was shown by a change logged after R's review, and
(close only) a completed check ran on exactly W. P6: a back-up after an
unusable correction keeps every label added by a change logged since
the last restore and after R's review.

Procedure: the design's current tree, drift (W != current), the
accepted set (R closed under post-review changes) and the check gate.

Grammar, fixed before the run: the actions listed in ACTIONS, with
`backup:<i>` for each back-up target; every sequence of enabled actions
up to the length bound; at most two unlogged hand edits at once.

Usage: python3 -I shared-session-record-oracle.py <max-len> <rule> [yes|no]
Rules: set (the design), eq (equality to R, today's), chain (every
current-tree move after R's review is a change, the first draft); the
mutants any (no tree rule), nodrift_any (no drift check), nocheck (no
check gate); await_set and await_any let `correct` run from a
usable implementation or correction awaiting review (P5's mutants: the
state rule dropped, with and without the tree rule). P5 is judged at
every correct: never on a tree a usable correct made with no review
since. The third argument 'no' makes the back-up to the step
before an unusable correction restore that step's tree, not the
correction's start (C9's mutant).
"""
import sys

MAX_LEN = int(sys.argv[1]) if len(sys.argv) > 1 else 7
RULE = sys.argv[2] if len(sys.argv) > 2 else "set"
START_TARGET = (sys.argv[3] if len(sys.argv) > 3 else "yes") == "yes"

ACTIONS = ["impl", "review_pass", "review_changes", "rereview",
           "correct_ok", "correct_interrupted", "correct_ratelimited",
           "retry", "hand_edit", "hand_fix", "hand_revert", "change",
           "check", "close", "probe_correct"]
EDITABLE = ("open", "await", "review_open", "review_pass")


class S:
    def __init__(s):
        s.W = frozenset()
        s.current = frozenset()
        s.phase = "open"
        s.line = []          # dicts: kind, start, end, seq, outcome
        s.changes = []       # (seq, from, to)
        s.moves = []         # (seq, kind) current-tree moves
        s.checked = frozenset()
        s.hand = ()          # unlogged: (label, removed agent label|None)
        s.correct_start = None
        s.last_restore = 0
        s.prov = "open"           # what made the current tree current
        s.prov_reviewed = False   # a review since that event
        s.seq = 0
        s.n = 0

    def copy(s):
        t = S.__new__(S)
        t.__dict__ = dict(s.__dict__)
        t.line = [dict(x) for x in s.line]
        t.changes = list(s.changes)
        t.moves = list(s.moves)
        return t

    def fresh(s, p):
        s.n += 1
        return f"{p}{s.n}"


def last_review(s):
    for node in reversed(s.line):
        if node["kind"] == "review":
            return node
    return None


def post_review_changes(s):
    r = last_review(s)
    return [] if r is None else [c for c in s.changes if c[0] > r["seq"]]


def accepted(s):
    r = last_review(s)
    if r is None:
        return set()
    acc = {r["start"]}
    grew = True
    while grew:
        grew = False
        for _, f, t in post_review_changes(s):
            if f in acc and t not in acc:
                acc.add(t)
                grew = True
    return acc


def rule_ok(s):
    r = last_review(s)
    if r is None:
        return False
    if RULE in ("any", "await_any"):
        return True
    if RULE == "eq":
        return s.current == r["start"]
    if RULE == "chain":
        return all(k == "change" for q, k in s.moves if q > r["seq"])
    return s.current in accepted(s)  # set, await_set, mutants


def no_drift(s):
    return RULE == "nodrift_any" or s.W == s.current


def gate(s):
    return RULE == "nocheck" or s.current in s.checked


def semantic_ok(s, need_check):
    r = last_review(s)
    if r is None or s.hand:
        return False
    shown = {x for _, f, t in post_review_changes(s) for x in f ^ t}
    ok = all(x in shown for x in s.W ^ r["start"])
    return ok and (not need_check or s.W in s.checked)


def targets(s):
    """(index, tree) of each back-up target; index -1 is the open."""
    out = [(-1, frozenset())]
    for i, node in enumerate(s.line):
        if node["kind"] == "review":
            out.append((i, node["start"]))
        elif node["outcome"] == "usable":
            out.append((i, node["end"]))
    return out


def made(s, kind):
    s.prov, s.prov_reviewed = kind, False


def restore(s, tree, q):
    made(s, "restore")
    s.W = tree
    s.hand = ()
    s.current = tree
    s.moves.append((q, "restore"))
    s.last_restore = q


def back_up(s, i, q):
    unusable = s.phase == "unusable"
    if not unusable and not no_drift(s):
        return None
    s = s.copy()
    tree = dict(targets(s))[i]
    if unusable and START_TARGET and i == len(s.line) - 2:
        tree = s.correct_start  # the step before the unusable correction
    p6 = None
    if unusable:
        added = set()
        r = last_review(s)
        for c in s.changes:
            if r and c[0] > r["seq"] and c[0] > s.last_restore:
                added |= c[2] - c[1]
        p6 = i == len(s.line) - 2 and not added <= tree
    s.line = s.line[:i + 1]
    restore(s, tree, q)
    if i == -1:
        s.phase = "open"
    else:
        node = s.line[i]
        s.phase = ("await" if node["kind"] != "review" else
                   "review_pass" if node["outcome"] == "pass" else
                   "review_open")
    return ("ok", s, p6)


def step(s, a):
    q = s.seq + 1
    if a.startswith("backup:"):
        if s.phase not in EDITABLE + ("unusable",):
            return None
        i = int(a.split(":")[1])
        if i not in dict(targets(s)):
            return None
        r = back_up(s, i, q)
        if r is not None:
            r[1].seq = q
        return r
    s = s.copy()
    s.seq = q
    if a == "impl" and s.phase == "open" and no_drift(s):
        end = s.W | {s.fresh("a")}
        s.line.append(dict(kind="impl", start=s.W, end=end, seq=q,
                           outcome="usable"))
        s.W = s.current = end
        s.moves.append((q, "attempt"))
        made(s, "impl")
        s.phase = "await"
    elif a in ("review_pass", "review_changes") and s.phase == "await" \
            and no_drift(s) and gate(s):
        s.line.append(dict(kind="review", start=s.current, end=None,
                           seq=q, outcome=a[7:]))
        s.prov_reviewed = True
        s.phase = "review_pass" if a == "review_pass" else "review_open"
    elif a == "rereview" and s.phase == "review_open" and no_drift(s) \
            and rule_ok(s) and gate(s):
        s.line.append(dict(kind="review", start=s.current, end=None,
                           seq=q, outcome="changes"))
        s.prov_reviewed = True
    elif a == "probe_correct" and s.phase == "review_open" and no_drift(s):
        return ("judge", rule_ok(s), semantic_ok(s, False), s)
    elif a.startswith("correct") and (
            s.phase == "review_open" or (
                RULE.startswith("await_") and s.phase == "await")) \
            and no_drift(s) and rule_ok(s):
        if s.prov == "correct" and not s.prov_reviewed:
            s.p5 = True  # P5: a correct on a correct's unreviewed tree
        s.correct_start = s.current
        end = s.W | {s.fresh("a")}
        s.W = end
        if a == "correct_ok":
            s.line.append(dict(kind="correct", start=s.correct_start,
                               end=end, seq=q, outcome="usable"))
            s.current = end
            s.moves.append((q, "attempt"))
            made(s, "correct")
            s.phase = "await"
        elif a == "correct_interrupted":
            s.phase = "interrupted"
        else:
            s.line.append(dict(kind="correct", start=s.correct_start,
                               end=end, seq=q, outcome="unusable"))
            s.phase = "unusable"
    elif a == "retry" and s.phase == "interrupted":
        restore(s, s.correct_start, q)
        s.phase = "review_open"
    elif a == "hand_edit" and s.phase in EDITABLE and len(s.hand) < 2:
        h = s.fresh("h")
        s.W = s.W | {h}
        s.hand = s.hand + ((h, None),)
    elif a == "hand_fix" and s.phase in EDITABLE and len(s.hand) < 2:
        agent = sorted(x for x in s.W if x.startswith("a"))
        if not agent:
            return None
        h = s.fresh("h")
        s.W = (s.W - {agent[-1]}) | {h}
        s.hand = s.hand + ((h, agent[-1]),)
    elif a == "hand_revert" and s.hand:
        h, removed = s.hand[-1]
        s.W = s.W - {h} | ({removed} if removed else set())
        s.hand = s.hand[:-1]
    elif a == "change" and s.phase in EDITABLE and s.W != s.current:
        s.changes.append((q, s.current, s.W))
        made(s, "change")
        s.current = s.W
        s.hand = ()
        s.moves.append((q, "change"))
    elif a == "check" and s.phase in EDITABLE[1:] and no_drift(s):
        s.checked = s.checked | {s.current}
    elif a == "close" and s.phase in ("review_pass", "review_open"):
        proc = no_drift(s) and rule_ok(s) and gate(s)
        return ("judge", proc, semantic_ok(s, True), s)
    else:
        return None
    return ("ok", s, None)


def explore():
    st = {"judged": 0, "unsound": [], "incomplete": [], "p6": [], "p5": []}
    frontier = [(S(), [])]
    for _ in range(MAX_LEN):
        nxt = []
        for s, path in frontier:
            acts = ACTIONS + [f"backup:{i}" for i, _ in targets(s)]
            for a in acts:
                r = step(s, a)
                if r is None:
                    continue
                if r[0] == "judge":
                    st["judged"] += 1
                    if r[1] and not r[2]:
                        st["unsound"].append(path + [a])
                    if r[2] and not r[1]:
                        st["incomplete"].append(path + [a])
                    continue
                if r[2]:
                    st["p6"].append(path + [a])
                if getattr(r[1], "p5", False) and not getattr(s, "p5", False):
                    st["p5"].append(path + [a])
                nxt.append((r[1], path + [a]))
        frontier = nxt
    return st


st = explore()
print(f"rule={RULE} len<={MAX_LEN} start_target={START_TARGET} "
      f"judged={st['judged']} unsound={len(st['unsound'])} "
      f"incomplete={len(st['incomplete'])} p6={len(st['p6'])} "
      f"p5={len(st['p5'])}")
for kind in ("unsound", "incomplete", "p6", "p5"):
    for p in sorted(st[kind], key=len)[:3]:
        print(f"  {kind}: {' '.join(p)}")
