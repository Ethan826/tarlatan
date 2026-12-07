**Revise the task before handoff.** The main blockers are conflicting definitions of the accepted set, an unspecified restore boundary, and a Codex `retry` promise that requires a recovery change beyond classification.

## 1. Can the implementer work inside the sandbox?

Yes for source edits, fixtures, and test authoring once the task’s behavior is settled. The trimmed Codex stream is already checked in. The implementer can construct legacy and hand-built logs from checked-in event shapes and use the repository harness for real snapshots without launching either client. The coordinator should confirm that dependencies are prepared and `bun run docs` and `bun run check` are allowed in the launch configuration. Adding `rg` changes the profile rendered by the new code, so the current implementer still needs Read and explicit file paths. [Codex fixture](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/fixtures/clients/codex-usage-limit.jsonl:1) · [Event fixture](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/fixtures/events/encoded-events.json:193) · [Prior sandbox instructions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-dogfood-23-task.md:204) · [Search limitation](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:654)

**F1.** Assign the coordinator a checkpoint for test-first evidence, the full suite after implementation and corrections, the comment sweep, and the README humanizer pass. The suite previously failed in the editing sandbox with `spawn EPERM`. The humanizer is absent from the vendored skills. For base runs, require the intended assertion failure. A test that calls a new API can fail to load on base, so it needs an existing entry point or an explicit mutation run. The coordinator should also preserve the warning-free docs requirement. Live client runs, landing, and push require owner authorization; this review needs none of them. [Task verification](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:157) · [Sandbox run](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-19-assisted-cycle-plan.md:2028) · [Humanizer assignment](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-24-task.md:170) · [Checks and authorization](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:19)

I changed no files and ran no build or test suite. `git status --short` completed without reporting changes. Its helper emitted temporary-cache warnings, including “couldn't create cache file … (errno=Operation not permitted).”

## 2. Is the task faithful to the design and plan?

The three accepted-tree command checks, the deferred check gates, and the four dogfood-24 carryovers match their cited scope. Status is in the design and absent from Slice E’s plan. The following points need resolution. [Design gates and status](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:381) · [Slice E](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-plan.md:161) · [Carryovers](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:633)

- **F2. Accepted-set semantics.** The design and oracle use fixed-point closure. Ruling 1 uses one forward pass. For a hand-built log with `A → B` followed by `R → A`, closure accepts `B` and a forward pass excludes it. The input domain includes such logs. Use the approved definition or record an owner-approved change. Retain the selected review’s operation ID with its tree so a later review of the same tree cannot move the cutoff accidentally. `reviewedTreeOf` and `lastReviewOf` can select different reviews. [Task ruling 1](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:81) · [Design definition](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:343) · [Oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/model/shared-session-record-oracle.py:88) · [Review selection](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-line-reviewed.ts:17)
- **F3. Restore scope and event contract.** The design’s prose covers an attempt’s parent generally. The oracle applies the exception only after an unusable correction, and the proposed property asserts it only after an unusable attempt. Pin the behavior after a usable attempt and after the line has already moved past a superseded or withdrawn attempt. A held restore must continue using its recorded request. Ruling 4 also says `BackedUp` records the tree, but the existing `BackUpRequested` already records it and the fold reads it from there. Clarify that wording or specify a deliberate event and CLI encoding change. [Task ruling 4](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:104) · [Design restore rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:364) · [Oracle restore](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/model/shared-session-record-oracle.py:162) · [Held request](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/back-up.ts:19) · [Tree fold](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-current-tree.ts:176)
- **F4. `ReviewChecked` and output compatibility.** Finished close already appends `ReviewChecked`. Apply ruling 2 there too and test its exact payload. Specify what `changes` attests after an abandoned branch or a revert. The plan says earlier events retain their format, while the proposed variant needs format 5. Document the exception and verify what a reader that already knows format 5 does with the new field. Also pin whether `acceptedTrees` is public. Adding it directly to the encoded `OpenSession` schema would expose it in status alongside `postReviewChanges`. [Close batch](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/close-batch.ts:52) · [Plan format constraint](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-plan.md:39) · [Status encoding](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/session-state.ts:123) · [Compatibility policy](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:734)
- **F5. Patch rendering and refusal behavior.** Existing patches are stored as raw bytes and can contain invalid UTF-8. Define decoding or pointer behavior for those patches, and distinguish missing, changed, and unreadable files. The findings precedent distinguishes refusals from read failures, and a refusal can append `WaiverExpired` before batch I. The task’s unconditional “log unchanged” assertion needs a no-waiver setup or a specific waiver ruling. Update the corrector’s opening, which currently says the findings were made against the exact tree it is correcting. [Raw patch contract](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/README.md:41) · [Findings file behavior](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/findings-file.ts:33) · [Waiver expiry](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/waiver-expiry.ts:96) · [Corrector opening](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/brief-correct.test.ts:32)
- **F6. Codex recovery.** A finished `RateLimited` attempt, including Claude’s, reaches the unusable handoff. `retry` only admits an `Interrupted` state with one owner-ended incomplete attempt, and `StepRetried` ignores finished attempts. Classification alone cannot deliver ruling 11’s retry test. Preserve the existing back-up route or explicitly scope new retry semantics, including the line fold, accounting, and `next`. The shared classifier also serves task review, whose existing cutoff test expects `Unclassified`. [Retry admission](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-restore.ts:178) · [Retry fold](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-line.ts:145) · [Rate-limit route](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/rate-limited.ts:18) · [Task-review classifier](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-record.ts:153)
- **F7. Editing search.** Reuse the search instruction, but write editing-specific copy. The review text says “nothing in this session may write.” Ruling 10 also promises worktree-confined Bash reads. The cited sandbox settings specify filesystem write denials, and the worktree `Read` rule governs the Read tool. State the worktree search instruction and establish the Bash read boundary separately if it is a requirement. [Search copy](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/brief.ts:61) · [Sandbox and permissions](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-settings.ts:177)

