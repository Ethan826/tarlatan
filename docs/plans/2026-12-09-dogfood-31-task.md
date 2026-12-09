# Dogfood-31: a configurable Codex model

## Task

Both verified Codex profiles fix the model, `gpt-6.2-sol` at effort
`medium` (`verifiedReviewProfile`, `src/domain/profiles.ts:97`;
`verifiedEditingProfile`, `src/domain/codex-editing-profile.ts:37`), and
the argv builders read those constants (`codexModelFlags`,
`src/domain/codex-flags.ts`; `codexReviewArgv`,
`src/domain/profiles.ts:224`; `codexEditingArgv`,
`src/domain/codex-editing-profile.ts`). The owner's work machine has a
login that does not offer `gpt-6.2-sol`: its first `task review` ended
`Unclassified`, and it now runs a local patch to `gpt-6-sol` (GitHub #1).
The coordinator vetted `gpt-6-sol` on Codex 0.174.0 at `medium` (E1 on
both argvs and E2 pass;
[`research/live/gpt-6-sol-vetting-2026-12-09.md`](../../research/live/gpt-6-sol-vetting-2026-12-09.md)).
This slice lets the configuration choose the model, checked the way
dogfood-29 checks the version, and reports a model Codex refuses. It
starts from the commit that lands this task.

After this task:

- the configuration may name `models.codex`; absent, it is the verified
  model, so every v0.3.1 configuration reads as before;
- a Codex review, task review, implement and correct run the configured
  model, at the profile's effort (`medium`, unchanged);
- the configured (version, model) pair must be verified or accepted:
  an `acceptedPins` entry may carry `model`, and an entry without it
  accepts its version with the verified model only;
- `status` shows the configured model beside the pin;
- a Codex run that Codex ends because it does not offer the model is
  reported as such (ruling 6).

Read dogfood-29's task (`2026-12-08-dogfood-29-task.md`, rulings 1 to 7)
and the code it added: the decoder (`src/format/accepted-pins.ts`), the
trust function (`codexPinTrust`, `src/features/codex-pin.ts:74`), the
trust classes (`src/domain/profiles.ts`), `AcceptedPin` and
`CodexPinSettings` (`src/domain/client-pins.ts:23`, `:34`), status's
`trust` (`src/program/status-review.ts`). The argv's callers:
`review-clients.ts:112`, `editor-clients.ts:142`,
`task-review-launch.ts:67`. Codex's stream classification:
`src/format/codex.ts` (`reportsUsageLimit`, `:178`, is the pattern).

Prior art: the "pinned versions" row of
`docs/plans/2026-11-23-prior-art-lessons.md` (a profile is re-vetted when
what it runs changes), which the owner's acceptance discipline follows;
the configuration and trust follow dogfood-29's rulings.

### Input domain

Configurations with `models` absent, with `codex` set to the verified
model, to another model, or malformed (empty, blank, with whitespace or
a control character, not a string), and with a key other than `codex`.
`acceptedPins` entries without `model`, with a model, with a model equal
to the verified one, with a malformed model, two entries for one
version with different models, and the same (version, model) twice. A
configured pair that is verified, accepted by an entry with that model,
accepted by an entry without a model (only with the verified model), or
neither. Roles: Codex review, task review, implement, correct; Claude
(unaffected). A Codex stream that ends with the model refused, one that
ends with a usage limit, and a clean one.

Out of scope (do not build): a configurable effort (owner, 2026-12-09:
it stays `medium`); reading Codex's `models_cache.json` (owner: no
dependency on an undocumented file; no list of alternatives);
`tl codex probe` (dogfood-32); recording the model in the log (a format
change, ruling 7).

### Rulings for this task (do not reopen)

1. **`models.codex` (owner, 2026-12-09).** The configuration may hold
   `"models": { "codex": "<model>" }`; absent, the verified model. A
   model is 1 to 100 characters of ASCII letters, digits, `.`, `-` and
   `_`, starting with a letter or digit (every model name so far fits;
   it is passed to `-m` as one argument). `"models": {}` reads as absent
   (owner, 2026-12-09). Any other key under `models`, a `models` that is
   not an object, or a malformed value refuses the configuration with
   `ConfigUndecodable` naming the field. It is not part of the target
   binding.
