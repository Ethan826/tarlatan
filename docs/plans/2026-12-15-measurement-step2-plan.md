# Measurement step 2: seeded panel, scripts and fixtures (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-plan-execution or inline-plan-execution to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build, test and freeze everything the study needs before its
first launch: the seeded-defect panel (20 trees, one mutant each, each
with a verified witness), the packet preparer, the matcher, the evidence
ledger, enrollment and assignment, the analysis, and the panel runner,
with each expert's synthetic fixtures run against the other's scripts.

**Architecture:** One local git repository at
`~/Desktop/tarlatan-runs/measurement/` (never pushed; a commit plus a
hash manifest is the freeze). Plain Python 3 scripts, standard library
only, each a small module with a `main` and `unittest` tests. Scripts
read the step-1 cohort (`cohort/cohort-labeled.json`) and the targets'
git object stores read-only; every model launch goes through one runner
with a cap.

**Tech Stack:** Python 3 (stdlib, `fractions` for exact arithmetic),
`unittest`, git plumbing (`archive`, `cat-file`, `diff-tree`), Claude
Code (`claude -p`, pinned binary) and Codex (`codex exec --ephemeral`
from `~/.codex`, stdin `< /dev/null`).

**Spec:** `docs/plans/2026-12-14-measurement/protocol.md` (round 2 items
A to E replace the first A to E; Codex's 13 corrections amend items 1 to
12). Read both pre-registrations for the bias lists.

## Global Constraints

- One mutant per tree; its witness passes on the original and fails on
  the mutant (protocol A).
- Candidate pool, eligibility, sampling seed and matcher frozen before
  any study launch (protocol A).
- Reports matched by requirement, trigger and observed failure, by the
  same rules for both clients; ambiguous matches bounded both ways (A).
- Seeded panel cap: about 40 reviews per model release (owner,
  2026-12-14). Paired ordinary-work reviews: at most 32 launches, 16 per
  client; failed launches count (owner; correction 13).
- Natural findings: confirmed only by replay on the exact tree showing a
  violation of a frozen, in-scope requirement; refuted only by decisive
  evidence; otherwise unresolved (B).
- Packets prepared by a frozen script: source-blind claim IDs, client
  names, formatting and severity stripped; the identity key sealed until
  the ledger locks (B, item 7).
- Owner spot checks: a random 10% of verdicts, at most 30 minutes a
  week; more than one in ten sampled verdicts overturned reports
  verification as unreliable (B).
- Decision rule: Codex-minus-Claude lead of at least 15 percentage
  points on paired ordinary-work whole-tree yield, interval excluding
  zero, direction surviving leave-one-target-out and unfavorable scoring
  of unresolved claims; more than one extra refuted claim per four
  launches leaves the operational preference open (item 10, A,
  correction 7 and 9).
- Cutoff 2027-01-10 23:59 America/New_York; at six pairs or any
  shortfall, report checkpoint mix, paired counts, intervals, unresolved
  bounds and reasons for missing slots (D).
- Reciprocal check: each expert checks the other's enrollment rules,
  matcher and analysis on synthetic fixtures with known answers; scripts
  and fixtures frozen before launch (E).
- Neither expert sees the identity key, settles a disputed case or
  supplies a scored verdict (item 12).
- Strict input (owner rule): malformed or ambiguous agent output is
  refused with its raw text kept, never repaired by guesswork.
- Codex never runs from `tarlatan-state/codex-home`; Claude launches use
  the pinned binary at `~/.config/tarlatan/bin/claude` and pass an
  explicit `--model`.

## Decisions this plan makes (for the owner's review)

1. **Seeded trees.** A tree is the last whole-tree reviewed tree of a
   finished session in the cohort, diffed against that review's
   comparison base. Pool: finished sessions on targets whose code is
   TypeScript, JavaScript or PureScript (tarlatan, pinnule, waxwing,
   durable-effect, skills, fourth-out), whose tree object still exists
   and whose frozen test command passes on that tree on this machine.
2. **Mutants are surviving mutants on changed lines.** Operators apply
   only to production lines the slice changed. A mutant is eligible
   only if the target's frozen test command still passes on it (the
   suite misses it, so the reviewed tree is green, as a real gate tree
   is) and a held-out witness test passes on the original and fails on
   the mutant, each run twice. This follows the code-review use of
   mutants at Google (Petrović and Ivanković 2018) and avoids deleting
   tests from the tree.
