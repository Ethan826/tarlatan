"""Bounded oracle for the client-selection design's next-review rule and
close gate (docs/plans/2026-12-06-client-selection-design.md).

Grammar (fixed before the first run): a session line is a sequence of
steps drawn from
  Review(client in {codex, claude}, scope in {whole, since}, outcome in
         {clean, changes1, changes2, unusable})
  Overrule(k)  -- overrule the k-th still-open finding of the last review
  Correct      -- a correction (changes the tree)
starting after implement, of length <= MAX_LEN, kept only when every step
is allowed by the command rules as the design states them. Policies: the
default (first codex, between claude since, gate codex), the plain map
for each client (all X, whole), and every policy over
{codex, claude}^3 x {whole, since}.

The semantics are evaluated directly, without the procedure's logic:
  closable_sem: the last usable review passes, and some passing review
  by the gate client of the whole tree happened since the last Correct.
"""
import itertools

CLIENTS = ("codex", "claude")
SCOPES = ("whole", "since")
OUTCOMES = ("clean", "changes1", "changes2", "unusable")
MAX_LEN = 6


def policies():
    yield ("default", dict(first="codex", between="claude", gate="codex",
                           scope="since"))
    for c in CLIENTS:
        yield ("plain-" + c, dict(first=c, between=c, gate=c, scope="whole"))
    for f, b, g in itertools.product(CLIENTS, repeat=3):
        for s in SCOPES:
            yield (f"{f}/{b}/{g}/{s}", dict(first=f, between=b, gate=g,
                                            scope=s))


class State:
    """What the procedure may read: the line's reviews and corrections."""

    def __init__(self):
        self.steps = []

    def usable_reviews(self):
        return [s for s in self.steps
                if s[0] == "review" and s[3] != "unusable"]

    def last(self):
        u = self.usable_reviews()
        return u[-1] if u else None

    def open_findings(self, review):
        if review[3] == "unusable":
            return 0
        n = {"clean": 0, "changes1": 1, "changes2": 2}[review[3]]
        return n - review[4]["overruled"]

    def passes(self, review):
        return review[3] != "unusable" and self.open_findings(review) == 0

    def last_step_kind(self):
        return self.steps[-1][0] if self.steps else "implement"

    def corrected_since(self, review):
        i = next(j for j, s in enumerate(self.steps) if s is review)
        return any(s[0] == "correct" for s in self.steps[i + 1:])


# ---- the procedure, as the design states it -------------------------------

def is_gate(policy, review):
    return review[1] == policy["gate"] and review[2] == "whole"


def gate_passed(policy, st):
    """Revision 2 (after run 1): a passing gate review among the usable
    reviews since the last correction, not only the last review."""
    for s in reversed(st.steps):
        if s[0] == "correct":
            return False
        if s[0] == "review" and is_gate(policy, s) and st.passes(s):
            return True
    return False


def next_review(policy, st):
    last = st.last()
    if last is None:
        return ("review", policy["first"], "whole")
    if st.passes(last):
        if gate_passed(policy, st):
            return ("none",)
        return ("review", policy["gate"], "whole")
    return ("review", policy["between"], policy["scope"])


def reviewable_today(st):
    """Today's rules: after a usable implement/correct awaiting review, or
    re-review after a review that asked for changes with >=1 overruled."""
    kind = st.last_step_kind()
    last_any = st.steps[-1] if st.steps else None
    # awaiting review: last step is implement or correct (attempts are
    # usable by construction here), or an unusable review after one.
    trailing = [s for s in st.steps]
    while trailing and trailing[-1][0] == "review" and trailing[-1][3] == "unusable":
        trailing.pop()
    if not trailing or trailing[-1][0] == "correct":
        return True
    last = st.last()
    if last is None:
        return True
    asked = last[3] in ("changes1", "changes2")
    if asked and last[4]["overruled"] >= 1 and not st.corrected_since(last):
        return True
    return False


def review_allowed(policy, st, scope):
    if scope == "since" and st.last() is None:
        return False  # design gap D1: no reviewed tree to diff against
    if reviewable_today(st):
        return True
    nr = next_review(policy, st)
    last = st.last()
    return (nr[0] == "review" and last is not None and st.passes(last)
            and not st.corrected_since(last))


def correct_allowed(st):
    last = st.last()
    if last is None or st.corrected_since(last):
        return False
    trailing = st.steps[-1]
    return trailing is last and st.open_findings(last) > 0


