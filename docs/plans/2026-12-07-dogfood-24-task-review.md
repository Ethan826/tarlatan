**Request changes before handing Dogfood-24 to the implementer.** The default schedule and format-5 event match the approved design. The task needs a clearer gate contract, a test that proves the recorded policy controls launches, and an explicit list of existing assertions affected by the format and CLI changes.

## 1. Sandbox and handoff

- **F1 — Make verification ownership explicit.** The implementation, vendored code skills, and test harness are in the worktree. The documented editing profile can run `bun run docs` and `bun run check` with prepared dependencies. The suite previously failed there with `spawn EPERM`. Ruling 11 says the coordinator runs it “after each step.” Specify a checkpoint where the coordinator runs each new-behavior test against the old code and returns its failing assertion before the fix, then runs the full suite after implementation and corrections. Existing-behavior guards may start green. For C8, provide a checked-in slice-1 log fixture or explicitly allow a fixture reconstructed from slice-1’s encoded event shapes. The coordinator runs `comments` and the doc sweep. Live client runs, landing, and push require separate owner authorization. [Task ruling 11](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:157) · [Sandbox run record](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-19-assisted-cycle-plan.md:2028) · [Authorization](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:19)
- **F2 — Assign the README humanizer pass.** `AGENTS.md` requires it, the vendored manifest lacks it, and this task has no include files. Dogfood-23 explicitly assigned the prose review to the coordinator. Carry that assignment forward and keep `bun run prose` in the implementer’s check. [Writing rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:184) · [Vendored manifest](/Users/ethan/Desktop/tarlatan-wt/dogfood/.claude/skills/VENDORED.json:5) · [Dogfood-23 ruling 15](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-dogfood-23-task.md:214)

This was a read-only review. `git status` returned a clean worktree with an Xcode cache warning, `couldn't create cache file ... (errno=Operation not permitted)`. I changed no files and ran no checks or tests.

## 2. Fidelity to the design and plan

- **F3 — Give gate identity and scheduling a clear dependency order.** Ruling 5 makes `nextReview` consult the standing gate. Ruling 6 then names `nextReview` as the source for the standing gate and close’s gate. The approved identity rule is the recorded `policy.review.gate` plus each attempt’s recorded client and scope. Compute the standing gate from those facts and the current line, then use it in `nextReview`. Close reads the same gate identity. The launch and departure checks use the scheduled choice. Resolve that choice from the same locked fold that admission uses. Today `reviewPlan` chooses the provider before `runAttempt` acquires the lock, so a second, unlocked policy read could make admission and launch disagree. [Task rulings 5–6](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:107) · [Gate identity](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:166) · [Plan construction](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review.ts:110) · [Locked fold](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt.ts:118)
- **F4 — Resolve the partial-overrule tree conflict.** Design rule 5 says a since-last re-review can include logged changes. `tl change` can run after a usable review, but the existing ordinary re-review compares the fresh snapshot with the reviewed tree and writes `ReviewChecked`. A partial overrule followed by a tree-changing `tl change` can therefore leave `next` offering a review that returns `TreeChanged`. The plan preserves the old re-review path and changes the snapshot rule for the owed gate. State which behavior Slice 2 should deliver. The design’s parenthetical reference to “rule 2” for `NoReviewOwed` is a separate typo. The five rules and the task both place it in rule 3. [Rules 2–5](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:248) · [Plan’s review rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-plan.md:139) · [Change eligibility](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-drift.ts:33) · [Snapshot rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-review.ts:35)
- **F5 — Specify what `status` and `next` show when scheduling and eligibility differ.** Rule 1 can name a first review before an implement has run, rule 5 can name a between review while correction is still required, and rule 3 can return `NoReviewOwed` while an optional whole-tree gate re-review is allowed. An unusable gate attempt can leave rule 4’s gate due while the command requires recovery. Keep the schedule, the executable command’s verdict, and the optional re-review choice distinct in the contract. Define when the text review line gets a client and scope, how the existing gate banner relates to that line during recovery, and what `next --json` exposes. The current JSON line contains a command and verdict, and the review candidate is flagless. [Task rulings 6 and 8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:118) · [Design’s recovery and re-review rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:264) · [Next JSON line](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/next.ts:116) · [Candidate list](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/next.ts:97)
- **F6 — Complete the documentation deliverables.** The plan requires a line in the roadmap’s MCP facade and plugin row. Add it to step 4. Document that a successful **new session open** now raises a log below 5 to 5 in its open batch. The carried format sentence still applies when a legacy session’s review writes `ReviewScoped` to an older log. The upgrade note should say the new default applies to newly opened sessions. [Slice 2 guidance](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-plan.md:244) · [Roadmap row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:319) · [Open event ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:79) · [Version raise rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/log-format.ts:86)

## 3. Test counterexamples