3. **Witness authors alternate.** The witness is never shown to a
   reviewer; it only proves the mutant changes behavior. Which model
   writes it alternates by the seeded order, so neither writes all of
   them.
4. **Matcher in two stages.** Stage 1 (mechanical): a claim is a
   candidate only if it names the mutated file and a line inside the
   enclosing declaration, or names that declaration. Stage 2: Claude and
   Codex each judge, blind to the reviewer, whether the claim states the
   mutant's requirement, trigger and observed failure. Both yes: match;
   both no: no match; split: ambiguous, bounded both ways.
5. **Who writes what (owner-approved hybrid, 2026-12-15).** Codex
   writes the pool, mutator, packet preparer and runner (Tasks 1, 2, 4,
   10; the coordinator reads each diff and runs its tests) and
   enrollment, the ledger and the analysis (Tasks 6 to 8). The
   coordinator (Claude) writes the panel builder and the matcher (Tasks
   3 and 5) inline, with one focused Opus review. A Sonnet subagent that
   sees only the interfaces and the protocol writes Claude's fixtures;
   Codex writes fixtures against the matcher, packet preparer and panel
   eligibility without reading their code first. One Opus whole-branch
   review before the freeze. Reciprocity requires only that Codex not
   write the matcher and Claude not write enrollment or the analysis.
6. **Interval method.** Single proportions: Clopper-Pearson. Paired
   difference: the exact unconditional interval for the difference of
   paired proportions, by inverting the exact unconditional test
   (maximizing over the nuisance parameter). Fagerland, Lydersen and
   Laake (2014) review it among seven intervals as the only exact option
   for a difference; it is not among their three recommended, which do
   not guarantee coverage. Chosen because protocol item 9 asks for
   conservative exact intervals. The
   paired test: exact McNemar (binomial on discordant pairs).

Model launches outside the review caps: witness writing (at most 60
attempts) and stage-2 matching (two judgments per stage-1 candidate,
expected under 200 small calls). Neither touches a target.

## Provenance

- Diff-restricted mutation, surviving mutants as review targets:
  Petrović and Ivanković, "State of Mutation Testing at Google" (ICSE
  SEIP 2018). Adapted: one planted mutant per tree for a recall
  benchmark, under protocol A (owner-approved 2026-12-14).
- Mutation operators ROR, AOR, LCR, UOI and boolean-literal replacement:
  Offutt, Lee, Rothermel, Untch and Zapf, "An experimental determination
  of sufficient mutant operators" (TOSEM 1996). Faithful subset.
- Fault seeding for detection rates: Mills (1972). Faithful in idea.
- Clopper-Pearson interval (Biometrika 1934). Faithful.
- Exact McNemar test (McNemar 1947, exact binomial form). Faithful.
- Paired-difference interval: exact unconditional interval by test
  inversion, one of the seven intervals reviewed in Fagerland, Lydersen
  and Laake, "Recommended tests and confidence intervals for paired
  binomial proportions" (Statistics in Medicine 2014), not one of their
  three recommendations. Faithful to the method; checked against an
  independent brute-force inversion (Codex) and Claude's grid oracle.
- Permuted blocks of two: Schulz and Grimes, "Generation of allocation
  sequences in randomised trials" (Lancet 2002). Faithful.
- Randomization inference for live assignments: Fisher's exact
  randomization test over the realized block assignments. Faithful.
- Source-blind IDs: HMAC-SHA256 (RFC 2104) over claim text with a
  sealed key. Faithful.
- Matcher stage 2 (two-model agreement, split is ambiguous): invented
  for this study. Approval: protocol round 2 (A: same rules both
  clients, ambiguous bounded; C: conclude only where executable
  interpretations agree), owner-approved 2026-12-14. Evidence: the
  reciprocal fixtures in Task 9.

## Review Focus

1. Reviewer output that does not parse (missing fields, two findings
   files, prose only): refused, raw text kept, launch scored unusable.
   Pinned in Task 4.
2. A slice that renames or moves the mutated file, or changes the same
   line in two hunks: stage 1 uses the post-slice path and the
   enclosing declaration's line span. Pinned in Tasks 2 and 5.
3. A flaky suite or witness: two runs each way; any disagreement
   rejects the candidate with reason `flaky`. Pinned in Task 3.
4. A claim that names the mutated function but a different defect:
   stage 2 must say no; a fixture covers it. Pinned in Tasks 5 and 9.
