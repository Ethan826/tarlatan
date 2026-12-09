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

Prior art: none beyond dogfood-29; the configuration and trust follow
its rulings.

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
   it is passed to `-m` as one argument). Any other key under `models`,
   or a malformed value, refuses the configuration with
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
7. **The log.** No event records the model, as no event records the
   pin (dogfood-29 ruling 6): the log cannot show which model a past
   step ran. Stated in the docs as a blind spot.
8. **Who runs what** (as dogfood-29 ruling 8 and dogfood-30 ruling 5,
   prerequisites included). The coordinator runs the full suite, the
   base run (the commit that lands this task, with the least stub for
   new symbols, existing goldens left as they are there), the mutation
   runs and ruling 9's live run.
9. **Live evidence (done, owner-authorized 2026-12-09).** The
   coordinator ran Codex 0.170.0 and 0.174.0 once each with a model the
   login does not offer; the streams are in-tree
   (`research/live/model-refused-2026-12-09/`, with
   `research/live/model-refused-2026-12-09.md`). The implementer copies
   them into `test/fixtures/clients/` as fixtures. No other live run:
   the default argv is unchanged, and `gpt-6-sol` is vetted.
10. **Existing tests** (as dogfood-29 ruling 10). New cases in new
    files. Surgical updates allowed: status objects gaining `model` and
    `verifiedModel`, decoded configurations gaining the default model,
    harness settings gaining `models`, and argv goldens only where the
    builder's input shape changes (their expected argv must stay byte
    for byte). Each listed in the handoff.
11. **Effect style** (owner, 2026-12-08), as dogfood-29 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding: `models` absent decodes to the verified model; `gpt-6-sol` decodes; each of an empty, blank, 101-character, whitespace-holding or non-string model, a key other than `codex`, and an entry `model` with the same faults refuses with `ConfigUndecodable` naming the field (and the entry's index). Two entries `0.174.0` without a model and `0.174.0` with `gpt-6.2-sol` (the verified model) are duplicates; `0.174.0`/`gpt-6-sol` beside `0.174.0`/absent is not. | A model check that accepts spaces; duplicates judged by version alone. |
| Trust, pure, with the verified pair as a parameter (and a different one, since both profiles' pairs are equal today): verified pair; accepted pair with the matching entry's note (the second of two entries for one version); an entry without `model` accepts only the verified model; an accepted version with an unaccepted model is unverified; a verified version with another model is unverified unless an entry names that pair. | The model ignored; an entry without `model` accepting any model; the first entry for a version consulted only. |
| Argv: with the default model both argvs equal v0.3.1's byte for byte; with `gpt-6-sol` only the `-m` value differs; the review argv, the task review's and the editing argv all carry the configured model. | One caller left on the profile's constant. |
| Each command through Program with the pair (0.174.0, `gpt-6-sol`) accepted and the fake Codex at 0.174.0: review, task review (both checks), implement and correct pass the pin step and launch with `-m gpt-6-sol`; with only `0.174.0` accepted (no model) they refuse `CodexPinUnverified`. | Acceptance by version alone. |
| Status: `model` and `verifiedModel` in both profiles and in `StateMissing`, in key order in the raw JSON; `trust` judged on the pair; `next` agrees with the commands. | `trust` from the version alone. |
| A refused model: each captured stream (0.170.0, 0.174.0) is recognized and the launch prints ruling 6's line naming the configured model on stderr, the recorded outcome unchanged; a stream with only the "Model metadata ... not found" item and a clean turn is not recognized; the words in an agent message alone are not; a usage-limit stream stays `RateLimited` with no line. | Detection from prose or from the metadata item; a usage limit taken for a refused model. |
| Claude unaffected: `models` holds no Claude key, and a Claude step is judged and launched exactly as before. | A Claude argv carrying a model flag. |
| *Guard:* every existing pin, trust, argv and status test keeps its assertions, with ruling 10's additions only. | A regression in the default path. |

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
5. The coordinator: the full suite, the base run, the mutations (the
   model ignored in trust; an entry without `model` matching any model;
   each argv caller on the constant; the duplicate rule by version
   alone; the classification by prose), and ruling 9's capture.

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
