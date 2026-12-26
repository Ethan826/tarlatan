# Implementation panel: proposal (draft, 2026-12-16)

Status: the owner approved drafting this on 2026-12-16 and answered the
first draft's questions the same day (see "Owner decisions"). The owner
has not yet approved the proposal itself. If the owner adopts it, it
becomes protocol amendment 2, and Codex must sign it first. This
revision adopts Codex's six objections of 2026-12-16.

## 1. Purpose and limits

The owner wants data-backed, qualitative recommendations about how the
two clients differ as implementers, by target and by kind of work, so
that he can decide for himself which client gets which role and which
subscription to raise or lower (owner, 2026-12-16).

The panel serves that purpose in three ways:

1. It runs the same frozen tasks through both clients. For each task it
   reports pass or fail on hidden tests, cost, and time, grouped by
   target and by language family. An equal-weight overall score
   summarizes the groups.
2. It assigns each failure a cause from a frozen codebook (section 5).
3. It feeds a per-target synthesis (section 7) that sets the panel
   beside the seeded review panel and the live arm.

Nothing in the panel decides anything automatically. It is advisory,
and its results hold only for the exact client configurations tested:
client versions, models, effort, and permission profiles, as frozen.
Explanations appear as labeled hypotheses backed by named cases. Later
waves confirm or drop them. A model upgrade within one client is a
secondary use of the same design.

The panel does not measure correction or review quality, design quality
as the owner would judge it, Skills or documentation work, or small
differences (section 6).

## 2. Task selection

### Eligibility

A cohort session qualifies when all of these hold:

- it closed `finished`;
- its target is not Skills;
- its family is code (`software-tooling` or `formal`);
- its base commit and final reviewed tree exist in the target's object
  store;
- its diff changes both test files and production files, by
  `study.json`'s `testGlobs` and `extensions`;
- it did not start on a worktree kept from an earlier session;
- its target's checks run offline on this Mac;
- it landed after the resolved training cutoffs of both panel models
  (section 4).

The coordinator freezes the eligible list, the allocation, and the
seeded enrollment order before any test writing begins.

### Count

The counts come from `tarlatan-runs/measurement/cohort/cohort-labeled.json`
(125 sessions), filtered with read-only `git cat-file` and
`git diff-tree`:

| Filter | Sessions left |
|---|---:|
| finished, target other than Skills, code family, base commit and final tree present | 88 |
| diff changes both test and production files | 82 |
| excluding six continuations of kept worktrees (dogfood-5b, 6c, 6d, 6f, 8a5, 8b2) | 76 |

By target, the 76 are:

| Target | Candidates |
|---|---:|
| tarlatan | 37 |
| pinnule | 24 |
| waxwing | 7 |
| durable-effect | 6 |
| heald | 2 (T02b and T02c, whose task files are about porting Lean results into code) |
| fourth-out | 0 (its one cohort session is unconverged) |

No other candidate's task file mentions Lean. Heald's checks need Lean
and the Mathlib cache, and whether they run offline here is unverified.

Three cases need a closer look or limit what the panel can show:

- waxwing-6b shares its base with an abandoned predecessor, so the
  builder must confirm that it started from its own base.
- No gold check has run, so the final counts will be lower.
- Of the 74 non-Heald candidates, 62 have session rulings and 57 have
  overrules: the landed trees reflect decisions made after the task
  files froze.

### Allocation (20 tasks)

The panel samples to cover language families, not in proportion to the
cohort. Tarlatan alone is half the pool, and proportional sampling
would give PureScript and Lean almost no tasks.

| Family | Targets | Tasks |
|---|---|---:|
| PureScript | waxwing 4, pinnule 5 | 9 |
| Effect TypeScript | tarlatan 5, durable-effect 4 | 9 |
| Lean-to-code ports | heald 2 | 2 |

The two main families get equal shares because the per-family contrast
is the question. Each target gets at least four tasks so that it shows
up in the synthesis with several cases. The Lean stratum holds only the
two tasks that exist.

