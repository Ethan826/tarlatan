# The accepted set and the holding rule: proof dossier (statements only)

Draft for the owner's approval of the statements, 2026-12-11. Nothing
here is proved. No Lean work was done; no file but this one was written.

Approvals: statements: none yet / dossier: none yet (rule: default two;
`AGENTS.md` names no other).

Summary. The accepted set is textbook graph reachability and the code
computes it. The holding rule is tarlatan's own; the code computes what
its comment defines, on every bounded case tried. Two things need the
owner: one brief sentence is false under the brief's own definition
(statement H10, example K1), and the rule answers by walks over trees,
so it can say "Keep it" of a change the tree no longer contains (K2).

## 1. The model, as the code represents it

- D1, tree. A `Revision`, a git object id in lowercase hexadecimal
  (`src/domain/ids.ts:34-40`). Equal ids mean equal contents.
- D2, change. A `ChangeTrees` `{opId, from, to}`
  (`src/domain/change-events.ts:157-161`), copied from a `ChangeRecorded`
  (`:117-130`) by `treesOf` (`src/features/session-changes.ts:164-168`).
  `tl change` writes `from` as the session's current tree
  (`src/program/change.ts:201`) and refuses `to = from`
  (`src/features/command-rules-matrix.ts:123`,
  `src/features/command-rules-drift.ts:76`). A hand-built log may hold
  any pair.
- D3, the reviewed point. The pair (review `opId`, tree) that
  `reviewedPointOf` selects (`src/features/session-line-reviewed.ts:33-44`):
  an unfinished, unwithdrawn review launched from the position, else the
  nearest review at or before the position on the current line. Its tree
  is *R*, `OpenSession.reviewedTree` (`src/domain/session-state.ts:143`).
- D4, the cutoff. The fold keeps each change of the session with the
  number of attempts its line held (`session-changes.ts:61-71`). A change
  is post-review when that number is above the review's index among the
  attempts (`:80-90`, `:171-183`); with no reviewed point, every change
  is. *E* is the list `OpenSession.postReviewTrees`
  (`session-state.ts:157`), in log order.
- D5, the graph. *G* = (trees, *E*), a directed multigraph. Loops,
  parallel edges (two changes with equal `from` and `to`) and cycles are
  all representable.
- D6, what is not in *E*. Lines, positions and restores: a back-up or
  retry sets the current tree and may move the reviewed point, so *E*
  changes, but no edge records the restore (design section 1,
  `docs/plans/2026-12-05-shared-session-record-design.md:144-147`). An
  attempt (implement, correct) moves the current tree from its start to
  its end with no edge. Which state of the session a tree belonged to is
  not recorded either: *E* names trees only.

## 2. Definitions

- D7, accepted set. Acc(*R*, *E*) is the least set *S* of trees with
  *R* in *S* and, for every *e* in *E* with `from(e)` in *S*, `to(e)` in
  *S* (design section 5, `...design.md:343-347`;
  `src/features/accepted-set.ts:21-27`). With no reviewed tree it is
  empty (`accepted-set.ts:31-32`).
- D8, chain. A chain from base *b* to tree *t* is a sequence of changes
  *e1 ... ek*, *k* >= 1, taken from *E* in any order and with repeats
  allowed, with `from(e1) = b`, `to(ei) = from(ei+1)`, `to(ek) = t`, no
  `to(ei) = b` and no `from(ei) = t`
  (`src/features/changes-in-tree.ts:3-7`, `:110-114`). So *b* appears
  only first and *t* only last; any other tree may repeat. There is no
  chain from *t* to *t*.
- D9, held. Held(*E*, *B*, *t*) is every *e* in *E* with `to(e) = t`,
  and every *e* on a chain from some *b* in *B* to *t*
  (`changes-in-tree.ts:43-63`). `changesInTreeOf` takes *B* = {*R*}, or
  the empty set with no reviewed tree (`:70-78`).
- D10, the review's marking. `inTree` = Held(*E*, {since, end}, tree) and
  `inStart` = Held(*E*, {since}, start), where since is *R*, or the
  open's kept tree for a first review, and end and start are the kept
  end and start of the reviewed edit; a tree not kept is left out, and a
  start not kept gives none (`changes-in-tree.ts:88-108`).