5. A target whose test command cannot run here (missing toolchain,
   network): the session is excluded with reason `check-unrunnable`
   and listed. Pinned in Task 3.

---

### Task 1: Repository, frozen config and the pool

**Files:**
- Create: `measurement/study.json`, `measurement/scripts/common.py`,
  `measurement/scripts/pool.py`, `measurement/tests/test_pool.py`,
  `measurement/README.md`

**Interfaces:**
- Produces: `load_study() -> dict`; `sha256_file(path) -> str`;
  `pool.build_pool(cohort: dict, study: dict) -> list[PoolEntry]`,
  where `PoolEntry = {sessionId, target, repoGitDir, reviewedTree,
  comparisonBaseTree, changedFiles: list[str], exclusion: str | None}`,
  sorted by `(target, sessionId)`.

- [ ] Step 1: `git -C ~/Desktop/tarlatan-runs/measurement init`; ignore
  `sealed/` and `scratch/`.
- [ ] Step 2: write `study.json`: `seed` (from 32 random bytes, recorded
  once), `panelTrees: 20`, `candidatesPerTree: 5`, `witnessAttempts:
  60`, `panelReviewCap: 40`, `pairedReviewCap: 32`, `cutoff:
  "2027-01-10T23:59:00-05:00"`, `extensions: [".ts", ".tsx", ".js",
  ".mjs", ".purs"]`, and per target `testCommand` (the test part of
  `~/.config/tarlatan/check-<target>.sh`, copied verbatim) and
  `testTimeoutSeconds`.
- [ ] Step 3: failing tests: a finished session with a present tree is
  included; abandoned, open, unconverged and interrupted sessions are
  excluded with reason `not-finished`; a missing tree gives
  `tree-missing`; a session whose changed files have none of the
  extensions gives `no-supported-code`; test files (paths matching the
  target's test globs in `study.json`) are not production files.
- [ ] Step 4: implement `build_pool`; the reviewed tree is the last
  `whole`-scope review on the active line with `usableReview` true.
- [ ] Step 5: run on the real cohort; write `panel/pool.json` with every
  exclusion and its reason. Commit.

### Task 2: Mutator

**Files:**
- Create: `measurement/scripts/lex.py`, `measurement/scripts/mutate.py`,
  `measurement/tests/test_mutate.py`

**Interfaces:**
- Produces: `changed_lines(gitdir, base_tree, tree, path) -> set[int]`;
  `mutants(source: str, language: str, lines: set[int]) ->
  list[Mutant]`, `Mutant = {operator, line, column, original,
  replacement, enclosingDecl: {name, startLine, endLine}}`, in source
  order.

- [ ] Step 1: failing tests: operators never fire inside strings,
  template literals, line or block comments (TypeScript and PureScript
  comment syntax both); `a < b` yields `<=`, `>`; `&&` yields `||`;
  `true` yields `false`; `!x` yields `x`; `+` in arithmetic yields `-`
  but string concatenation in PureScript (`<>`) is untouched; no mutant
  outside `lines`; the enclosing declaration of a line inside a
  function is that function, for a TypeScript `const f = (...) =>` and
  a PureScript top-level binding.
- [ ] Step 2: implement a minimal lexer per language (strings,
  comments, identifiers, operators) and the operator table above.
- [ ] Step 3: run tests; commit.

### Task 3: Panel builder and witnesses

**Files:**
- Create: `measurement/scripts/panel.py`,
  `measurement/scripts/launch.py`, `measurement/tests/test_panel.py`,
  `measurement/prompts/witness.md`

**Interfaces:**
- Consumes: `build_pool`, `mutants`, `changed_lines`.
- Produces: `launch.run(client: "claude" | "codex", prompt: str,
  cwd: str, sandbox: "read-only" | "workspace-write", out_dir: str) ->
  LaunchRecord` (exit code, raw output path, model, client version,
  timing; counts against a named cap in `ledger/caps.json`, refusing
  past it); `panel/panel.json`: 20 entries `{treeId, sessionId, target,
  mutant, mutantTreeDir, witnessPath, witnessAuthor, runs}` plus every
  rejected candidate with reason (`original-fails`, `killed-by-suite`,
  `witness-passes-on-mutant`, `witness-fails-on-original`, `flaky`,
  `check-unrunnable`, `witness-attempts-exhausted`).

- [ ] Step 1: failing tests (with a fake target repo and fake test
  command): sampling order is a pure function of seed and pool; a
  mutant killed by the suite is rejected; a witness that fails once in
  two runs is rejected `flaky`; at most one mutant per tree and one
  tree per session; the builder stops at `panelTrees` and records why
  each skipped session was skipped.
- [ ] Step 2: implement. Materialize trees with `git archive <tree>`
  into `scratch/`; run the frozen test command; witness authors
  alternate by sampled index (even Claude, odd Codex); the witness
  prompt gives the original and mutated hunks and the enclosing
  declaration and asks for one test file that passes on the original
  and fails on the mutant; the witness lives outside the reviewed tree.
- [ ] Step 3: run the builder for real (long; under `caffeinate -i`, in
  the background); commit `panel.json` and witnesses; mutant trees stay
  as `git archive` recipes plus a patch, so they can be rebuilt.

### Task 4: Packet preparer

**Files:**
- Create: `measurement/scripts/packet.py`,
  `measurement/tests/test_packet.py`

**Interfaces:**
- Produces: `parse_findings(raw: str) -> Ok[list[Finding]] |
  Refused[reason, raw]` using tarlatan's findings format (the same
  parser rules as the release, re-implemented and tested against
  recorded findings files); `prepare(launches: list[LaunchRecord],
  key: bytes) -> Packet` with claims `{claimId, file, lines, text}`,
  where `claimId = HMAC(key, launchId + index)[:12]`, severity dropped,
  client names (`claude`, `codex`, `Claude Code`, `Codex`, model ids)
  replaced by `[reviewer]`, Markdown emphasis and headings removed, and
  claims shuffled by seed; the key map written only to `sealed/`.