## 3. Do the counterexamples distinguish each test fact?

| Test fact | Verdict and needed witness |
|---|---|
| Adversarial Program examples | Equality distinguishes the changed-tree successes. Back-up to the passing review already passes equality and guards against the draft that rejected restores. Use a standing gate or an explicit gate waiver for close. Make the correction example include an actual hand edit. [Design examples](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:567) · [Close gates](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-review.ts:110) |
| P6 real restore | Yes, with distinct reviewed, correction-start, and partial-work trees. Assert verified worktree contents, the folded tree, and the next correction’s start. [P6](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:456) |
| C9 property | Only if coverage requires distinguishable trees and positions. Require every target kind, the selected usable/unusable boundary, a non-parent of the same role, a missing start with a kept fallback, and a held rerun. Check that `next` and `noKeptBackUpTree` agree with the selected restore. [Target enumeration](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-line-targets.ts:17) · [Shared lookup](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/kept-trees.ts:76) |
| Generated accepted set | The listed mutations are distinguishable with required witnesses. Add reversed edges, a disconnected component, same-tree reviews with different IDs, back-up past a newer review, and another session’s events. [Oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/model/shared-session-record-oracle.py:81) · [Review selection](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-line-reviewed.ts:24) |
| C6 refusal | Yes against drift-only admission if every other prerequisite passes. Add the partial-overrule re-review branch and assert the exact refusal with no launch or append. Also retain a case where the snapshot is accepted but differs from the current tree, which must still refuse drift. [C6](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:529) · [Separate rules](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-matrix.ts:126) |
| `ReviewChecked` encoding | Yes if the extended event raises format 4 on its own. A real change or `ReviewScoped` can already raise the header and mask the bug. Preserve the old bytes and test the extended variant on all three writers. [Format classification](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/log-format.ts:67) · [Close writer](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/close-batch.ts:65) |
| Close after usable correction | `WrongState` already rejects close there, so the row does not isolate membership. Keep it as a state guard. Use C6 to kill drift-only admission and require an end tree distinct from the accepted trees when asserting `TreeChanged`. [Close state](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/session-phases.ts:89) |
| Briefs | A 401-line patch catches unconditional inlining. Add 400 with a trailing newline, empty and non-UTF-8 patches, no-change omission, exact ordered metadata, an earlier change excluded after review, and missing/read-error cases through Program. [Task input domain and brief rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:61) · [Brief rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:112) |
| Close and status JSON | One document only catches double printing. Assert exact fields and order, omit pre-review changes, and cover empty and legacy cases. Specify what status shows after back-up, and preserve the existing `report.changes` integrity history. [Status history test](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/facade/status-changes-facade.test.ts:151) |
| Carried F1 | The allowed `next` plus actual launch catches the current disagreement. Set `betweenScope` to `since-last` and assert its base, chosen scope, and diff. The owed-gate case already exists and is a regression guard. [Schedule rule 5](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-06-client-selection-design.md:259) · [Existing gate tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/review-gate-flow.test.ts:208) |
| Carried F2 and F3 | F2 catches parse-only coverage or a generic error missing the flag/value. F3 catches a projection that silently drops fields. Assert the literal encoded session before decoding through `ShownPolicy`. Both are coverage guards for existing behavior. [Current parse test](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/facade/cli-open-flags.test.ts:95) · [Current projection](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/recorded-policy.test.ts:59) |
| Rulings line | Assert the instruction to report unresolved rulings as findings and its absence in a whole review. Use a ruling unrelated to an overruled finding to catch instruction or input restricted to overrules. [Scoped ruling inputs](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/review-since.ts:74) |
| `rg` | Exact bare and argument permissions catch either missing entry. Check the content in both editing briefs. A heading-only assertion passes with the reviewer’s read-only wording. [Profile permission expansion](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-settings.ts:214) · [Reviewer wording](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/brief.ts:65) |
| Codex cutoff | The paired fixture permits an implementation that recognizes only one envelope. Test each envelope alone, ordinary errors and failures, clean completion, and existing malformed-stream and signal precedence. Exercise the approved recovery through Program and assert no new quota hold. [Decoder shapes](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/codex.ts:55) · [Classification precedence](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/step-outcome.ts:170) |

