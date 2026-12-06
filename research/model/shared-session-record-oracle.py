"""Bounded oracle for the shared-session-record design, sections 1, 3, 5.

Contents are frozensets of edit labels: agent edits 'aN' (an attempt's
work), hand edits 'hN'. The semantics never looks at the procedure's
fold: it asks, of the final worktree W against the reviewed content R,
whether every differing label is a hand edit that a logged change showed
after the review (and no agent label differs), and whether a completed
check ran on exactly W. The procedure is the design's rule: a current
tree folded from events, drift = W != current, and the accepted set
(R closed under post-review logged changes). Grammar (fixed before the
run): actions below, sequences up to MAX_LEN, every action that is
enabled in the state. Rule variants: 'set' (the accepted-set rule),
'chain' (transitions after the review must all be changes, the first
draft), 'eq' (today's equality to R). Mutants for the gate-integrity
check: 'any' (the accepted-set rule dropped), 'nodrift_any' (the drift
check dropped), 'nocheck' (the check gate dropped). A third argument
'no' removes the back-up to an unusable correct's start. Usage:
  python3 -I shared-session-record-oracle.py <max-len> <rule> [yes|no]
"""
import sys
from itertools import count

MAX_LEN = int(sys.argv[1]) if len(sys.argv) > 1 else 8
RULE = sys.argv[2] if len(sys.argv) > 2 else "set"
START_TARGET = (sys.argv[3] if len(sys.argv) > 3 else "yes") == "yes"

ACTIONS = ["probe_correct", "impl", "review_pass", "review_changes", "correct_ok",
           "correct_interrupted", "correct_ratelimited", "retry",
           "backup_review", "backup_start", "hand_edit", "hand_fix", "hand_revert",
           "rereview",
           "change", "check", "close"]


class S:
    def __init__(s):
        s.W = frozenset()          # worktree content
        s.phase = "open"           # open, await, review_open, review_pass,
                                   # interrupted, unusable, closed
        s.current = frozenset()    # procedure's current tree
        s.review_R = None          # reviewed content (reviewedTreeOf)
        s.review_seq = None        # log index of that review's launch
        s.changes = []             # (seq, from, to) logged
        s.transitions = []         # (seq, kind) current-tree moves
        s.checked = set()          # contents with a completed check
        s.correct_start = None
        s.hand = []                # unlogged hand labels stack
        s.seq = 0
        s.n = count()
        s.agent_after_review = False

    def copy(s):
        t = S.__new__(S)
        t.__dict__ = {k: (v.copy() if isinstance(v, (list, set)) else v)
                      for k, v in s.__dict__.items()}
        return t


def accepted(s):
    if s.review_R is None:
        return set()
    acc = {s.review_R}
    post = [c for c in s.changes if c[0] > s.review_seq]
    grew = True
    while grew:
        grew = False
        for _, f, t in post:
            if f in acc and t not in acc:
                acc.add(t)
                grew = True
    return acc


def rule_ok(s):
    if RULE == "eq":
        return s.current == s.review_R
    if RULE in ("any",):
        return True
    if RULE == "nodrift_any":
        return True
    if RULE == "chain":
        moves = [k for q, k in s.transitions if q > s.review_seq]
        return all(k == "change" for k in moves)
    if RULE == "nocheck":
        return s.current in accepted(s)
    return s.current in accepted(s)


def no_drift(s):
    return RULE == "nodrift_any" or s.W == s.current


def semantic_close_ok(s):
    """Every label differing from R is a hand label logged after review."""
    if s.review_R is None or s.hand:
        return False  # unlogged hand edit in W
    shown = set()
    for q, f, t in s.changes:
        if q > s.review_seq:
            shown |= (t ^ f)
    diff = s.W ^ s.review_R
    return all(l in shown for l in diff) \
        and s.W in s.checked