Twenty stays the size. More tasks would narrow the intervals only
slowly (section 6), and the strata stay descriptive at any size we can
afford. Enrollment within each target follows a seeded order. A target
short after the gold check is filled from the other target in its
family, in seeded order. A family that is still short is reported as a
shortfall and never filled from another family.

### Contamination

All four repositories in the panel's main families are public on GitHub
(`gh repo view`). Since 2026-11-26, `origin/main` has gained 331, 147,
47, and 2 commits on them, and tarlatan's task files and reviews are
public under `docs/plans/`. The candidates ran from 2026-11-26 to
2026-12-15. Claude's published cutoff is June 2026. Codex reports that
OpenAI's model page gives gpt-6.2-sol a June 1 cutoff, which I have not
checked.

A published cutoff covers the model's knowledge. Exposure through later
training remains possible. The freeze records the resolved cutoff for
each model, and the owner's account training settings (section 9).

## 3. What "pass" means

### Cross-written hidden tests

In the cohort, Claude ran 320 of the 323 implementer and corrector
launches on these tasks. It therefore wrote nearly all the landed tests.
To design out that authorship bias, each client writes acceptance tests
independently:

1. For each task, Claude and Codex each write tests from the frozen task
   file, with its task rulings at open, and the starting tree. Neither
   writer sees the landed code, history, handoffs, reviews, or the
   other's tests. Tests may use only interfaces that exist in the
   starting tree or that the task file specifies.
2. Stage 1 is a script. It drops any test that imports a symbol found
   neither in the starting tree nor in the task file.
3. A blind screen follows. Claude and Codex each judge, without knowing
   who wrote the test, whether the frozen task file states the
   requirement the test checks. A test is kept only if both say yes.
4. The gold check comes last. An isolated scorer keeps a test only if
   it fails on the starting tree by an assertion failure, not a compile
   or import error, in two runs, passes on the landed tree in two runs,
   and the landed tree passes the immutable regression checks.
5. A task stays in the primary analysis only if both authors keep at
   least one test. Every exclusion is published with its author and
   reason.

### Scoring

The scorer runs outside both clients' sandboxes. It takes each result
tree and restores the starting tree's test files and check
configuration as immutable regression checks, so an implementer cannot
weaken them. It then adds one author's tests and runs everything.

An implementer passes a set when three things hold: its first attempt
is committed, every test in the set passes, and the regression checks
pass. Each implementer is scored on the Claude-written set and the
Codex-written set separately. Its task score is the mean of the two
pass bits (0, ½, or 1), so the sets carry equal weight. The report also
gives results by author: each client's pass rate on its own tests and
on the other's. Any advantage on its own set is described, not tested.

### Landed tests

The session's landed tests go through stage 1 and the blind screen. The
survivors are reported as a third set, outside the primary score.
Claude wrote almost all of them, and counting them would put back the
bias the cross-written sets remove.

### Remaining bias

Three biases remain:

- The gold check keeps only tests that the landed tree passes, and the
  landed tree is mostly Claude's work, shaped by later owner rulings.
  The check therefore still selects for Claude's behavior. The report
  gives survival rates by author.
- Most task files were written by Claude coordinators, although Codex
  reviewed each one.
- Independently written tests can share blind spots (Knight and
  Leveson, 1986).

## 4. Isolation and design

### Isolation