**F8.** Add these witnesses and label base-pass guards separately. In particular, the gate-after-change, equal-tree encoding, C6 refusal under equality, and the two CLI/policy coverage cases do not need to turn red on base.

## 4. Which existing tests and gates are missing from the impact list?

**F9.** The exact implement and correct brief expectations will change. The editing profile has separate literals for unconfigured checks, configured tests, and production launch. The shared Codex classifier changes the task-review cutoff expectation if applied globally. Preserve the task-review assertions about findings, draft, and handoff. [Implement brief](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/brief.test.ts:47) · [Correct brief](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/brief-correct.test.ts:62) · [Check settings](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/claude-settings-checks.test.ts:30) · [Test settings](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/claude-test-settings-fixtures.ts:113) · [Production profile](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-profile-fixtures.ts:57) · [Task-review cutoff](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/task-review-outcomes.test.ts:79)

Adding a second `ReviewChecked` row to the existing golden fixture breaks two exact cardinality gates and affects exhaustive format classification. Put the new variant in a dedicated golden fixture so the existing one-row-per-member checks stay intact. A required decoded Codex field also affects the two existing test constructors. Update the stale Slice E sentence in `docs/how-it-works.md` alongside F4’s plain-map sentence. [Encoding gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/domain/events-encoding.test.ts:58) · [Format gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/domain/store-version-format.test.ts:81) · [Codex helpers](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/step-outcome-fixtures.ts:39) · [Cutoff test constructor](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/usage-limit-cutoff.test.ts:40) · [Stale documentation](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/how-it-works.md:85)

## 5. What needs the owner’s decision?

- Confirm the public close and status shapes, Slice E’s ownership of status, and whether `acceptedTrees` is public. Approve any compatibility exception needed for a previously readable format-5 log. [Proposed outputs](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-dogfood-25-task.md:122) · [Compatibility policy](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:734)
- Rule on any departure from fixed-point closure, the attempts eligible for parent-start restoration, and any new `BackedUp` field. The coordinator can align the text with fixed-point closure and the existing request/result encoding without a new product decision. [Accepted set and restore](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-05-shared-session-record-design.md:343) · [Existing restore events](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/retry-events.ts:70)
- Decide whether finished Codex cutoffs gain `retry` and whether task reviews adopt the new classification. Decide whether a valid non-UTF-8 patch blocks a launch or gets a pointer, and whether a patch integrity refusal should follow existing waiver-expiry behavior. Existing recovery and waiver rules give the coordinator defaults for drafting, but changing them is user-visible. [Retry rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/command-rules-restore.ts:178) · [Task-review cutoff expectation](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/task-review-outcomes.test.ts:79) · [Raw patches](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/README.md:41) · [Waiver rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/waiver-expiry.ts:96)

```json
[
  {
    "id": "F1",
    "severity": "minor",
    "file": "docs/plans/2026-12-07-dogfood-25-task.md",
    "summary": "Assign the coordinator a test-first evidence checkpoint, base-run criteria, full suite reruns, and the README humanizer pass."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-25-task.md",
    "summary": "The proposed forward pass disagrees with the approved fixed-point closure on allowed hand-built logs. Use the selected review's operation ID as the cutoff."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-25-task.md",
    "summary": "Resolve the usable-attempt restore boundary, require current-line position and held-request coverage, and clarify whether BackedUp changes its encoding."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/program/close-batch.ts",
    "summary": "Finished close also writes ReviewChecked. Specify its extended payload, verify format-5 compatibility, and pin whether acceptedTrees is part of public status."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-25-task.md",
    "summary": "Specify raw patch rendering and typed file errors, reconcile log assertions with waiver expiry, and correct the brief's claim about which tree the findings reviewed."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "src/features/command-rules-restore.ts",
    "summary": "Classifying a finished Codex cutoff as RateLimited does not admit retry. Choose the existing back-up route or scope a recovery change and settle the shared task-review outcome."
  },
  {
    "id": "F7",
    "severity": "minor",
    "file": "src/format/brief.ts",
    "summary": "Use editing-specific search copy and avoid claiming a Bash filesystem read boundary that the cited settings do not establish."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-07-dogfood-25-task.md",
    "summary": "Strengthen the test table with distinguishing state, tree, scope, and stream witnesses, and identify guards that already pass on base."
  },
  {
    "id": "F9",
    "severity": "minor",
    "file": "test/domain/events-encoding.test.ts",
    "summary": "Preserve the exact event cardinality gates with a dedicated variant golden and enumerate the existing brief, profile, and task-review expectations affected by the slice."
  }
]
```