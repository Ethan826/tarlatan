Dogfood-31 needs revision before dispatch. The main blocker is ruling 7. The existing log already stores a model in Codex cost records, and the current cost writer would label a configured `gpt-6-sol` run as `gpt-6.2-sol`. [Cost schema](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/step-cost.ts:99) · [Cost writer](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/step-cost.ts:53)

## 1. Sandbox and inputs

**F1. The inputs are in-tree. The implementer needs the writable sandbox and tooling specified by the predecessor tasks.** Both captures are present, and the production test harness generates fake clients. Spell out writable edit paths and `site/api`, preinstalled dependencies, Bun 1.4.5, Python 3, readable Git metadata, and permission for `bun run check` to invoke `git ls-files` internally. The coordinator owns the full suite, the base and mutation runs, and the README humanizer pass. The owner’s live-run authorization has already been exercised. Change ruling 8 and step 5 to reference the completed captures as evidence, since their current wording also assigns a live run to the coordinator. [Dogfood-31 rulings 8–9](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:119) · [Dogfood-30 prerequisites](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-30-task.md:93) · [Fake clients](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-harness-layout.ts:70) · [Prose gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/tools/prose/check.sh:14) · [Capture record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/model-refused-2026-12-09.md:3)

I reviewed clean revision `3843374020fae46aaa7e4fb53ecce4eea2f265c2` and changed nothing. `git status` returned successfully after reporting that `xcrun` could not write its temporary cache. The test and build findings below come from source inspection.

## 2. Fidelity to the cited documents

**F2. Ruling 7 contradicts the existing cost record.** `StepCostRecorded.reported` can contain `CodexCost.model`, an existing string field. Session attempts and task reviews both use the cost writer that supplies the verified review model. The refusal captures have no completed turn, so they cannot expose the wrong label on an alternate-model run that reports usage. The existing field can carry the model passed to `-m` with no schema change. Update the ruling and add a clean alternate-model cost case covering both recording paths once the owner resolves the intended field semantics. [Ruling 7](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:116) · [Event schema](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/step-cost.ts:140) · [Attempt cost](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt-run.ts:205) · [Task review cost](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review-record.ts:98) · [Capture results](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/model-refused-2026-12-09.md:25)

**F3. Reconcile the evidence references.** The two refusal captures support the exact phrase and event locations, and the vetting report supports E1 and E2 for `gpt-6-sol` on 0.174.0 at `medium`. The roadmap’s issue #1 note still says all evidence is for `gpt-6.2-sol`. Mark that note as historical and link the later vetting. The task’s prior-art paragraph should also cite the lessons note’s pinned-versions row, which directly addresses re-vetting a profile. Spell the version `codex-cli 0.174.0` in literal config examples and test inputs, since dogfood-29’s decoder rejects the bare version. [Vetting verdict](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/gpt-6-sol-vetting-2026-12-09.md:46) · [Roadmap issue #1](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-24-robustness-roadmap.md:867) · [Prior-art lesson](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-23-prior-art-lessons.md:53) · [Version decoder](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/accepted-pins.ts:51)

## 3. Tests and counterexamples

- **F4. Decoding and trust.** The listed cases catch spaces, version-only deduplication, wildcard acceptance, and first-entry lookup. Add malformed `models` containers, explicit acceptance of the verified model, valid 1- and 100-character models, an invalid leading character, non-ASCII and control characters, and an explicit duplicate of a non-default pair. Put a malformed model after a valid entry and assert `acceptedPins[1].model`. For trust, vary the verified **model** independently of the version and test an exact verified pair that also appears in `acceptedPins`. Those cases catch a hard-coded model and acceptance taking precedence over verification. [Rulings 1–3](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:69) · [Test table](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:143)
- **F5. Argv, commands, and status.** Exact argv comparisons catch builder drift, and fake-client argv capture catches individual callers left on the constant. Isolate task review’s pre-lock and under-lock checks, as dogfood-29 does. A single end-to-end refusal can pass with either check missing. Add a trusted alternate pair with an installed-version mismatch, and assert the existing `PinMismatch` before launch. For status, use the verified version with an unaccepted alternate model so `matches` must be `true` while `trust` is `PinUnverified`. Exercise production `next` against each eligible Codex command and compare binding bytes across a model-only config change. [Dogfood-29 command tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:268) · [Task review check harness](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/accepted-pin-task-review-checks.test.ts:77) · [Status ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:97) · [Binding test precedent](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/accepted-pin-production.test.ts:85)
- **F6. Refusal classification and output.** Both captures carry the phrase in both event types. Test each envelope alone, and combine refusal and usage-limit signals in one stream to prove precedence. Put the exact phrase in an ignored item to catch a scanner that reads arbitrary item text. Test a matching `error` followed by a successful turn and exit 0, since Codex can recover from an `error` event. Exercise both the session-attempt and task-review CLI paths without `--follow`. Assert unchanged stdout JSON and recorded outcome, then exactly one diagnostic on stderr after the result. A Program warning alone would run before the facade prints stdout. [Capture](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/model-refused-2026-12-09/codex-0.174.0.jsonl:2) · [Retried-error rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/features/step-outcome.ts:125) · [Task review output](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:183) · [Session output](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli-run.ts:101) · [Final stdout write](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:98)
- **F7. Claude and base guards.** Claude review already passes `--model claude-opus-5-5`, so the proposed counterexample describes existing behavior. Compare the Claude review and editing argv and pin verdicts with and without the Codex model override. For the base run, require each new-behavior case to fail at its named assertion and each regression guard to pass. Identify any minimal stub needed to reach the assertion. For example, the old decoder can reject `models` before a test reaches pair trust or argv. Map each mutation to its expected failing test. [Claude argv golden](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/domain/profiles-review.test.ts:17) · [Dogfood-31 base and guard](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:119) · [Dogfood-30 base procedure](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-30-task.md:101)