Today, tl's Codex editing profile grants read access to the whole
filesystem (Codex's check, 2026-12-16). The panel therefore needs a
prerequisite tl task, landed before the freeze, that provides the
following for every test-writing and implementation run:

- an operating-system-enforced read and write allowlist that contains
  only a fresh `git archive` export of the starting commit, placed at a
  path unrelated to the target;
- a clean home directory for each client, holding only what
  authentication needs, with no memory, skills, or project instructions;
- network access, web search, retrieval, and connectors disabled.

One end-to-end probe per client must then cover both test writing and
implementing. It must show that the history, the target, the state and
runs directories, and the other phase's files are all unreadable.

Before any test writing, a script audits each export for answers: plan
or review files for the task, its tranche name, and content matching
landed files. Any hit is logged and removed, or the task is dropped.
All tests are hashed into the freeze before the first implementation
run, and they enter a result tree only in the scorer.

### Design

The measured unit is the implementer's first attempt, with no review or
correction, as in the live arm's first-attempt rule
(`wave-1/scoring.md`). The two arms are the owner's frozen
configurations: Claude `claude-opus-5-5` at default effort and Codex
`gpt-6.2-sol` at medium. Seeded coins set which client writes tests
first for each task and which arm implements first. Both arms of a task
run on the same day, so drift in providers, quotas, or machine load
falls on both alike.

The panel is a separately capped wave restricted to tasks that landed
after both models' resolved cutoffs. A future model is compared only on
tasks after its own cutoff, in a new capped wave.

## 5. Failure-cause analysis

Each failed set result gets one primary cause code from a codebook
frozen before scoring. Two blind coders, Claude and Codex, code each
failure independently. Each sees the task file, the failing output, and
the attempt's diff, with client names and formatting stripped. Each
coder also records which client it guesses made the attempt (protocol
item 7). Agreement is reported as Krippendorff's alpha. A split is
reported under both codes.

Draft codebook, each code with a frozen example drawn from the cohort's
review findings before freezing:

| Code | Meaning |
|---|---|
| type | does not compile or type-check |
| spec | misreads a requirement the task file states |
| idiom | breaks a target convention the checks enforce (house style, lint, budgets) |
| port | the code does not match the Lean result it ports |
| partial | the attempt is incomplete or not committed |
| regression | breaks an existing check |
| environment | tooling or timeout failure not caused by the code |
| other | none of the above, with a note |

The report turns codes into hypotheses, each with an ID, a statement,
the cases supporting it, and a status. An example: "H1, Codex fails
fewer PureScript tasks on type errors (waxwing T3, pinnule T7); open."
A later wave preregisters a hypothesis and confirms or drops it. The
codebook changes only between waves.

## 6. Analysis (preregistered)

Let dᵢ be Codex's task score minus Claude's, in [−1, 1]. The strata are
the three families. The weights are frozen at the allocated shares
(9/20, 9/20, 2/20).

1. Primary summary. The stratified mean D̄ comes with a stratified
   bounded-mean interval. Each stratum gets a betting interval for a
   bounded mean (Waudby-Smith and Ramdas, 2024) at α = 0.05/3, and the
   stratum endpoints are combined with the frozen weights. The
   interval assumes neither exchangeability nor normality.
2. Equivalence. The matching two one-sided tests use the same
   construction at α = 0.05 each, with a margin of ±15 points
   (Schuirmann, 1987). The margin follows protocol item 10.
3. Missing scores. Bounds are reported with each missing score set
   unfavorably to each client in turn.
4. Strata. For each target and family, the report gives each client's
   pass counts on each author's set, with Clopper-Pearson intervals, and
   the paired discordant counts. All are descriptive.
5. Cost. The cost result is the geometric mean of per-task Codex-to-Claude
   ratios, with a 95 percent t interval on the log ratios that is valid
   only under approximate normality. That condition is checked and
   reported. A sign test is the sensitivity check. Aggregate cost and
   subscription quota are reported separately.

These figures illustrate single-set power and are not conservative
bounds. In the illustration, 30 percent of tasks are discordant and the
clients are equal.

| Quantity | 20 tasks | Source |
|---|---|---|
| Hoeffding half-width, one stratum | ±0.61 | arithmetic |
| Betting half-width, one stratum | about ±0.37 | my simulation |
| Betting half-width, a 9-task stratum at α/3 | about ±0.65 | my simulation |
| Exact McNemar power, 15-point lead | 0.10 | enumeration, reproduced by Codex |
| Exact McNemar power, 30-point lead | 0.45 | enumeration, reproduced by Codex |
| Known-variance TOST half-width | 0.20 | arithmetic |

With a margin of ±15, TOST cannot succeed at 20 tasks, and the
known-variance case still needs about 74 tasks for power near 0.5.

An exact Clopper-Pearson interval for a single stratum shows the scale.
Five of nine gives 0.21 to 0.86, and two of two gives 0.16 to 1.

On cost, if the within-task standard deviation of the log ratio is 0.5,
a ratio of about 1.4 is detectable at 20 tasks. At 0.8, about 1.7 is.
That standard deviation is unknown, and the panel reports it.

The panel is therefore a source of cases and cost ratios. It is not a
ranking.

## 7. Per-target synthesis

| Target | Seeded review panel | Live arm (amendment 1) | Implementation panel |
|---|---|---|---|
| tarlatan | yes | yes | 5 tasks |
| pinnule | yes | yes | 5 tasks |
| waxwing | yes | yes | 4 tasks |
| durable-effect | yes | yes | 4 tasks |
| fourth-out | none (its one cohort session is unconverged) | yes, the only source | none (no finished cohort tasks) |
| heald | excluded (`study.json`) | yes | 2 Lean-port tasks, if checks run offline |
| skills | excluded | excluded | excluded |

The live arm records the target of every draw and stays descriptive
(amendment 1, item 12). The protocol's basis for a reviewer
recommendation is unchanged: the paired whole-tree yield on ordinary
work. For each target, the synthesis sets the three sources side by
side and lists the hypotheses each source supports. The report says
where only one source speaks, as it does for Fourth Out until a later
wave adds tasks there.

## 8. Cost and machine load

### Per run

The figures below come from `cohort-labeled.json`, the 74 non-Heald
candidates. Claude figures are Claude Code's `costUSD` for
`claude-opus-5-5`.

| Per run | Median | IQR | Mean |
|---|---:|---:|---:|
| Claude first implementation, $ | 14.34 | 6.70–25.16 | 18.71 |
| Claude first implementation, minutes | 34 | 18–60 | 44 |
| Claude correction (proxy for test writing), $ | 2.17 | 0.86–4.85 | 3.85 |
| Claude correction, minutes | 7.6 | 3.0–17.2 | 15.9 |

The cohort has one Codex implementation, issue-9 on `gpt-6.2-sol`:

- 15.0 million input tokens, of which 14.8 million were cached;
- 44,000 output tokens;
- 18 minutes.

Codex prices that run at about $2.32 at standard short-context rates,
which implies about $0.10 per million cached input tokens. I did not
check OpenAI's price page. Its two issue-9 corrections, priced the same
way, come to about $0.30 and $0.26.

The freeze reprices both clients from disjoint token buckets at frozen
standard rates and context tiers:

- Claude: input, cache writes by duration, cache reads, and output;
- Codex: uncached input, cached input, and output.

Runs with incomplete telemetry are priced as unknown, not zero.

### Estimate for 20 tasks

| Item | Runs | Serial time | Cost |
|---|---:|---:|---|
| Sandbox probes | 4 (two phases per client) | about 2 h | small |
| Test writing | 40 | 5–11 h | Claude $43–77; Codex about $6 |
| Implementation | 40 | 23–29 h | Claude $287–374; Codex about $46 |
| Screen and cause coding | small judge calls | under 2 h | to be capped at freeze |
| Gold and scoring checks | about 60 full checks and 240 targeted runs | not measured; at most 30–60 min per full check | none |

Model runs come to about 32–44 hours. Claude's spend is about $330–450
at `costUSD`, and Codex's is about $50.

The Codex figures scale up one implementation and two corrections, so
they are placeholders until the panel's own telemetry exists. The test
writing figures assume a test-writing run costs about as much as a
correction. Full checks may add up to 30–60 hours in the worst case.

### Machine load

The Mac has 16 GB of memory and 10 cores and is shared by up to five
projects. Runs and checks go one at a time, under `study.json`'s
`resourceLimits`, only in windows the owner approves, within the
wave's caps.

## 9. Governance

This proposal would become protocol amendment 2. Claude drafts it, and
Codex signs it before anyone builds anything. The build follows the
step 2 plan's reciprocity:

- One expert writes the builder, the audit, the gold check, and the
  screen.
- The other writes the scorer and the analysis.
- Each checks the other's work on synthetic fixtures (Round 2 E).

The coordinator makes two freeze commits, each hashing its own items.

The first comes before any test writing:

- the eligible list, the allocation, and the enrollment;
- the codebook;
- the sandbox profile and the probe results.

The second comes before any implementation:

- the starting trees;
- both test sets and the published exclusions;
- the screened landed tests;
- the check commands;
- the seed, the models, the cutoffs, and the price table;
- the analysis script.

Amendment 1 stays as it is, and the live arm stays descriptive. Arms run
only under the owner's caps and machine windows.

### Owner's step before the first freeze: training settings

The owner has not checked whether his Claude and ChatGPT accounts allow
training on his sessions. He checks both, and the coordinator records
the answers in the first freeze. If training is on for one provider,
that provider's later models may have seen these tasks and the panel's
own runs, which would bias every later comparison toward it. The owner
can turn training off before any panel run, or restrict later waves to
tasks dated after both providers' cutoffs. That restriction shrinks the
panel.

## 10. Prior art

| Component | Source | Fidelity |
|---|---|---|
| Task, starting commit, hidden fail-to-pass and pass-to-pass tests | SWE-bench (Jimenez et al., ICLR 2024) | faithful |
| Screening tests against the task text | SWE-bench Verified (OpenAI, 2024), human annotators | adapted: two blind models |
| Test authors independent of the developer | independent verification and validation (IEEE 1012) | faithful in idea |
| Shared blind spots of independent authors | Knight and Leveson (1986) | the reason results are split by author |
| Counting only tasks after a model's cutoff | LiveCodeBench (Jain et al., 2024); SWE-rebench (Badertdinov et al., 2025) | faithful in idea |
| Bounded-mean betting interval | Waudby-Smith and Ramdas, JRSS B (2024) | faithful per stratum; Bonferroni combination across strata |
| Hoeffding bound, for illustration | Hoeffding (1963) | faithful |
| Two one-sided tests | Schuirmann (1987) | faithful |
| Exact McNemar, Clopper-Pearson | McNemar (1947); Clopper and Pearson (1934) | faithful |
| Sign test | Dixon and Mood (1946) | faithful |
| Codebook-based qualitative coding | MacQueen et al., "Codebook development for team-based qualitative analysis" (1998) | faithful |
| Agreement between coders | Krippendorff, *Content Analysis* (2004) | faithful |
| Model coders, model test authors, equal set weights, gold check keyed to the landed tree, export audit, stage-1 filter | none | invented |

## Owner decisions (2026-12-16)

1. Purpose: to explain client differences by target and kind of work,
   for the owner to decide roles and subscriptions. No result triggers
   a change. Model upgrades are secondary.
2. Test-authorship bias: designed out with cross-written tests scored
   per author's set, weighted equally, with results reported by author.
3. Unit: implement-only, first attempt. There is no full-loop arm.
4. Sandbox: an end-to-end probe per client. Codex's objection 4 makes
   the sandbox a prerequisite tl task.
5. Timing: amendment 2, gold checks, and the sandbox task now. Arms run
   after 2027-01-10.
6. Training settings: not yet checked. The check is a named step for
   the owner before the first freeze.
7. Analysis: the preregistered procedure in section 6 replaces the
   earlier decision rule. The panel is advisory.
8. Models: Claude `claude-opus-5-5` at default effort and Codex
   `gpt-6.2-sol` at medium. The owner chose Sol over `gpt-6.3-astra`,
   whose API list price is four times Sol's per token ($8 and $40 per
   million input and output tokens, against Sol's $2 and $10).
9. Cost unit: each model's API list price, frozen before the runs. Raw
   tokens, wall-clock time, and quota readings are reported beside it.
10. Panel size: 20 tasks, allocated by language family (section 2).

## Open questions

1. Heald stratum. Recommend keeping the two Lean-port tasks if Heald's
   checks run offline and both pass the gold check, and otherwise
   reporting the stratum as empty and leaving Lean ports to the live
   arm.
2. Summary weights. Recommend the allocated shares (9, 9, and 2 of 20).
   The alternative is equal weight per family, which would make the two
   Lean tasks count as much as nine others.