2. **The accepted pair (owner).** An `acceptedPins` entry may hold an
   optional `model` (same rules). The trust of the configured
   (`pins.codex`, `models.codex`) pair against a profile's verified
   (version, model): `PinVerified` when both equal it; else
   `PinAccepted` with the note of the entry whose version equals the
   configured pin and whose model equals the configured model, where an
   entry without `model` stands for the verified model; else
   `PinUnverified`. Two entries with the same version and the same
   model (an absent model counting as the verified one) are refused as
   duplicates; two entries for one version with different models are
   allowed. `CodexPinUnverified` gains no field: its `configured` names
   the pin, as today, and the docs say the model counts.
3. **One model for both profiles.** `models.codex` applies to review
   and editing alike, as `pins.codex` does; each profile's trust is
   judged against its own verified pair, as today.
4. **The argv.** `codexReviewArgv` and `codexEditingArgv` take the model
   as input (from the settings), and `codexModelFlags` builds
   `-m <model> -c model_reasoning_effort="<effort>"` from it and the
   profile's effort. With the default model the argv is byte for byte
   v0.3.1's.
5. **Status.** `reviewProfile` and `editingProfile` gain `model` (the
   configured model) after `configured` and `verifiedModel` after
   `verified`; `matches` keeps its meaning for the version and gains no
   model; `trust` judges the pair. Additive.
6. **A refused model (owner, 2026-12-09: a printed line now, a typed
   outcome in v0.4).** The recorded outcome stays what classification
   gives today (`Unclassified`; the log format is unchanged, so this is
   a patch). Classification also recognizes a refused model, as
   `reportsUsageLimit` recognizes a usage limit, from the failure
   message's words (the captured streams, ruling 9: "model is not
   supported when using Codex with", in an `error` event's `message` or
   a `turn.failed`'s `error.message`), never the model's prose, and not
   from the "Model metadata ... not found" item. When it does, the
   launch prints on stderr, after its result, one line naming the
   configured model and the fix: set `models.codex` to a model the login
   offers, and accept the (version, model) pair after vetting it. The
   line is built in Format; no event records it. A usage limit keeps
   `RateLimited`, which ranks first. `ModelRefused { model }` as an
   outcome is a v0.4 candidate (roadmap).
7. **The cost record carries the model (owner, 2026-12-09; task review
   F2).** `CodexCost.model` (`src/domain/step-cost.ts:99`), an existing
   string field of `StepCostRecorded`, today holds the review profile's
   constant whatever ran (`src/program/step-cost.ts`). It carries the
   model passed to `-m`, for session steps (`attempt-run.ts:205`) and
   task reviews (`task-review-record.ts:98`) alike; its TSDoc says so.
   No schema change, so a patch. The blind spot narrows to a step with
   no cost record (no completed turn) and to whether the pair was
   verified or accepted, which no event records (dogfood-29 ruling 6);
   the docs say so.
8. **Who runs what** (as dogfood-29 ruling 8 and dogfood-30 ruling 5).
   The implementer writes every test and runs only `bun run docs`,
   `bun run check` (whose own git calls, `git ls-files` among them, are
   allowed) and `rg`. The coordinator provides, and checks before
   dispatch, `node_modules`, Bun 1.4.5 and `python3` on `PATH`, readable
   git metadata, and writable `src/`, `test/`, `docs/`, `README.md`,
   `CHANGELOG.md` and `site/` (TypeDoc replaces `site/api`); runs the
   humanizer on README prose before the first review; and runs the full
   suite, the base run and the mutation runs. Ruling 9's live evidence
   is already in the tree; no other live run. Base: the commit that
   lands this task, with existing goldens as they are there; each
   new-behavior case must fail at its named assertion and each guard
   pass. Where the base decoder refuses `models` before a test reaches
   trust or argv, the base gets the least stub (the decoder accepting
   `models` and ignoring it; new symbols present with the old
   behavior), and the handoff names, per new file, whether it needs it
   and the assertion it is expected to fail on.
