# Review convergence: a stopping rule for the review loop (design draft)

## Why

The loop stops when a Codex gate comes back empty. That rule has three
problems the owner has met repeatedly: late gates keep finding small,
real issues; a clean gate is partly luck, since an LLM reviewer samples
the defects it could find; and the rule rewards not looking. The
roadmap's earlier plan ("Review convergence", 2026-12-08) rested on
three sources and one case. This note rests on a survey of the
literature and on tarlatan's own logs:

- `docs/plans/2026-12-09-review-convergence/literature.md`: inspection
  exit criteria, re-inspection, capture-recapture, stopping rules,
  defects injected by fixes, LLM self-correction and LLM code review,
  each source marked empirical or not and checked against its text or
  not;
- `docs/plans/2026-12-09-review-convergence/our-data.md`: every review and
  gate of dogfood-23 to 32 from the project log, with exact diffs between
  the trees each review saw; cause and churn labels are judgment calls,
  editable in `~/Desktop/tarlatan-runs/review-convergence/classify.py`.

## What the evidence says

From the literature (sources in `literature.md`):

1. Established inspection practice never exits on "the next pass found
   nothing": it exits when the estimated remaining *major* defects fall
   below a threshold, and re-inspects only when the rework was large
   (Gilb and Graham; Fagan). A re-inspection finds less than the first
   and should be a cost decision (Biffl et al., ICSE 2001).
2. Fixes inject defects at a measurable rate (Yin et al., FSE 2011:
   15 to 24% of OS fixes wrong; Park et al., MSR 2012: 72 to 91% of
   follow-up fixes touch the same lines), so an empty gate has a floor
   the loop cannot get below, and the next defect tends to sit in the
   last fix.
3. LLM review rounds without outside evidence do not converge on
   correctness; self-correction without external feedback can make
   things worse (Huang et al., ICLR 2024; Olausson et al., ICLR 2024).
   Grounding each claim in an executable check is what helps.
4. With two reviewers, overlap estimates of what remains are biased low
   and correlated reviewers make it worse: a signal, never a pass
   condition (Briand et al. 2000; El Emam and Laitenberger 2001).
5. Nothing published studies stopping rules for LLM review of a changing
   codebase; tarlatan's own data has to set the thresholds.

From tarlatan's logs (`our-data.md`):

6. 184 findings over 78 reviews. Findings per Codex gate fell from 3.4
   (gate 1) to 1.5 (gate 4); accepted majors per gate from 8 to 0.
7. Fix churn: 44% of later-round findings (range 39 to 55% under the
   borderline labels) were caused by the previous correction or were
   the same defect left where it missed; 55% sit in code or docs the
   previous correction changed; for majors, 60%.
8. Late majors come from large slices: every accepted major at gate 2
   or later is in dogfood-25 to 27 (implement $42 to $70); dogfood-28
   to 31 (implement $5 to $18) had none after gate 1.
9. The owner already exits on severity by hand: every closed session
   ended with all of the last gate's findings overruled or carried
   (22 of 22), against 11 of 162 earlier.
10. Claude's since-last reviews are cheap (37 runs, under $0.50, half a
    minute) and catch the corrector's own breakage; a Codex gate costs a
    median 1.76M input tokens (92% cached).

## Proposal

Five changes, in order of evidence; each is a candidate slice.

1. **Severity-gated exit (codifies point 9).** After the first gate, a
   gate whose findings are all minor does not require another round:
   `close --finished` is allowed, and its minors are carried
   automatically (to the roadmap list or a carried-findings file the
   release commit drains) unless the owner promotes one. A major still
   blocks.
2. **Proof-carrying majors (points 3 and 7).** A finding marked major
   must name a concrete failing input, a failing test, or a quoted
   contradiction between the code and a ruling or the task; the brief
   asks for it and Format checks the field's presence. A major without
   one is recorded as minor. This grounds the blocking findings in
   evidence, which the literature says is what makes LLM review
   converge, and removes the cheap path of an empty gate.