def step(s, a):
    s = s.copy()
    s.seq += 1
    q = s.seq

    def move(content, kind):
        s.current = content
        s.transitions.append((q, kind))

    if a == "impl" and s.phase == "open" and no_drift(s):
        s.W = s.W | {f"a{next(s.n)}"}
        move(s.W, "attempt"); s.phase = "await"
    elif a in ("review_pass", "review_changes") and s.phase in (
            "await",) and no_drift(s) and s.current in s.checked:
        s.review_R, s.review_seq = s.current, q
        s.phase = "review_pass" if a == "review_pass" else "review_open"
    elif a.startswith("correct") and s.phase == "review_open" \
            and no_drift(s) and rule_ok(s):
        s.correct_start = s.current
        s.W = s.W | {f"a{next(s.n)}"}
        if a == "correct_ok":
            move(s.W, "attempt"); s.phase = "await"
        elif a == "correct_interrupted":
            s.phase = "interrupted"
        else:
            s.phase = "unusable"
    elif a == "retry" and s.phase == "interrupted":
        s.W = s.correct_start; s.hand = []
        move(s.W, "restore"); s.phase = "review_open"
    elif a == "backup_review" and s.review_R is not None and (
            s.phase == "unusable" or (s.phase in (
                "await", "review_open", "review_pass") and no_drift(s))):
        s.W = s.review_R; s.hand = []
        move(s.W, "restore"); s.phase = "review_open"
    elif a == "backup_start" and START_TARGET and s.phase == "unusable":
        # back-up to the step before the unusable correct restores the
        # correct's start tree (design section 5)
        s.W = s.correct_start; s.hand = []
        move(s.W, "restore"); s.phase = "review_open"
    elif a == "rereview" and s.phase == "review_open" and no_drift(s) \
            and rule_ok(s) and s.current in s.checked:
        # re-review after an overrule, on an accepted tree
        s.review_R, s.review_seq = s.current, q
    elif a == "hand_edit" and s.phase in ("open", "await", "review_open",
                                          "review_pass") and len(s.hand) < 2:
        h = f"h{next(s.n)}"; s.W = s.W | {h}; s.hand.append(h)
    elif a == "hand_fix" and s.phase in ("open", "await", "review_open",
                                         "review_pass") and len(s.hand) < 2:
        agent = sorted(l for l in s.W if l.startswith("a"))
        if not agent:
            return None
        h = f"h{next(s.n)}"; s.W = (s.W - {agent[-1]}) | {h}
        s.hand.append(h)
    elif a == "hand_revert" and s.hand and s.hand[-1] in s.W:
        h = s.hand.pop(); s.W = s.W - {h}
    elif a == "change" and s.phase in ("open", "await", "review_open",
                                       "review_pass") and s.W != s.current:
        s.changes.append((q, s.current, s.W)); s.hand = []
        move(s.W, "change")
    elif a == "check" and s.phase not in ("interrupted", "unusable",
                                          "closed", "open") and no_drift(s):
        s.checked.add(s.current)
    elif a == "probe_correct" and s.phase == "review_open" and no_drift(s):
        sem = s.review_R is not None and not s.hand and all(
            l in {x for c in s.changes
                                        if c[0] > s.review_seq
                                        for x in c[1] ^ c[2]}
            for l in s.W ^ s.review_R)
        return ("close", rule_ok(s), sem, s)
    elif a == "close" and s.phase in ("review_pass", "review_open"):
        gate = s.current in s.checked if RULE != "nocheck" else True
        proc = no_drift(s) and rule_ok(s) and gate
        # close after changes-requested needs all findings overruled; the
        # oracle treats review_open closes as overruled ones.
        return ("close", proc, semantic_close_ok(s), s)
    else:
        return None
    return ("ok", s)


def explore():
    stats = {"closes": 0, "unsound": [], "incomplete": []}
    frontier = [(S(), [])]
    for _ in range(MAX_LEN):
        nxt = []
        for s, path in frontier:
            for a in ACTIONS:
                r = step(s, a)
                if r is None:
                    continue
                if r[0] == "close":
                    stats["closes"] += 1 if a == "close" else 0
                    _, proc, sem, _ = r
                    if proc and not sem:
                        stats["unsound"].append(path + [a])
                    if sem and not proc:
                        stats["incomplete"].append(path + [a])
                else:
                    nxt.append((r[1], path + [a]))
        frontier = nxt
    return stats


st = explore()
print(f"rule={RULE} len<={MAX_LEN} start_target={START_TARGET} "
      f"closes={st['closes']} unsound={len(st['unsound'])} "
      f"incomplete={len(st['incomplete'])}")
for kind in ("unsound", "incomplete"):
    for p in sorted(st[kind], key=len)[:3]:
        print(f"  {kind}: {' '.join(p)}")
