Dogfood-29 is implementable with in-worktree inputs once the coordinator supplies the writable paths and build prerequisites. The task needs revisions before dispatch. Its baseline instructions cannot prove all the stated facts, and its manual acceptance instructions cite a vetting record that does not document E1 for either argv.

### 1. Sandbox and handoff

- **F1. Complete the writable-path and toolchain handoff.** Ruling 8 omits the root `README.md` and `CHANGELOG.md`, which step 4 requires the implementer to edit. The coordinator should verify that both are writable, that TypeDoc can create or replace `site/api`, and that the installed Bun and Python toolchain and the worktree’s Git metadata are available to the gates. It should also supply the humanizer skill required for README edits or resolve its availability before dispatch. The coordinator owns the full suite, baseline and mutations. Those can use fake clients and temporary repositories. Live vetting still requires the owner’s authorization. [Task ruling 8](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:182) · [Documentation deliverables](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:255) · [Build scripts](/Users/ethan/Desktop/tarlatan-wt/dogfood/package.json:7) · [Prose gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/tools/prose/check.sh:14) · [README rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:195) · [Fake-client harness](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-harness-layout.ts:69)

### 2. Fidelity to the cited documents

- **F2. Correct the manual vetting reference.** The design calls for E1 on both final argvs and E2. The 0.174.0 record describes E2 and a full cycle, with no E1 result for either argv. The earlier record describes E1 but refers to a script outside the worktree. Supply reviewed in-tree instructions or label the in-tree material as a summary and identify who supplies the manual procedure. The 0.174.0 record’s closing promise to ship a probe command in v0.3.1 also conflicts with the later dogfood-30 split. The owner’s E1/E2-only ruling and D10 agree with the amended design. [Task ruling 7](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:171) · [Design pin ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:453) · [Design probe definitions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:546) · [0.174.0 record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-0.174-vetting-2026-12-08.md:16) · [Earlier probe record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:59) · [Roadmap split](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:862)
- **F3. Align the operator documentation with the release and the checks.** The Codex-only guide pins its install and wrapper to v0.3.0, whose strict decoder rejects `acceptedPins`. Label acceptance instructions as v0.3.1 or later and align the wrapper example with that distinction. Include the facade README in the doc edits because its task-review description still requires the verified version. Explain that `trust` predicts the configured-pin check and `pinsMatch` reports the installed-version comparison. [Release wrapper](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/codex-only-target.md:62) · [Strict decoder](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/tarlatan-config.ts:238) · [Facade task review](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/README.md:195) · [Status pin reading](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/status-pins.ts:7)

### 3. Test facts and counterexamples

| Fact | Assessment |
|---|---|
| Decoding | **F4.** The listed cases distinguish dropped fields, a prefix-only version check, UTF-16 counting and a fixed index. A non-array has no entry index. Require a field-level diagnostic there and the later entry’s index for duplicates. Add the promised empty note, a forbidden non-newline control or separator, and a verified-version entry through the decoder. Mark absent and empty defaults separately from rejection cases. [Test row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:237) · [ChangeNote](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/change-events.ts:89) |
| Pure trust | The case, suffix, second-entry and verified-precedence cases discriminate. Use two different notes and assert the matched note. Call the pure decision with a different supplied verified version as well, since both production literals are currently equal and cannot catch a hard-coded profile choice. [Test row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:238) · [Equal profile versions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/domain/profiles-codex-editing.test.ts:104) |
| Program paths | **F5.** Accepted success detects a check left on the old predicate. Deleting the pre-lock check can still yield the same `CodexPinUnverified` under lock, ahead of missing login. Assert the pre-lock refusal with no project log or with an observation that context construction was never reached. Call the under-lock path directly with and without acceptance. Missing login also cannot establish order against the rules. Include an eligible post-log rules refusal where that order matters. [Pre-lock sequence](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review.ts:182) · [Locked sequence](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review.ts:118) · [Launch log phase](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt.ts:180) |
| Installed mismatch | **F6.** The case detects a skipped installed check once trust passes. The proposed 0.174.0 fixture stops earlier at the base, so it cannot establish the baseline ordering of `PinMismatch`. Compare against a verified-pin fixture with a different installed version. Use a competing reason from the same rules phase to check list order, and missing login as a separate check that preparation comes later. [Launch checks](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt-checks.ts:35) · [Task review checks](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-checks.ts:38) |
| Claude | The colliding pin with installed-match and installed-mismatch outcomes detects a version-only lookup that bypasses `PinMismatch`. Add an ordinary Claude pin with the Codex acceptance still present to catch an implementation that applies Codex trust to all Claude runs. These are regression controls. [Test row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:241) |
| Status and `next` | **F7.** Accepted plus `matches: false` and explicit verdicts detect the listed weak variants. Require raw JSON key-order assertions and separately exercise `implement` and `correct`. Use actual command parity for the new fixtures. The all-lines oracle shares the trust predicate under ruling 4 and has no editor-specific branch. Keep parity scoped to fixtures with the other prerequisites satisfied. With competing refusals, the existing editor projection appends tags to the rules verdict, while the command can stop earlier. Add a production configuration fixture that changes acceptance on an already bound target. That catches dropped configuration wiring and an accidental binding change. [Status and `next` row](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:242) · [Oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-verdicts-order.ts:100) · [Actual-command comparison](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-order-fixtures.ts:122) · [Editor verdict merge](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/next-editor.ts:41) · [Target projection](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/production-target.ts:106) |
| Existing guards | **F8.** Ruling 9 needs a baseline recipe per assertion group. If the stub accepts and ignores every list, invalid cases fail on unexpected success. If strict base decoding sees the new key, they can fail or pass for the wrong reason. If the stub supplies `[]`, the new default assertions already pass. Keep separate verified-only controls, specify the expected base observation for each new assertion, and run existing guards with their original base signatures and expected shapes. Include a mutation for each deleted task-review gate if deletion is a required counterexample. [Baseline and mutations](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:190) · [Surgical updates](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:211) · [Strict base decoder](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/tarlatan-config.ts:238) |