3. **A scoped re-gate (points 2 and 7).** The first gate reviews the
   whole tree. A later gate reviews the diff of the corrections since
   the last gate plus the full check suite's result, with the whole
   tree as context, and is told to look for regressions and new causes
   there. A whole-tree re-gate only when the corrections changed more
   than a threshold (to set from the data; Fagan's practice).
4. **A gate budget (points 1 and 6).** At most two gates per session by
   default; beyond that the owner decides, with every open finding
   dispositioned (fixed, carried with a reason, or overruled). This
   replaces the ad hoc grants for late rounds.
5. **Small slices (point 8).** The task review checks the slice's size
   (an estimate of files and lines) and asks for a split above a
   threshold, since late majors come from large slices.

And one measurement, from the start: the cause on every finding (the
planned dogfood-35) plus a churn flag (whether the finding lies in the
previous correction's diff, computed by tarlatan from the trees), shown
by `status`, so the thresholds in 3 and 5 are set and tuned from data.

## What this is not

Not a fixed number of rounds without regard to severity; not an
estimate of remaining defects used as a pass condition (point 4); not a
change to the first review or the first gate, which find most of what
is found (points 6 and 9).

## Owner decisions

1. Adopt the proposal's direction (all five, or which).
2. Order: these as slices after dogfood-34, before or folded into the
   cause tags (dogfood-35, which becomes "cause and churn on every
   finding").
3. Whether 1 (severity-gated exit) changes the log (a carried-findings
   event) and so waits for v0.4, or is done in a patch by printing and
   documenting the carry.

## Owner rulings (2026-12-09)

The owner adopted all five changes and refined change 2: a blocking
finding must also be **in scope**. A finding blocks only when it is

- major;
- proof-carrying (a failing input, a failing test, or a quoted
  contradiction between the code and a ruling or the task); and
- in scope: it violates one of the task's acceptance criteria, facts or
  rulings, or it is a regression this slice introduced (provable by a
  test or input that passes at the session's base and fails at the
  reviewed tree).

A defect that predates the slice and that the slice neither causes nor
promises to fix, even in code the slice touched, is recorded as
pre-existing and carried to the backlog automatically: never lost, never
blocking. When the task's own criteria cover a behavior (the slice
changes how a function handles X), a pre-existing defect in that
behavior is in scope, because the task promises it works. Google's code
review guidance (a pre-existing problem in touched code does not block a
change) and inspection practice (defects counted against the work
product's own requirements) support the rule; the data can show how many
late findings were pre-existing once the cause tags record it.

Order (the coordinator's recommendation, unless the owner says
otherwise): changes 1 and 4 first, as a patch (printed and documented,
no new event); then 2 with scoping, and 3; then 5 with the cause tags
(dogfood-35 becomes cause, churn and scope on every finding).

## Codex economy and configurability (owner, 2026-12-09)

Adopted: spend the second family where it finds most. The defaults keep
the task review, the first review and the first gate on Codex, and run
a later (scoped) re-gate on Claude, returning to Codex only when the
corrections were large or touched a containment path. Owner's proviso,
for this and every knob in this design: **configurable and
discoverable.** An owner may have equal Codex and Claude subscriptions,
or the roles reversed. So:

- each setting lives in the configuration, per session where the
  existing policy allows it (`session open` flags, as the review
  schedule's are), with the default documented: the client of the first
  gate and of a re-gate, the gate budget, whether a minor-only gate
  allows close, whether a blocking finding must carry proof and scope,
  and the scoped re-gate's size threshold;
- nothing is hard-wired to a client name: the defaults are a policy
  over "the first review's family" and "the other family", so reversing
  the roles is one setting;
- `status` and `next` show the policy in force and, for the review owed,
  which client and why (first gate, scoped re-gate, budget reached), so
  an owner can see the rule without reading the code; `session open`
  prints the policy it records;
- the docs carry one table of these settings with their defaults and
  the evidence for each default.