The rows follow the task’s test table. [Test table](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:164)

| Fact | Does the counterexample distinguish it? |
|---|---|
| Generated `nextReview` | **Yes for the three named mutations, given distinguishing inputs.** Require a policy where `between` and `gate` differ for F3. Build the reference from model ancestry and outcomes, independent of production gate and last-review helpers. Require witnessed prefixes for partial overrules, no findings, an unusable gate before and after recovery, and a backed-up passing gate. Generating those events alone does not prove they affect the answer. [Design claims C6–C8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:488) |
| Plain map | **Yes for scope, no for a hard-coded Codex expansion.** Add `plainMap(claude)`. Under schedule-following plain-map lines, rule 4 is unreachable. To exercise rule 4’s identical client and scope, use a passing departure with no standing gate. [Design rule summary](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:268) |
| Default Program flow | **Yes for premature close, no for every launch detail.** Assert the actual client in `Intended`, exact `ReviewScoped.sinceTree`, the prior reviewed tree in the brief, and no `ClientChosen` at the Claude step. Define “flagless” as selection flags omitted. Keep attestation and the existing Codex waiver in the fixture. [Scope event contract](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:235) · [Codex waiver](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:41) |
| F3 after all-overruled review | **Yes.** Assert the next actual launch is Claude since-last after the usable correction. That catches a Program path that launches the gate even when the pure scheduler is correct. [Design F3](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:523) |
| C8 legacy replay | **Yes if the flagless check follows a correction.** The first review and the default gate both name Codex whole. Check the original `ClientChosen.scheduled` and recorded scope when replaying the log so a reader that recalculates historical choices also fails. [Design C8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:492) |
| `PolicyRecorded` | **Yes for per-field sources.** Assert the resolved values too, with an explicit input equal to its default and still attributed to its source. Check the real SQLite header after opening below 5. `formatNeeded === 5` alone can pass while persistence is miswired. [Open batch](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/session-open.ts:171) · [Header behavior](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/log-format.ts:93) |
| Configuration | **Yes for silent acceptance, incomplete for strictness.** Test unknown keys inside `clients` and `clients.review`, and Codex in both editing roles. Ruling 3 gives an exact editing-profile message. For the other errors, specify the expected tag and conflicting keys or field path, or supply exact wording. [Task ruling 3](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:87) · [Strict decoder](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/tarlatan-config.ts:204) |
| Open flags | **Weak for swallowing a flag.** `--reviewer --task` also fails if `--task` is swallowed and later rejected as a client or reported missing. Supply valid required fields and check the missing-value diagnostic at the offending flag. Also cover `--reviewer` alone overriding a configured since-last scope to whole, and all three reviewer conflicts. [Shared flag reader](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli-flags.ts:122) |
| Editing `--client` | **Yes if it reaches Program and checks effects.** For both roles assert the typed refusal before settle, snapshot, grant, or launch, and prove the armed waiver and log are identical. Exercise valid `--reason` with explicit Claude and with no client, and check that successful explicit Claude writes no `ClientChosen`. [Attempt ordering](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt.ts:175) · [Waiver classification](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-refusals-gate.ts:73) |
| Departures | **Yes for the legacy schedule.** Add a scope-only departure and a client-only departure with a reason. Assert that the latter inherits since-last. An explicit client and scope together cannot catch a resolver that resets the omitted scope to whole. [Flag inheritance](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-gate.ts:69) |
| Status and next | **Yes for reading Codex’s pin.** Add Claude quota held → `allowed with --waive` and an unrelated non-quota hold → refused. Codex held → allowed would also pass if quota checks were skipped entirely. Include gate-due and no-review-due JSON, plus the optional gate re-review. [Hold semantics](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/holds.ts:62) · [Existing gate verdict tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-clients.test.ts:120) |
| Restore coverage | **Yes if the superseded usable review remains unwithdrawn and the trees are known and different.** A withdrawn fixture exercises an existing guard. Reuse the model’s ancestry from its position. Update the existing positive fixture, whose attempts are populated while its position stays empty. [Model ancestry](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/session-model-launch.ts:40) · [Coverage fixtures](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/session-model-tree-coverage.test.ts:48) |
| CLI | **Yes for the named unknown values.** Assert the resulting typed fields for valid parses and test `main` for exit status and empty stdout. A parser result alone cannot prove either output contract. Include unknown clients for the editing commands and their supported `--reason` syntax. [CLI parser dispatch](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:93) |