### 4. Existing tests and gates

Static inspection found no additional existing assertion that necessarily needs editing. Two gate details should be explicit in the handoff. `bun run check` type-checks tests, so the settings and oracle updates must compile before the coordinator’s suite. TypeDoc treats invalid links, undocumented exports and references to unexported types as errors, so update links to removed helpers and make the new public status types documentable. The current closed-vocabulary lint does not cover `Schema.TaggedClass`, and the acceptance client can derive from the existing `Clients.Codex`. I found no required lint configuration change. This was a read-only review. I did not run the builds or tests. [TypeScript scope](/Users/ethan/Desktop/tarlatan-wt/dogfood/tsconfig.json:19) · [TypeDoc validation](/Users/ethan/Desktop/tarlatan-wt/dogfood/typedoc.json:14) · [Lint coverage](/Users/ethan/Desktop/tarlatan-wt/dogfood/eslint.rules.js:33) · [Client vocabulary](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/clients.ts:8)

### 5. Owner decisions

The coordinator can resolve the task wording, fixtures and baseline mechanics. The existing owner rulings settle acceptance, status shape, the log boundary and the probe split. Running a live probe or releasing the change still requires owner authorization. If the intended parity guarantee extends to competing Codex-editor refusals, that is a scope decision because it changes existing verdict behavior. [Owner answers](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:287) · [Launch and release authorization](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:30) · [Editor verdict merge](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/next-editor.ts:41)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Add the root README and CHANGELOG to the writable handoff and verify the build toolchain, Git metadata access and required README skill."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "research/live/codex-0.174-vetting-2026-12-08.md",
    "summary": "The cited 0.174.0 record documents E2 and a full cycle but supplies no E1 result for either argv. Correct the reference, identify the source of the manual procedure and align the probe schedule with dogfood-30."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/codex-only-target.md",
    "summary": "Version the acceptance instructions so readers do not apply them to the v0.3.0 wrapper, update the facade README and distinguish configured-pin trust from installed-version matching."
  },
  {
    "id": "F4",
    "severity": "minor",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Specify field-level diagnostics for a non-array and the later index for duplicates. Add decoding cases for empty notes, forbidden non-newline characters and acceptance entries naming the verified version."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "src/program/task-review.ts",
    "summary": "Distinguish deletion of the production pre-lock pin check from refusal by the surviving locked check. Exercise each gate independently and use a competing rules refusal to test order against the rules."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Use a verified-pin mismatch control to establish baseline ordering. The accepted 0.174.0 fixture stops at CodexPinUnverified on the base before it can expose PinMismatch."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "test/program/next-verdicts-order.ts",
    "summary": "Require explicit verdicts and actual-command comparisons for both editor commands as well as review and task review. Scope parity fixtures to the existing editor ordering and test acceptance through production configuration on an already bound target."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-29-task.md",
    "summary": "Define the baseline recipe and expected observation per assertion group, including default and rejection cases, original guard shapes and signatures, and independent mutations for deleting the two task-review gates."
  }
]
```