- D11, history (reference model only; the code has no such notion). A
  history is a sequence of steps from a root state with tree *R*: a
  change from the current state's tree to another tree, which makes a
  new state whose parent is the current one, or a restore, which makes
  an earlier state current. Anc(*s*) is the changes on the path from the
  root to state *s*. Seg(*s*) is the part of Anc(*s*) after its last
  arrival at *R*, up to its first arrival after that at the tree of *s*.

Definitional choices to review: D8 allows repeated trees (walks, not
simple paths); D8 ignores log order; D9's first clause has no base and
no reachability test; D7 and D9 identify a state with its tree.

## 3. Prior art

Searched: the repository (`docs/plans/2026-11-23-prior-art-lessons.md`
through the earlier-changes design's note that no row covers briefs; the
design's provenance table, `...design.md:499-509`). No network in this
job: the citations below are from memory and need checking against the
sources before the statements are approved.

| Component | Source | Fidelity |
|---|---|---|
| Accepted set, D7 | Reachability; least fixed point of a monotone operator (Knaster-Tarski) | Faithful |
| `reachedFrom`, `reachFrom` | Breadth-first search by layers (Cormen et al., *Introduction to Algorithms*, 3rd ed., section 22.2) | Adapted: a fixed count of layers, one per change, in place of a queue |
| Forward-reach and backward-reach filter in `chainFrom` | The trim part of an automaton, accessible and co-accessible (Sakarovitch, *Elements of Automata Theory*, ch. I); the same shape as a program chop (Jackson and Rollins, 1994) | Faithful, as a component |
| Dropping changes into the base and out of the tree | None found | Invented |
| The clause `to = tree`, and the union over bases | None found | Invented |
| Simple-path variant (H9) | Deciding whether an edge lies on a simple path between two nodes of a directed graph is NP-complete (Fortune, Hopcroft and Wyllie, 1980, the two-disjoint-paths case) | Not used; cited as the reason walks are the tractable reading |
| History variant (H8) | Ancestry in a version tree, as `git merge-base --is-ancestor` | Not used: needs states, which *E* drops (D6) |
| Per-path content comparison | `git diff-tree`, already used by `comparedChangeOf` (`src/features/earlier-changes.ts:37-52`) | The standard alternative to D9; see Q2 |

What the layered walk computes. In `accepted-set.ts` it computes
reachability: the trees with a walk from *R*, which are the trees with
a simple path from *R*. That is what design section 5 states. The
design's provenance row calls the accepted-set rule invented
(`...design.md:508`); the gate policy is tarlatan's, but the set is the
published notion. In `changes-in-tree.ts` the walk computes, per base,
the changes on some walk from base to tree in the graph left after
deleting the changes into the base and out of the tree. That is neither
simple paths nor the session's history. No design document states which
was meant: the rule has only its comment and
`src/features/README.md:192`, and the reviews it cites (mxdipt2p-ex8mkr,
mxdjoba3-z7tiuj) are not under `docs/`.

## 4. Restrictions table

| # | Restriction the representation adds | Why believed harmless | Challenge |
|---|---|---|---|
| R1 | A state is its tree | Equal trees have equal contents | K4: after a revert and a back-up, *R* "holds" the revert |
| R2 | Chains ignore log order | Section 5: about trees, not events | K7: a chain spliced from two lines |
| R3 | Restores are not recorded in *E* | Discarded changes are history and stay logged | K3: a change on a discarded line is held |
| R4 | An attempt's move is no edge | The edit's start and end are bases (D10) | K10 |
| R5 | A chain never returns to the base or leaves the tree | A loop back to the same tree nets to nothing | K1, K5 |
| R6 | A chain may repeat any other tree | The history did walk the detour | K2 |
| R7 | Held is by graph, not by contents | Every chain's patches compose to the tree | K2; one path edited twice |
| R8 | Operation ids are unique among *E* | `tl change` takes a fresh id (`change.ts:147`) | K8: a hand-built log repeating an id |
| R9 | No change has `to = from` | `somethingChanged` | K6: a hand-built loop at *R* |
| R10 | The cutoff counts attempts, not log positions | Attempts are appended at `Intended` and never removed (`session-changes.ts:22-27`) | None built; see A8 |
| R11 | The accepted set has no order | Only membership is asked (`src/features/command-rules-review.ts:140-146`) | None |

## 5. Statements

Labels: published, derived, experimentally checked (EC), unresolved.
None is derived: no proof exists. Status is "not started" unless
"refuted" is stated. G1 to G4 are the oracle runs of section 7.

Accepted set.

- A1 (published; EC G1). For every *R* and *E*, the trees
  `acceptedTreesOf` returns are exactly Acc(*R*, *E*).
- A2 (published). *T* is in Acc(*R*, *E*) iff *T* = *R* or some
  sequence of changes of *E*, head to tail, leads from *R* to *T*; iff
  the same with no tree repeated.
- A3 (follows from A1; EC G1). Acc does not depend on the order of *E*,
  nor on how often a (`from`, `to`) pair occurs.
- A4 (unresolved; argument). |*E*| layers suffice: each layer that adds
  a tree adds one that is some change's `to`, and at most |*E*| trees
  are (`accepted-set.ts:38-45`). EC G1 as part of A1.
- A5 (unresolved; argument). Contents: every accepted tree other than
  *R* is the `to` of a post-review change, and is *R* with a sequence of
  logged patches applied. Rests on A2, D1 and each patch being the
  difference of its two trees (`change-events.ts:107-116`).
- A6 (EC G4). In a history (D11), Acc is exactly the set of trees of
  the states visited.
- A7 (unresolved). `acceptedTree` refuses exactly when the snapshot is
  outside Acc (`command-rules-review.ts:140-146`). By reading; no
  oracle.
- A8 (unresolved). *E* is exactly this session's `ChangeRecorded`s
  appended after the `Intended` of the reviewed point's review, on any
  line, in log order. The repository's property test checks it, but its
  reference calls `reviewedPointOf` itself
  (`test/features/accepted-set-run.ts:200-205`), so the choice of review
  has no independent check.

Holding rule.

- H1 (EC G2, G3). For every *E*, *B* and *t*, the operations
  `changesHeldBy` returns are exactly those of Held(*E*, *B*, *t*).
- H2 (EC G2, G3). The result lists each held change once, in the order
  of *E*.
- H3 (EC G2, G4). Held(*E*, {*t*}, *t*) is exactly the changes with
  `to = t`. This is the claim "after a back-up to the review the
  reviewed tree holds none of the changes away from it"
  (`changes-in-tree.ts:7-8`). The phrase has two readings. (a) No held
  change has `from = R`: true unless *E* has a loop at *R* (K6). (b)
  The held changes are exactly the returns to *R*: true always. I
  recommend (b).
- H4 (by D9; EC G4). A change with `to = t` is held, whatever its
  `from` and whatever *B*: "a revert back is held"
  (`changes-in-tree.ts:8-9`).
- H5 (EC G2). Two changes with equal `from` and `to` are both held or
  both not: "an edit logged again is held twice" (`:9`).
- H6 (EC G2 sample). With no base, Held is the first clause alone
  (`:66-68`).
- H7 (unresolved; argument). Soundness as contents: for every held
  change, either the tree is its `to`, or some sequence of logged
  patches that includes it, applied in order to a base, gives exactly
  the tree.
- H8 (EC G4). Completeness against history: for every history and
  current state *s* with tree *t*, Held(*E*, {*R*}, *t*) contains
  Seg(*s*) and the last change of Anc(*s*). So the changes that take
  *R* to the current state, less closed loops through *R* or *t*, are
  always held.
- H9 (unresolved; argument). Termination: both procedures are folds
  over finite lists with no recursion (`accepted-set.ts:57`,
  `changes-in-tree.ts:150-157`). That |kept| layers suffice is A4's
  argument; EC as part of H1.
- H10 (unresolved). `reviewChangesHeldOf` equals D10. By reading; the
  oracle exercises `changesHeldBy` only. Whether D10's bases are the
  right ones for every session history with attempts is not examined.

Refuted candidates, kept so they are not proposed again.

- H11 (refuted, K2 and K4). Held(*E*, {*R*}, *t*) = Anc(*s*) for the
  current state *s*. G4: equal in 116,719 of 785,032 histories.
- H12 (refuted, K2). Held is the first clause plus the changes on a
  simple path from a base to the tree. G2: differs in 37,680 cases.
- H13 (refuted, K1). Held is the first clause plus the changes on any
  head-to-tail sequence from a base to the tree, with no restriction at
  the base or the tree. G2: differs in 548,228 cases. This is the
  definition the briefs print
  (`src/format/brief-changes.ts:83-84`, `:94-96`), so the remark "This
  change is on no chain of logged changes from the reviewed tree to
  this tree" (`:105-107`) is false of K1 as an agent would read it.

## 6. Soundness and completeness passes; distinguishing examples

Letters are trees, *r* the reviewed tree and the only base unless
stated. Each line was run through `changesHeldBy`
(scratch `k.ts`); "held" is its answer, by position in the log.

- K1, a loop through the base. 1: r->a, 2: a->r, 3: r->b; tree b. Held:
  3. Separates D8 from H13 (which holds 1, 2, 3) and from H11.
- K2, a loop through a middle tree. 1: r->a, 2: a->b, 3: b->a, 4: a->c;
  tree c. Held: 1, 2, 3, 4. Separates D8 from H12 (1, 4). Pinned by
  `test/features/changes-in-tree.test.ts:76-79`. With the same first
  three changes and tree a, held is 1, 3: the reverted change 2 is
  dropped when the loop closes on the tree, kept when it closes on a
  middle tree.
- K3, a discarded line. K2's changes, where the history was r->a, a->b,
  b->a, restore to the first state of a, a->d. Tree d. Held: all four,
  though the state's own ancestry is 1 and 4. Separates D8 from H11.
- K4, a revert, then a back-up to the review. 1: r->a, 2: a->r; tree r.
  Held: 2, whether or not a back-up to the review followed. The state
  after the back-up never had the revert applied; the trees are equal.
- K5, a loop through the tree. 1: r->t, 2: t->x, 3: x->t; tree t. Held:
  1, 3. Change 3 is held by the first clause only.
- K6, a loop at the base (hand-built log only). 1: r->r, 2: r->a; tree
  r. Held: 1. Separates H3's reading (a) from (b).
- K7, a splice. 1: r->a, 2: a->b, 3: r->c, 4: c->a; tree b. Held: all
  four. The chain r->c->a->b was never walked in that order; its
  patches still compose to b.
- K8, a repeated operation id (hand-built log only). r->a and c->d
  under one id; tree a. The result names the id twice.
- K9, an edit logged again. 1: r->a, 2: r->a; tree a. Held: 1, 2
  (`changes-in-tree.test.ts:65-69`).
- K10, a correction between changes. 1: r->a, 2: e->f, where a
  correction ran from a to e. Bases r and e, tree f: held 2. Base r,
  start a: held 1. The review brief then says the edit's start holds
  change 1, as D10 intends.

Soundness pass (make the procedure hold or accept something it should
not). Accepted set: I found no tree accepted without a head-to-tail
sequence from *R*; G1 agrees. Holding rule: under H7 nothing unsound was
found, but H7 is weaker than "the tree contains the change": in K2 the
correction brief says "This tree holds this change. Keep it."
(`brief-changes.ts:99`) of change 2, which tree c does not contain. Under
H11 the rule is unsound (K3, K7, K9).

Completeness pass (build a valid case, then run the procedure). Every
tree a pure-change history visits is accepted (A6). Every change of the
current state's own derivation is held, less closed loops (H8). Under
H11 the rule is incomplete: K1 and K5 drop changes that are in the
ancestry.

## 7. The bounded oracle

Grammar and bounds, fixed before the runs. Trees: four, named 0 to 3.
A change: any of the 16 ordered pairs, loops included. A log: every
list of 0 to *n* changes, so every order and every repeat. Operation
ids distinct by position. The references share no code with Features:
Acc by iterating D7 to a fixed point and, separately, by enumerating
simple paths; Held by enumerating every head-to-tail sequence of at
most 7 changes under D8. Seven is one change with a simple lead-in and
lead-out on four trees; raising it to 10 changed no answer on logs of
up to 4 changes. Scripts: `oracle.ts`, `history.ts` and `k.ts` under
`/private/tmp/claude-501/-Users-ethan-Desktop-tarlatan/7c042d72-3511-494a-920d-bf21bf01028e/scratchpad/accepted-set/`.

| Run | Compared | Bound | Cases | Disagreements |
|---|---|---|---|---|
| G1 | `acceptedTreesOf` with both references, *R* = 0 | *n* = 5 | 1,118,481 | 0 |
| G2 | `changesHeldBy`, base 0, tree 0 or 1, with D9; order; H5 | *n* = 5 | 2,236,962 | 0 |
| G3 | `changesHeldBy`, every 0, 1 or 2 bases (and one repeated), every tree | *n* = 4 | 5,033,160 | 0 |
| G4 | Histories (D11): a change to another tree, or a restore to another state; A6, H3, H4, H5, H8 | 8 steps | 785,032 | 0 |

G2 also counted where the code differs from each variant: H13 in
548,228 cases, H12 in 37,680, the first clause alone in 158,576. G4
compared the held set with Anc of the current state: equal 116,719,
a strict superset 297,237, a strict subset 222,957, neither 148,119. In
39,726 histories a held change is on no ancestry of any state with that
tree, even allowing for equal `from` and `to` (K3 is the shortest).

Changes to the grammar after a run: none to G1 to G3. G4 was run at 6
steps (14,599 histories, same zeros), then at 8 with two more counters;
both are reported.

This is bounded evidence, not proof. No finite reduction is argued. Not
covered: more than four trees or five changes; the cutoff and the
choice of the reviewed point (A8); `reviewChangesHeldOf` and kept trees
(H10); attempts as moves; 64-digit ids.

## 8. The property test to add, and the gap

Sketch, for `test/features/changes-in-tree.test.ts`, in the style of
the accepted-set property (`test/features/accepted-set.test.ts:89-100`):

- Generate *E* as up to 8 changes over a pool of 5 trees, loops and
  repeats allowed, one or two bases and a tree from the pool.
- The reference, written in the test from D8 and D9 with no import
  from Features: enumerate head-to-tail sequences of at most
  2 x (pool - 1) + 1 changes that never enter the base or leave the
  tree.
- Assert the result equals the reference in log order (H1, H2), and
  that swapping two changes of equal `from` and `to` swaps nothing
  else (H5).
- Coverage the generator must show: a loop through the base (K1), a
  loop through a middle tree (K2), a change into the tree from an
  unreachable tree, base equal to tree, two bases with one on the
  other's chain.
- Mutants it must fail: dropping either filter at
  `changes-in-tree.ts:122`; a forward-only walk; one layer only.
- For A8: a reference for the reviewed point that does not call
  `reviewedPointOf`, or hand-built logs for each branch of
  `session-line-reviewed.ts:36-42`.

The gap. This dossier's model is D1 to D11 on paper; nothing is
mechanized, so the link to the code is differential checking only (G1
to G4, bounded) and would stay so after a proof unless the Lean model
were also run against the code. Outside the model: the fold that builds
*E* and *R* (A8), the kept-tree lookups of D10, the Format wording, and
Effect's `HashSet` and `Arr.groupBy`, which the code trusts for set
semantics and for keys that are plain hexadecimal strings.

## 9. Open questions for the owner

- Q1. Is D8 the meaning you want, or H11 (history) or H12 (simple
  paths)? Recommendation: keep D8 for now and approve it as written. It
  is computable from the state alone, H8 shows it never omits the
  current derivation, and H12 is intractable in general. H11 needs
  state identity that *E* does not carry.
- Q2. Should the briefs say "Keep it" on the strength of D9 (K2)?
  Recommendation: replace the instruction's basis with the published
  primitive already in the repository: compare each post-review
  change's paths with the tree by `git diff-tree`, as dogfood-37 does
  for earlier changes, and say per path whether the tree has what the
  change wrote. Cost: one tree comparison per change per launch. Then
  D9 is at most an ordering aid and needs no proof.
- Q3. The brief's wording (H13, K1). Recommendation, if D9 stays: state
  the restriction in the two introductions, or reword the remarks to
  "not held" without the claim "on no chain". A fixture for K1 closes
  it.
- Q4. H3's reading. Recommendation: (b), and say "holds only the
  changes back to it".
- Q5. Loops through a middle tree are held and loops through the base
  or the tree are not (K2 against K1 and K5). Recommendation: accept it
  under Q1 if Q2 is adopted; otherwise decide which way the brief
  should lean and pin K1 and K5 with tests beside the existing K2.
- Q6. The design's provenance row calls the accepted set invented.
  Recommendation: amend it to "reachability, published" for the set and
  keep "invented" for the gate policy and for the holding rule, which
  has no row.
- Q7. Is a proof wanted at all? Recommendation: none for the accepted
  set (cite A1 and A2). For the holding rule, settle Q1 and Q2 first;
  if D9 stays, H1 and H8 are the two statements worth mechanizing, with
  A4 as a shared lemma.
- Q8. A8's independent check of the reviewed point. Recommendation: add
  it with the property test above; it guards the cutoff that decides
  which changes count toward `close --finished`.
- Q9. Repeated operation ids and loops in a hand-built log (K8, K6).
  Recommendation: leave the code; record them as inputs `tl` never
  writes.