- [ ] Step 1: failing tests: ten recorded findings files from
  `tarlatan-state` parse; a file with prose only is refused with raw
  kept; no client name survives (property over the name list); two
  packets from the same inputs and seed are identical; severity words
  in the label field are gone.
- [ ] Step 2: implement; run; commit.

### Task 5: Matcher

**Files:**
- Create: `measurement/scripts/match.py`,
  `measurement/prompts/match.md`, `measurement/tests/test_match.py`

**Interfaces:**
- Consumes: `Packet` claims; `panel.json` mutants; `launch.run`.
- Produces: `stage1(claim, mutant) -> bool`; `stage2(claim, mutant) ->
  "match" | "no-match" | "ambiguous"` (both judges asked, each answer
  parsed strictly; an unparseable answer counts as split);
  `score_panel(packets, panel) -> list[{treeId, launchId, found: "yes" |
  "no" | "ambiguous"}]` (a review finds the mutant if any claim matches;
  ambiguous if none matches and one is ambiguous).

- [ ] Step 1: failing tests (judges stubbed): a claim on another file
  never reaches stage 2; a claim naming the enclosing declaration but
  not the line reaches stage 2; split judges give ambiguous; one match
  among many claims gives yes.
- [ ] Step 2: write the judge prompt: the mutant as original and
  replacement lines with the witness's failure output, the claim text,
  and the question "does the claim describe this requirement, this
  trigger and this failure", answer `MATCH` or `NO-MATCH` on the last
  line.
- [ ] Step 3: implement; run; commit.

### Task 6: Enrollment and assignment (Codex writes)

**Files:**
- Create: `measurement/scripts/enroll.py`,
  `measurement/tests/test_enroll.py`

**Interfaces:**
- Produces: `checkpoint_slots(n=12) -> list["before-first" |
  "after-correction" | "gate-owed"]` (fixed rotation, four each);
  `review_order(snapshotId, seed) -> ["claude","codex"] | ["codex",
  "claude"]`; `blocks(family, wave, seed) -> iterator of "claude" |
  "codex"` (permuted blocks of two, concealed: the sequence is written
  to `sealed/` and revealed one assignment at a time by
  `next_assignment(role, family, wave)`, which appends to a log);
  `eligible(session) -> bool | reason` per items 5 and correction 5.

- [ ] Step 1: tests: each block of two holds one of each client; the
  rotation is fixed; revealing an assignment never reveals the next;
  implementer and corrector sequences are independent; the log is
  append-only (rewriting a line is detected by a hash chain).
- [ ] Step 2: implement; run; commit.

### Task 7: Evidence ledger (Codex writes)