9. **Live evidence (done, owner-authorized 2026-12-09).** The
   coordinator ran Codex 0.170.0 and 0.174.0 once each with a model the
   login does not offer; the streams are in-tree
   (`research/live/model-refused-2026-12-09/`, with
   `research/live/model-refused-2026-12-09.md`). The implementer copies
   them into `test/fixtures/clients/` as fixtures. No other live run:
   the default argv is unchanged, and `gpt-6-sol` is vetted.
10. **Existing tests** (as dogfood-29 ruling 10; task review F8). New
    cases in new files. Surgical updates that keep every assertion's
    intent are allowed, each listed in the handoff with its line:
    status objects and their `Object.keys` and raw-JSON order checks
    gaining `model` after `configured` and `verifiedModel` after
    `verified`, the old fields keeping their values and relative order
    (`test/program/accepted-pin-status.test.ts:59`, `:153`, and the
    other status goldens); decoded configurations gaining the default
    model; harness settings gaining `models`; direct trust tests, the
    `next-phases` calls and the verdict-order oracle passing the model
    and the verified pair (`test/features/codex-pin-trust.test.ts:55`,
    `test/features/next-phases.test.ts:77`,
    `test/program/next-verdicts-order.ts:169`); argv goldens and
    expected-argv builders in integration tests
    (`test/program/production-review.test.ts:89` and the like) where the
    builder's input shape changes, the expected argv byte for byte
    v0.3.1's for the default model; and, if refusal detection adds a
    field to `CodexDecoded`, its default in the two fixture constructors
    (`test/features/step-outcome-fixtures.ts:41`,
    `test/features/usage-limit-cutoff.test.ts:40`). Files near the
    250-line limit (`tarlatan-config.ts`, `task-review.ts`, `cli.ts`,
    `status-reads.ts`) may have small extractions; new types stay
    TypeDoc-clean.
11. **Effect style** (owner, 2026-12-08), as dogfood-29 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding: `models` absent and `{}` decode to the verified model; `gpt-6-sol`, a 1-character and a 100-character model decode; each of a `models` that is not an object, a key other than `codex`, an empty, blank, 101-character, whitespace-holding, non-string, non-ASCII, control-character or leading-punctuation model refuses with `ConfigUndecodable` naming the field; the same faults in an entry's `model` name `acceptedPins[i].model`, with a bad entry after a good one naming index 1. Duplicates: `codex-cli 0.174.0` without a model beside `codex-cli 0.174.0` with `gpt-6.2-sol` (the verified model); and `codex-cli 0.174.0`/`gpt-6-sol` twice. Not duplicates: `codex-cli 0.174.0`/`gpt-6-sol` beside `codex-cli 0.174.0`/absent. | A model check that accepts spaces or non-ASCII; duplicates judged by version alone. |
| Trust, pure, with the verified pair as a parameter, varying the verified model independently of the version: the verified pair is `PinVerified`, also when an entry names it; an accepted pair gives the matching entry's note (the second of two entries for one version); an entry without `model` accepts only the verified model; an accepted version with an unaccepted model and a verified version with another model are `PinUnverified` unless an entry names that pair. | The model ignored; a hard-coded model; an entry without `model` accepting any model; acceptance ranked above verification; the first entry for a version consulted only. |
| Argv: with the default model the review, task-review and editing argvs equal v0.3.1's byte for byte; with `gpt-6-sol` only the `-m` value differs; each caller's argv, captured by the fake client, carries the configured model. | One caller left on the profile's constant. |
| Each command through Program with (`codex-cli 0.174.0`, `gpt-6-sol`) accepted and the fake Codex at 0.174.0: review, implement and correct pass the pin step and launch with `-m gpt-6-sol`; task review's pre-lock and under-lock checks each pass it, exercised separately (as `accepted-pin-task-review-checks.test.ts`); with only `codex-cli 0.174.0` accepted (no model) each refuses `CodexPinUnverified`. With that pair accepted and the installed Codex at 0.170.0, each refuses `PinMismatch` in its place, before launch. | Acceptance by version alone; one task-review check missing; acceptance skipping the installed-version check. |
| Status and `next`: `model` and `verifiedModel` in both profiles and `StateMissing`, the old fields' values and order kept, in the raw JSON; with the verified version and an unaccepted model, `matches` is true and `trust` is `PinUnverified`; production `next` agrees with each eligible Codex command (review, task review, implement, correct); a model-only configuration change leaves the binding's bytes unchanged. | `trust` from the version alone; `matches` redefined; the binding holding the model. |
| The cost record (ruling 7): a clean Codex run with `gpt-6-sol` records `CodexCost.model` `gpt-6-sol`, through a session step and through a task review; with the default model it records `gpt-6.2-sol` as before. | The writer left on the profile's constant; one recording path only. |
| A refused model (ruling 6): each captured stream (0.170.0, 0.174.0) is recognized; so is each envelope alone (only the `error` event; only the `turn.failed`); the phrase in an ignored item (an `agent_message` or the metadata `error` item) is not; a matching `error` followed by a completed turn and exit 0 is not; a stream with both the refusal and a usage limit stays `RateLimited` with no line. Through the CLI without `--follow`, for a session launch and for `task review`: stdout's JSON and the recorded outcome are as without detection, and stderr holds exactly one line naming the configured model, after the result. | Detection from prose, an item or a recovered error; a usage limit taken for a refused model; the line printed before stdout or twice. |
| Claude unaffected: with `models.codex` set and an accepted pair, the Claude review argv (which already passes `--model claude-opus-5-5`) and the Claude editing argv, and their pin verdicts, equal those without it. | A Claude argv or verdict changed by the Codex model. |
| *Guard:* every existing pin, trust, argv, cost and status test keeps its assertions, with ruling 10's updates only; checked at the base (ruling 8) and by diff. | A regression in the default path. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, the lint configuration or `.claude/`.
2. Read dogfood-29's task and code named above, and the files in Task.
3. Test-first (rulings 8, 10). Run `bun run docs` and `bun run check`.
   Keep files under 250 lines (`tarlatan-config.ts` is at 249: the
   `models` decoder goes in a module beside it).
