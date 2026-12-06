"""Tree-aware oracle for docs/plans/2026-12-06-client-selection-design.md,
written by the design's independent adversarial reviewer (2026-12-06) and
revised by the coordinator for the review's findings F3 and F4.
Usage: python3 -I client-selection-tree-oracle.py MAX_LEN preE|postE
       reviewed|accepted|current   (how the gate-owed review checks its tree;
       the design chose current).
Variant: trees, tl change, code's correct rule, pre-E / post-E snapshot rules.
Steps: ("review", client, scope, outcome, {"overruled":n, "tree":t})
       ("correct", tree) ; ("change", from, to)
Semantics by trees: close ok iff closing tree reachable from some passing
gate review's tree by logged changes only (and last passes)."""
import itertools, sys
CLIENTS=("codex","claude"); SCOPES=("whole","since")
OUTCOMES=("clean","changes0","changes1","unusable")  # changes0: asked
# for changes with no recorded findings; never passes (awaitsClose).
MAX_LEN=int(sys.argv[1]) if len(sys.argv)>1 else 6
POST_E = len(sys.argv)>2 and sys.argv[2]=="postE"
GATE_SNAPSHOT = sys.argv[3] if len(sys.argv)>3 else "reviewed"  # or "current"

class S:
    def __init__(s): s.steps=[]; s.tree=0; s.next=1
    def clone(s):
        n=S(); n.tree=s.tree; n.next=s.next
        n.steps=[(x[:4]+(dict(x[4]),)) if x[0]=="review" else x for x in s.steps]
        return n
    def usable(s): return [x for x in s.steps if x[0]=="review" and x[3]!="unusable"]
    def last(s):
        u=s.usable(); return u[-1] if u else None
    def openf(s,r): return {"clean":0,"changes1":1}[r[3]]-r[4]["ov"]
    def passes(s,r):
        return r[3] not in ("unusable","changes0") and s.openf(r)==0
    def idx(s,r): return next(i for i,x in enumerate(s.steps) if x is r)
    def corrected_since(s,r): return any(x[0]=="correct" for x in s.steps[s.idx(r)+1:])
    def reviewed_tree(s):
        l=s.last(); return l[4]["tree"] if l else None
    def accepted(s):
        l=s.last()
        if l is None: return set()
        acc={l[4]["tree"]}
        for x in s.steps[s.idx(l)+1:]:
            if x[0]=="change" and x[1] in acc: acc.add(x[2])
        return acc
    def trailing(s): return s.steps[-1] if s.steps else ("implement",)

def is_gate(p,r): return r[1]==p["gate"] and r[2]=="whole"
def gate_passed(p,st):
    for x in reversed(st.steps):
        if x[0]=="correct": return False
        if x[0]=="review" and is_gate(p,x) and st.passes(x): return True
    return False
def next_review(p,st):
    l=st.last()
    if l is None: return ("review",p["first"],"whole")
    if st.corrected_since(l): return ("review",p["between"],p["scope"])
    if st.passes(l):
        return ("none",) if gate_passed(p,st) else ("review",p["gate"],"whole")
    return ("review",p["between"],p["scope"])

def tree_ok_close(st):
    return st.tree in st.accepted() if POST_E else st.tree==st.reviewed_tree()

def state(st):
    """the code's state: last attempt (ignoring changes, which are not attempts)."""
    att=[x for x in st.steps if x[0]!="change"]
    return att[-1] if att else ("implement",)

def review_allowed(p,st,scope):
    if scope=="since" and st.last() is None: return False
    a=state(st)
    if a[0]=="review" and a[3]=="unusable": return False  # needs back-up
    if a[0] in ("implement","correct"): return True       # snapshotPasses+no drift
    # a is a usable review
    l=a
    rereview = l[3]=="changes1" and l[4]["ov"]>=1  # changes0 has none
    gate_owed = st.passes(l) and next_review(p,st)[0]=="review"
    if not (rereview or gate_owed): return False
    if rereview:
        return tree_ok_close(st)   # onReviewedTree pre-E, accepted post-E
    # new gate-owed review: design says ReviewChecked against reviewed tree
    if GATE_SNAPSHOT=="reviewed": return st.tree==st.reviewed_tree()
    if GATE_SNAPSHOT=="accepted": return st.tree in st.accepted()
    return True  # current tree (no drift)