**Files:**
- Create: `measurement/scripts/ledger.py`,
  `measurement/tests/test_ledger.py`

**Interfaces:**
- Consumes: `Packet`; `launch.run` for witnesses.
- Produces: `register_witness(claimId, script, author)`;
  `replay(claimId, tree) -> {exit, output, digest}`; `verdict(claim) ->
  "confirmed" | "refuted" | "unresolved"` by protocol B; `queue(budget,
  seed)` (client-blind order past the budget); `lock() -> digest`
  (refuses any write after); `spot_check_sample(seed) -> list[claimId]`
  (10%, at least one); `reliability(overturned, sampled) -> "reliable"
  | "unreliable"` (unreliable when overturned / sampled > 0.1).

- [ ] Step 1: tests per verdict rule, including: a witness that fails on
  the exact tree for an out-of-remit requirement is recorded apart, not
  confirmed; a claim with no witness stays unresolved; writes after
  lock are refused; the spot-check sample is a pure function of seed.
- [ ] Step 2: implement; run; commit.

### Task 8: Analysis (Codex writes)

**Files:**
- Create: `measurement/scripts/analyze.py`,
  `measurement/tests/test_analyze.py`

**Interfaces:**
- Consumes: `score_panel` output, ledger verdicts, enrollment log.
- Produces: `paired_counts(rows) -> {both, codexOnly, claudeOnly,
  neither}`; `clopper_pearson(k, n, alpha=0.05)`;
  `paired_difference_interval(both, codexOnly, claudeOnly, neither,
  alpha=0.05)`; `mcnemar_exact(b, c)`; `leave_one_target_out(rows)`;
  `bounds(rows)` (unresolved scored for, then against, each client);
  `decision(rows) -> "codex" | "claude" | "open"` with reasons;
  `randomization_test(assignments, outcomes)`; `report(...) ->
  markdown` including the shortfall section.

- [ ] Step 1: tests: Clopper-Pearson matches published values (0 of 10;
  5 of 10); the paired interval matches the worked example in
  Fagerland et al. 2014; a 15-point lead with an interval crossing zero
  gives open; a lead that flips when one target is dropped gives open;
  the refuted-claim guardrail fires at more than one extra refuted
  claim per four launches.
- [ ] Step 2: implement; run; commit.

### Task 9: Reciprocal check and freeze

**Files:**
- Create: `measurement/fixtures/claude/*` (against enroll, analyze,
  ledger), `measurement/fixtures/codex/*` (against match, packet,
  panel eligibility), `measurement/tests/test_fixtures.py`,
  `measurement/FREEZE.md`
- Modify: `docs/plans/2026-12-14-measurement/protocol.md` (a "Frozen"
  section naming the commit and manifest digest)

- [ ] Step 1: each expert, from the interfaces and the protocol only,
  writes fixtures with known answers for the other's scripts, at least
  ten per script, including the Review Focus cases; the matcher's
  fixtures use real judge calls (counted under the matcher cap).
- [ ] Step 2: run all fixtures; every failure is either a script defect
  (fixed by the script's author, fixtures rerun) or a fixture defect
  (argued in `FREEZE.md`, changed only if the other expert agrees).
- [ ] Step 3: write `FREEZE.md`: commit hash, SHA-256 of every script,
  prompt, fixture, `study.json`, `pool.json` and `panel.json`, and the
  seed. Commit; record the freeze in the protocol (tarlatan repo,
  `docs/plans/`), commit there.

### Task 10: Panel runner (built, not launched)

**Files:**
- Create: `measurement/scripts/run_panel.py`,
  `measurement/tests/test_run_panel.py`

**Interfaces:**
- Consumes: `panel.json`, `launch.run`, `enroll.review_order`.
- Produces: one whole-scope review per client per tree, in seeded
  order, from a fresh read-only checkout of the mutant tree, with the
  session's recorded whole-scope review brief (the worktree path
  rewritten; if the recorded briefs differ by client, the brief of the
  session's recorded gate client is used for both, and the difference
  logged); outputs hidden from every other launch.

- [ ] Step 1: tests with a stub client: the cap stops the 41st launch;
  a failed launch counts toward the cap and scores unusable; no launch
  sees another launch's output directory.
- [ ] Step 2: implement; run tests; commit as part of the freeze in
  Task 9 (Task 10 runs before Task 9's Step 3).

Launching the panel is step 3 of the study, after the freeze.