## 4. Existing tests and gates

**F8. Ruling 10 needs explicit permission for additional mechanical updates.** The status test asserts both `Object.keys` and raw JSON order. Preserve the relative order and values of the old fields while inserting the two new fields. A required model setting and a verified-pair parameter also affect direct trust tests, `next-phases` calls, and the verdict-order oracle. The required argv argument affects expected-argv builders in integration tests as well as the literal goldens. If refusal detection adds a required field to `CodexDecoded`, two existing fixture constructors need a default value. These are compile-time or assertion failures under the corresponding signature changes. [Status assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/accepted-pin-status.test.ts:59) · [Raw JSON assertions](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/accepted-pin-status.test.ts:153) · [Trust tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/codex-pin-trust.test.ts:55) · [Phase tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/next-phases.test.ts:77) · [Verdict oracle](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/next-verdicts-order.ts:169) · [Integration argv example](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-review.test.ts:89) · [Decoded fixtures](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/step-outcome-fixtures.ts:41) · [Usage-limit fixtures](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/features/usage-limit-cutoff.test.ts:40)

The size gate also applies to `task-review.ts`, already at 250 lines, `cli.ts` at 249, and `status-reads.ts` at 246. The prescribed decoder extraction only addresses `tarlatan-config.ts`. Allow small extractions as needed and retain TypeDoc’s warning-free requirement for any new result or settings types. [Size limits](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:99) · [Task review preflight](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/task-review.ts:177) · [CLI result dispatch](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/facade/cli.ts:90) · [Status settings](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/status-reads.ts:207) · [TypeDoc gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/typedoc.json:19)

## 5. Owner decisions

The owner needs to resolve **F2** because ruling 7 expressly forbids recording the model. Confirm whether the existing `CodexCost.model` should carry the model passed to `-m`. That preserves the format and leaves a narrower blind spot for attempts with no cost record and for accepted-pair provenance. Also settle the behavior of `"models": {}` under **F4**. The brief specifies an absent setting and unknown keys, while leaving unclear whether a present object requires `codex`. The other findings can be addressed in the task text and tests without reopening the approved scope. [Config ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:69) · [Log ruling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-09-dogfood-31-task.md:116) · [No-cost schema](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/step-cost.ts:110)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Restore explicit sandbox prerequisites and coordinator checks, and mark the authorized live capture as completed in every execution instruction."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/program/step-cost.ts",
    "summary": "The existing cost event stores a model and would mislabel alternate-model runs. Resolve ruling 7 with the owner and test the agreed value on both cost-recording paths."
  },
  {
    "id": "F3",
    "severity": "minor",
    "file": "docs/plans/2026-11-24-robustness-roadmap.md",
    "summary": "Reconcile the roadmap with the completed alternate-model vetting, cite the applicable prior-art lesson, and use the full Codex version string in literal inputs."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Define empty models-object behavior and extend decoding and trust cases to distinguish weaker grammar, duplicate, and verified-model implementations."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Isolate both task-review checks and test installed-version rejection, version-only matches, production next parity, and unchanged binding bytes with the model override."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Test each refusal envelope independently, mixed usage-limit precedence, ignored text, recovered turns, and ordered stderr output on both CLI completion paths."
  },
  {
    "id": "F7",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Replace the Claude counterexample with leakage of the Codex override and specify the expected assertion results for the coordinator's base and mutation runs."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-31-task.md",
    "summary": "Authorize the surgical status-order, trust, phase, oracle, argv-caller and applicable decoded-fixture updates, and account for the additional modules at the size limit."
  }
]
```