4. Documentation: `README.md` ("Accepting a new Codex version" becomes
   version and model), `docs/how-it-works.md`, `docs/codex-only-target.md`
   (the work machine's case: set `models.codex` and accept the pair),
   the layer READMEs, the CHANGELOG under "Unreleased".
5. The coordinator: the full suite, the base run, and the mutations,
   each with the test expected to kill it: the model ignored in trust;
   an entry without `model` matching any model; acceptance before
   verification; each argv caller on the constant; the cost writer on
   the constant (each path); the duplicate rule by version alone; the
   refusal detected from item text or from an `error` alone when the
   turn completed; the stderr line before stdout.

### Rules

As dogfood-30's Rules: no deleted or loosened assertion; TSDoc on every
export; no casts or lint-disable comments; no change to lint
configuration, check scripts, `package.json`, `bun.lock` or CI; no
commits, no `git` but `status` and `diff`; no `claude`, `codex` or `tl`;
Bash runs only `bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard in the handoff, with whether it needs the base
  stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Owner answers (2026-12-09)

`models.codex` with the pair checked against `acceptedPins`, not the
model implied by an entry; effort stays `medium`; a refused model is
reported from Codex's failure message, with no reading of
`models_cache.json`. Then: a printed line now and the typed outcome in
v0.4 (ruling 6); the captures authorized and done (ruling 9); a Codex
task review next.

### Task review (2026-12-09)

Run `task-review.mxff5ngx-tb3g1k` (`2026-12-09-dogfood-31-task-review.md`):
eight findings. The owner ruled F2 (the cost record carries the model
passed to `-m`; ruling 7) and `"models": {}` (as absent; ruling 1). The
coordinator answered F1 (ruling 8), F3 (prior art; `codex-cli` spelled
in versions; the roadmap note marked historical), F4 to F7 (the tests
table), F8 (ruling 10). F2's claim was checked in the source
(`step-cost.ts`, `CodexCost.model` set from the review profile).