def correct_allowed(st):
    a=state(st)
    return (a[0]=="review" and a[3] in ("changes0","changes1")
            and tree_ok_close(st))

def change_allowed(st):
    a=state(st)
    return not (a[0]=="review" and a[3]=="unusable")

def close_proc(p,st,waive=False):
    a=state(st)
    if a[0]!="review" or a[3]=="unusable" or not st.passes(a): return False
    if not tree_ok_close(st): return False
    return waive or gate_passed(p,st)

def close_sem(p,st):
    a=state(st)
    if a[0]!="review" or a[3]=="unusable" or not st.passes(a): return False
    # gate-client whole passing review whose tree reaches the closing tree by changes only
    for i,x in enumerate(st.steps):
        if x[0]=="review" and is_gate(p,x) and st.passes(x):
            t=x[4]["tree"]; ok=True
            for y in st.steps[i+1:]:
                if y[0]=="correct": ok=False;break
                if y[0]=="change" and y[1]==t: t=y[2]
            if ok and t==st.tree: return True
    return False

def moves(p,st):
    for c,sc,o in itertools.product(CLIENTS,SCOPES,OUTCOMES):
        if review_allowed(p,st,sc): yield ("review",c,sc,o)
    a=state(st)
    if a[0]=="review" and a[3]=="changes1" and a[4]["ov"]==0: yield ("overrule",)
    if correct_allowed(st): yield ("correct",)
    if change_allowed(st): yield ("change",)

def apply(st,mv):
    n=st.clone()
    if mv[0]=="overrule": state(n)[4]["ov"]+=1
    elif mv[0]=="review": n.steps.append(mv+({"ov":0,"tree":n.tree},))
    elif mv[0]=="correct": n.steps.append(("correct",n.next)); n.tree=n.next; n.next+=1
    elif mv[0]=="change": n.steps.append(("change",n.tree,n.next)); n.tree=n.next; n.next+=1
    return n

def show(st):
    out=[]
    for x in st.steps:
        if x[0]=="review": out.append(f"review({x[1]},{x[2]},{x[3]},ov={x[4]['ov']},t={x[4]['tree']})")
        elif x[0]=="correct": out.append(f"correct->t{x[1]}")
        else: out.append(f"change t{x[1]}->t{x[2]}")
    return " ; ".join(out)+f"  [tree t{st.tree}]"

def main():
    pols=[("default",dict(first="codex",between="claude",gate="codex",scope="since")),
          ("plain-codex",dict(first="codex",between="codex",gate="codex",scope="whole")),
          ("claude/claude/codex/since",dict(first="claude",between="claude",gate="codex",scope="since"))]
    for name,p in pols:
        tot=dict(states=0,unsound=0,incomplete=0,stuck_close_no_waiver=0,stuck_even_waiver=0)
        ex={}
        stack=[(S(),0)]
        while stack:
            st,d=stack.pop(); tot["states"]+=1
            pr,se=close_proc(p,st),close_sem(p,st)
            if pr and not se: tot["unsound"]+=1; ex.setdefault("unsound",show(st))
            if se and not pr: tot["incomplete"]+=1; ex.setdefault("incomplete",show(st))
            mv=[m for m in moves(p,st) if m[0]!="change"]
            a=state(st)
            # only consider states where a usable review awaits and it passes (sessions that 'should' finish)
            if not pr and not mv and a[0]=="review" and a[3]!="unusable" and st.passes(a):
                tot["stuck_close_no_waiver"]+=1; ex.setdefault("stuck",show(st))
                if not close_proc(p,st,waive=True):
                    tot["stuck_even_waiver"]+=1; ex.setdefault("stuck_even_waiver",show(st))
            if d<MAX_LEN:
                for m in moves(p,st): stack.append((apply(st,m),d+1))
        print(name, "postE" if POST_E else "preE", GATE_SNAPSHOT, tot)
        for k,v in ex.items(): print("  ",k,":",v)
main()