- **F7 — Prove the recorded policy drives the complete path.** The default Program example and the legacy fixture can both pass if Program hard-codes their schedules and treats all recorded policies alike. Open a session with a nondefault gate, such as Codex first and Claude gate. Change the valid configuration after opening. Assert the original policy and sources in `status`, Claude whole in `next` and launch, and `GateReviewOwed { gate: claude }` after a passing Codex review. Also exercise the optional whole-tree gate re-review under a schedule whose between scope is since-last. These cases distinguish recorded-policy wiring from the fixed-default, live-configuration, and legacy-gate variants. [Design G4](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:54) · [Optional re-review](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:289)
- **F8 — Strengthen the table with the distinguishing inputs above.** In particular, pin the historical choice in C8, isolate flag-as-value handling, exercise positive and negative provider quota cases, and seed actual model membership for restore coverage. The table’s current counterexamples leave those weaker implementations viable. [Task test table](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:168)

## 4. Existing tests and gates to name in the task

- **F9 — Log versions and exact output.** `session-open-task-batches.test.ts` asserts that an open leaves the log at 2. Preserve that historical case with a legacy seed and assert the new open raises it to 5. `production-status-versions.test.ts` expects the new open to produce log format 2 in the header and in status. `next.test.ts` compares whole golden files, including `after-implement.txt`’s `review: allowed`. Update affected goldens according to the agreed display contract. The CLI usage assertions pin the old implement and correct syntax and need the new options while retaining the `--follow` checks. [Open version assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/session-open-task-batches.test.ts:20) · [Production status versions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-status-versions.test.ts:120) · [Next golden comparison](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next.test.ts:58) · [Usage assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/facade/cli-follow.test.ts:179)
- **F10 — Vocabulary and configuration fixtures.** The vocabulary test imports its own `closedNames` list and asserts exactly 50 distinct lines. Name the independent manifest and raise the assertion to 53 alongside the three new must-fail lines. The full config equality test and the typed `SessionSettings` harness also need the chosen representation of absent client settings if the new decoded field is required. The restore model’s positive fixture needs an explicit current-line position as described above. [Independent vocabulary list](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/lint/fixture-expectations.ts:34) · [Exact count](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/lint/fixtures.test.ts:119) · [Configuration equality](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/tarlatan-config.test.ts:31) · [Harness settings](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/session-harness-git.ts:88)

## 5. Owner decisions

- **F4 requires a product ruling.** Decide whether a partial-overrule re-review can run on the logged current tree in this slice, or whether the existing `TreeChanged` refusal holds until a later slice. If it can run, pin both logged-change success and unlogged-drift refusal, and specify the `ReviewChecked` behavior. [Design rule 5](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:259) · [Existing batch rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review-prepared.ts:168)
- **F11 — Settle the remaining public output choices.** A legacy session has an effective policy and no recorded provenance. Decide whether `policySources` prints absence or inferred values, and pin that in a legacy status test. For F5, the coordinator can clarify existing verdict and quota semantics. Any intentional change to the published `next --json` shape or to gate-banner behavior during recovery should be an explicit owner choice. The roadmap places printed JSON on the compatibility surface. The default schedule, format 5, and Codex editing refusal are already settled. [Legacy fallback](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:100) · [Status ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:133) · [Compatibility surface](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:701)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Define the coordinator's pre-fix test checkpoint and full-suite verification, and specify an in-worktree source for the slice-1 replay fixture."
  },
  {
    "id": "F2",
    "severity": "minor",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Assign the unavailable README humanizer pass to the coordinator as dogfood-23 did."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Derive gate identity from the recorded policy and attempts before scheduling, and resolve the launch choice from the locked fold used for admission."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/features/command-rules-review.ts",
    "summary": "Resolve the conflict between design rule 5 allowing logged changes in a scoped re-review and the existing partial-overrule path requiring the reviewed tree."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Specify status and next behavior when a scheduled review is blocked or an optional gate re-review is allowed, including the text line and JSON contract."
  },
  {
    "id": "F6",
    "severity": "minor",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Include the plan's plugin roadmap update and document the format-5 upgrade at new session open as well as the legacy session review case."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Add a nondefault recorded gate tested through launch, next, status, and close after changing the configuration; cover the optional gate re-review."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Strengthen the test table with witnessed schedule branches, historical choice replay, independent CLI diagnostics, provider quota controls, and current-line restore fixtures."
  },
  {
    "id": "F9",
    "severity": "major",
    "file": "test/program/session-open-task-batches.test.ts",
    "summary": "List the existing log-header assertions, production status version assertions, next text goldens, and CLI usage assertions that need updates."
  },
  {
    "id": "F10",
    "severity": "minor",
    "file": "test/lint/fixtures.test.ts",
    "summary": "List the independent vocabulary manifest and exact 50-to-53 count, the decoded configuration equality and settings fixtures, and the positive restore fixture that needs a current-line position."
  },
  {
    "id": "F11",
    "severity": "minor",
    "file": "docs/plans/2026-12-07-dogfood-24-task.md",
    "summary": "Specify legacy policy provenance in status and obtain an owner ruling for any intended change to next JSON or gate-banner behavior during recovery."
  }
]
```