def close_proc(policy, st):
    last = st.last()
    if last is None or st.corrected_since(last):
        return False
    if st.steps[-1] is not last:  # an unusable review after it
        return False
    return st.passes(last) and gate_passed(policy, st)


# ---- the semantics, evaluated directly ------------------------------------

def close_sem(policy, st):
    last = st.last()
    if last is None or st.corrected_since(last) or st.steps[-1] is not last:
        return False
    if not st.passes(last):
        return False
    since = 0
    for i, s in enumerate(st.steps):
        if s[0] == "correct":
            since = i + 1
    window = st.steps[since:]
    return any(s[0] == "review" and s[1] == policy["gate"]
               and s[2] == "whole" and st.passes(s) for s in window)


def scheduled(policy, st):
    """Every review on the line is the one next_review scheduled."""
    prefix = State()
    for step in st.steps:
        if step[0] == "review":
            nr = next_review(policy, prefix)
            if nr[0] != "review" or (step[1], step[2]) != nr[1:]:
                return False
        prefix.steps.append(step)
    return True


# ---- enumeration -----------------------------------------------------------

def moves(policy, st):
    for c, sc, o in itertools.product(CLIENTS, SCOPES, OUTCOMES):
        if review_allowed(policy, st, sc):
            yield ("review", c, sc, o, {"overruled": 0})
    last = st.last()
    if (last is not None and st.steps and st.steps[-1] is last
            and st.open_findings(last) > 0):
        yield ("overrule",)
    if correct_allowed(st):
        yield ("correct",)


def apply(st, mv):
    new = State()
    new.steps = [tuple(s[:4]) + ({"overruled": s[4]["overruled"]},)
                 if s[0] == "review" else s for s in st.steps]
    if mv[0] == "overrule":
        new.last()[4]["overruled"] += 1
    else:
        new.steps.append(mv if mv[0] != "review"
                         else mv[:4] + ({"overruled": 0},))
    return new


def walk(policy, st, depth, out):
    out.append(st)
    if depth == MAX_LEN:
        return
    for mv in moves(policy, st):
        walk(policy, apply(st, mv), depth + 1, out)


def main():
    totals = dict(states=0, unsound=0, incomplete=0, stuck=0,
                  plain_mismatch=0)
    examples = {}
    for name, pol in policies():
        states = []
        walk(pol, State(), 0, states)
        for st in states:
            totals["states"] += 1
            p, s = close_proc(pol, st), close_sem(pol, st)
            if p and not s:
                totals["unsound"] += 1
                examples.setdefault("unsound", (name, st.steps))
            if s and not p:
                totals["incomplete"] += 1
                examples.setdefault("incomplete", (name, st.steps))
            can_review = any(review_allowed(pol, st, sc) for sc in SCOPES)
            if not p and not can_review and not correct_allowed(st) and \
                    not any(m[0] == "overrule" for m in moves(pol, st)):
                totals["stuck"] += 1
                examples.setdefault("stuck", (name, st.steps))
            follows = scheduled(pol, st)
            if follows and name == "default":
                for r in st.usable_reviews():
                    if (r[1], r[2]) in (("claude", "whole"),
                                        ("codex", "since")):
                        totals["default_shape"] = totals.get(
                            "default_shape", 0) + 1
            if name.startswith("plain-") and follows:
                last = st.last()
                today = (last is not None and st.passes(last)
                         and not st.corrected_since(last)
                         and st.steps[-1] is last)
                nr = next_review(pol, st)
                if today != p or (nr[0] == "review" and nr[2] != "whole"):
                    totals["plain_mismatch"] += 1
                    examples.setdefault("plain", (name, st.steps))
    print(totals)
    for k, v in examples.items():
        print(k, v)
    # P4: following the default schedule with passing reviewers closes
    pol = dict(first="codex", between="claude", gate="codex", scope="since")
    st = State()
    st = apply(st, ("review", "codex", "whole", "changes1",
                    {"overruled": 0}))
    st = apply(st, ("correct",))
    n = 0
    while not close_proc(pol, st):
        nr = next_review(pol, st)
        assert nr[0] == "review" and review_allowed(pol, st, nr[2]), nr
        st = apply(st, ("review", nr[1], nr[2], "clean", {"overruled": 0}))
        n += 1
    print("default schedule, passing reviewers after one correction:",
          n, "reviews", [s[1:3] for s in st.steps if s[0] == "review"])


if __name__ == "__main__":
    main()
