# Dogfood-29: an owner-accepted Codex pin

## Task

v0.3.0 trusts one Codex version, `codex-cli 0.170.0`, written in two
literals, and refuses any other configured pin with
`CodexPinUnverified`. The owner's work machine has 0.174.0, which the
coordinator vetted by patching both literals
([`research/live/codex-0.174-vetting-2026-12-08.md`](../../research/live/codex-0.174-vetting-2026-12-08.md)).
The owner decided (2026-12-08) that a pin change should need no code
edit: the configuration names the versions the owner has accepted. v0.3.1
is dogfood-28 (`next`'s verdicts), this slice and the cause on every
finding. The command that reruns the containment probe against the
installed Codex (`tl codex probe`) was split out of this slice after its
task review (owner, 2026-12-08) and is dogfood-30, with a design pass
first. Read the Codex editing design
([`2026-12-07-codex-editing-design.md`](2026-12-07-codex-editing-design.md):
"The pin" and D10) and the Codex-only guide (`docs/codex-only-target.md`);
they are inside this worktree. This slice starts from 761b8ba, the commit
that lands dogfood-28, whose `next-phases.ts` reads the review pin.

After this task:

- a configuration may name `acceptedPins`, and a configured `pins.codex`
  equal to an accepted version passes where it is refused with
  `CodexPinUnverified` today, for the review and the editing profile;
- `status` says whether the Codex pin is verified, accepted by the owner
  (with the owner's note) or neither, wherever it shows the pin today.

The verified literals stay as they are. The design's D10 (no per-launch
self-test) stands.

The code this slice changes: the pin checks (`src/features/codex-pin.ts`,
`requireVerifiedPin` `:26`, `requireVerifiedEditingPin` `:38`,
`requireVersion` `:51`, `requireVerifiedPinIn` `:63`,
`requireVerifiedEditingPinIn` `:72`; re-exported by
`src/features/codex-home.ts:25-28`), the literals they compare with
(`verifiedReviewProfile`, `src/domain/profiles.ts:59`, and
`CodexPinUnverified` `:43`; `verifiedEditingProfile`,
`src/domain/codex-editing-profile.ts:35`), their callers
(`codexReviewer.verified`, `src/program/review-clients.ts:108`;
`codexEditor.verified`, `src/program/editor-clients.ts:139`; the task
review's two checks, `src/program/task-review.ts:184-185` before the
lock and `src/program/task-review-checks.ts:40` under it; dogfood-28's
`reviewerPinRefusals`, `src/features/next-phases.ts`, and its oracle
`test/program/next-verdicts-order.ts`), what status shows
(`ReviewProfileStatus` and `profileStatus`,
`src/program/status-review.ts:30`, `:87`, `:96`, `:101`;
`src/program/status-fields.ts:202-203`; `StateMissing`'s copy,
`src/program/status-reads.ts:156`) and what `next` reads of it
(`pinVerified`, `src/program/next-editor-checks.ts:58`), the
configuration (`ConfigFile`, `src/format/tarlatan-config.ts:149`, 243
lines; `Pins`, `src/format/config-pins.ts:24`) and the settings built
from it (`SessionSettings.pins`, `src/program/session-context.ts:224`;
`src/program/production-capabilities.ts:118`;
`src/program/status-reads.ts:211`; the `Pick`s at
`src/program/status-context.ts:68` and
`src/program/task-review-context.ts:51`). Unchanged and relied on: the
installed-version check (`PinMismatch`,
`src/features/command-prerequisites.ts:82`). `next` reaches the pin
through `src/program/next-line-steps.ts:58` (`reviewerPinRefusals(reads.pins)`)
and `src/program/next-lines.ts:57`. The facade is unchanged.

Prior art: no row of `docs/plans/2026-11-23-prior-art-lessons.md`
covers accepting a client version; the "Client profiles" rows were
settled by the editing design.

### Input domain

Configurations with no `acceptedPins`, an empty list, one entry and
several (a match on the first and on a later entry); a list that is not
an array, and an entry that is not an object; entries for `codex` and
for another client; a version that is the verified one, an accepted one,
neither, malformed (a leading zero, a missing part, trailing space, no
`codex-cli ` prefix), a valid pre-release, duplicated, or equal to the
no-pin placeholder; notes empty, blank, exactly 500 code points (some
outside the Basic Multilingual Plane), 501, with a newline; an entry with
an unknown or missing key. A Codex pin that is configured or missing,
verified, accepted or neither, or differing from an accepted entry only
in letter case; the installed Codex equal to the pin or not. Roles using
Codex (review, task review, implement, correct) and Claude, including a
Claude pin whose string equals an accepted Codex version.

Out of scope (do not build): `tl codex probe` (dogfood-30); a change to
either verified literal; recording a pin's trust in the project log (a
format change, which needs a minor release; ruling 6); binding an
acceptance to a probe result in code (ruling 7); acceptance for Claude;
the cause on every review finding (its own v0.3.1 slice), the shared
phase list and the conditionals lint (v0.4); any change to the editing
or review argv, profile or environment.

### Rulings for this task (do not reopen)

Rulings marked (owner) were decided by the owner on 2026-12-08, in his
answers to this task's draft and to its task review
(`2026-12-08-dogfood-29-task-review.md`). The rest are the
coordinator's.

1. **`acceptedPins` (owner).** The configuration may hold
   `acceptedPins`, a list of `{ "client": "codex", "version": "codex-cli
   X.Y.Z", "note": "<why>" }`; absent, it is the empty list. It is not
   part of the target binding. The decoded configuration and the
   settings every command reads carry it beside `pins`. A configured
   `pins.codex` equal to an accepted version passes the review profile's
   check and the editing profile's check, where today it is refused
   with `CodexPinUnverified`. The literals in `profiles.ts` and
   `codex-editing-profile.ts` are unchanged.
2. **Decoding** (owner). Strict, as the rest of the file:
   a malformed `acceptedPins` refuses the whole configuration with
   `ConfigUndecodable`, the reason naming `acceptedPins` and the entry's
   index. An entry is refused when it has a key other than the three or
   lacks one; its `client` is not `codex` (the literal derives from
   `Clients.Codex`; a `claude` entry is refused, not ignored, since
   Claude has no verified version to depart from); its `version` does
   not read `codex-cli <major>.<minor>.<patch>`, digits with no leading
   zero, optionally followed by `-` and a pre-release of letters,
   digits and dots, as `codex --version` prints it; or its `note`
   breaks a change's note rules (`ChangeNote`,
   `src/domain/change-events.ts:96`: 1 to 500 code points, not blank,
   no control or line-separator character). Two entries with the same
   version are refused. An entry equal to a verified version is allowed
   (so a later release that verifies it does not break the file), and
   status shows that pin as verified.
3. **Trust (owner).** One pure Features function decides a Codex pin's
   trust against one profile's verified version: `PinVerified` when the
   configured pin equals it; else `PinAccepted` with the entry's note
   when an accepted entry's version equals the configured pin exactly;
   else `PinUnverified`. A missing pin reads as `noCodexPin`, which no
   entry can equal (ruling 2's pattern). The trust is three tagged
   classes in Domain, beside `CodexPinUnverified`. `PinUnverified`
   refuses with `CodexPinUnverified`, its fields and wording unchanged.
   The check stays where it is in every command: before the rules for
   `review`, `implement` and `correct`; before and under the lock for
   `task review`. The installed-version check (`PinMismatch`) is
   untouched and runs where it runs today, so an accepted pin that
   differs from `codex --version` is still refused with `PinMismatch`.
   Acceptance changes nothing for Claude: its pin is checked only
   against the installed Claude, as today.
4. **One decision, every caller.** The four Program callers and
   dogfood-28's `reviewerPinRefusals` move to the trust function, taking
   the pins and the accepted list together as one Domain type
   (`CodexPinSettings { pins, acceptedPins }`, beside `ClientPins`), so
   Features never imports Program's `SessionSettings`; `SessionSettings`
   carries both fields and `next-lines.ts` passes both to
   `next-line-steps.ts`. `requireVerifiedPin` and
   `requireVerifiedEditingPin` keep their signatures and stay the
   verified-only comparison, so their tests stand. After the move no
   `src/` caller of `requireVerifiedPinIn` or `requireVerifiedEditingPinIn`
   remains; remove them, and update dogfood-28's oracle
   (`test/program/next-verdicts-order.ts`) to the trust function
   (ruling 10). `next` judges a Codex review, task review and Codex
   editor by trust, not by `matches` (`next-editor-checks.ts:58`).
5. **Status** (owner). `reviewProfile` and `editingProfile` (and
   `StateMissing`'s `reviewProfile`) gain `trust`, encoded as
   `{"_tag":"PinVerified"}`, `{"_tag":"PinAccepted","note":"<note>"}` or
   `{"_tag":"PinUnverified"}` (verified, accepted, unverified), after
   `matches`. `configured`, `verified` and `matches` keep their
   meaning: `matches` is still "the configured pin equals the verified
   version", so it is `false` for an accepted pin and a script that read
   it sees what it saw before. The docs say to read `trust` for whether
   the command will refuse. This is additive, so a patch release.
6. **Launches and the log.** No launch prints the pin today (Facade
   README, "What a launch prints"), so no printed result changes. No
   event records a pin, and none is added: an event would change the log
   format, which needs a minor release (AGENTS.md, "Releases"), and the
   trust is a function of the configuration, which the owner keeps. The
   evidence for an acceptance is the probe record the owner keeps
   beside the configuration (ruling 7), and the entry's note. This is
   the slice's stated blind spot: the log cannot show that a past step
   ran under an accepted rather than a verified pin.
7. **Acceptance is the owner's discipline (owner).** Nothing in code
   ties an `acceptedPins` entry to a probe result; no event or state
   file records one, and status shows the trust and the note (ruling 5).
   The owner ruled (2026-12-08) that the E1 and E2 containment probes
   alone are enough to accept a pin; the design's F1 to F5 are no longer
   required for it. Until dogfood-30 automates the probe, the
   configuration docs and the Codex-only guide state the procedure:
   install the version, run E1 (both argvs) and E2 by hand as the 0.174.0
   vetting record did, keep the record, add the entry with a note naming
   it, set `pins.codex`. Enforcing a passing probe is a v0.4 candidate,
   since it needs a recorded result, a format change.
8. **Who runs what** (as dogfood-28 ruling 6). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (whose own
   git calls, `git ls-files` among them, are allowed) and `rg`; it
   installs nothing and never starts `codex`, `claude` or `tl`.
   Prerequisites the coordinator provides: `node_modules` preinstalled
   in the worktree, and writable `src/`, `test/`, `docs/` and `site/`.
   The coordinator runs the full suite, the base run and the mutation
   runs (ruling 9).
9. **The base run and mutations.** The base is 761b8ba (the dogfood-28
   landing, before this slice). The coordinator exports it, copies in
   the new and changed test files, and runs them. A new test file that
   imports a symbol the base lacks (the trust function, `acceptedPins`)
   cannot load there; for those facts the coordinator instead adds, at
   the base, the least stub that lets the file load (the symbol present,
   with the old behavior: the trust function returns `PinVerified` or
   `PinUnverified` only, `acceptedPins` decoded and ignored), so the
   failure is an assertion, not an import or type error; the handoff
   names, for each new file, whether it needs that stub. Each
   new-behavior fact must fail at the base for its own reason; each
   guard (ruling 10's existing assertions) must pass there unchanged,
   and a changed expectation (a status object gaining `trust`) is run at
   the base without the added key. Mutations, each named with the test
   that kills it: the trust function's accepted arm removed; verified
   ranked below accepted; a match by prefix; a match ignoring case;
   only the first entry consulted; each of the four Program callers and
   `reviewerPinRefusals` left on the verified-only check in turn (the
   task review's pre-lock and under-lock checks separately); the
   decoder's duplicate, client, key and version checks each removed;
   status's `trust` taken from `matches`.
10. **Test-first; existing tests** (as dogfood-28 ruling 7). New cases
    in new files. Surgical updates that keep every assertion are allowed
    in: the expected `reviewProfile` and `editingProfile` objects that
    gain `trust` (`test/program/status-review.test.ts:131`, `:143`;
    `test/program/status-codex-only.test.ts:37`;
    `test/facade/status-read-only.test.ts:56`, `:94`; any status golden
    that holds them); the decoded configuration that gains
    `acceptedPins: []` (`test/format/tarlatan-config.test.ts:35`); the
    harness settings that gain `acceptedPins` (`session-harness-build.ts`,
    `production-harness-layout.ts`, `session-harness-git.ts`); the three
    `reviewerPinRefusals` calls in `test/features/next-phases.test.ts:77`
    to `:84`, which pass the same pins with an empty accepted list and
    keep their three assertions; and dogfood-28's oracle (ruling 4).
    List each.
11. **Effect style** (owner, 2026-12-08). No conditional expression or
    `if` whose branch builds an `Option`, `Result` or `Effect`: use the
    combinator (`Option.liftPredicate`, as 4.1.4 has no
    `Option.fromPredicate`; `Option.filter`, `Option.match`,
    `Result.fromOption`, `Effect.fromOption`, `Effect.filterOrFail`,
    `Boolean.match` imported as `Bool`). A `Result` is not yieldable in
    `Effect.gen` in 4.1.4: lift it with `Effect.fromResult`.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding (ruling 2): absent and `[]` decode to the empty list; one valid entry, several distinct entries, a valid pre-release (`codex-cli 0.175.0-alpha.2`) and a note of exactly 500 code points with characters outside the Basic Multilingual Plane decode; each of a non-array `acceptedPins`, a non-object entry, an unknown key, a missing key, `client: "claude"`, a version `0.174.0`, `codex-cli 0.174`, `codex-cli 0.174.0 `, `codex-cli 0.074.0`, `(no Codex pin configured)`, a blank note, a note of 501 code points, a note with a newline, and two entries of one version refuses the whole configuration with `ConfigUndecodable` naming `acceptedPins` and the index; a bad entry after a good one names index 1. | A decoder that drops an unknown key or a `claude` entry; a version check by prefix; a note counted in UTF-16 units; an index always 0. |
| Trust (ruling 3), pure: verified when equal to the literal, also when an entry names it; accepted with the entry's note when equal to an entry, the second of two entries included; unverified otherwise, with no Codex pin, with a configured pin differing from an entry only in letter case, and for 0.174.1 or `codex-cli 0.174.0-rc.1` against an entry for 0.174.0. | A match by prefix or ignoring case; only the first entry consulted; accepted ranked above verified. |
| Each command through Program, with `pins.codex` 0.174.0 accepted and the fake Codex at 0.174.0: `review` (Codex), Codex `implement` and `correct` pass the pin step; `task review` passes both its pre-lock check and, exercised on its own, its under-lock check; the same with no entry refuse `CodexPinUnverified` as today, its fields unchanged, and in its place against a competing refusal (a missing Codex login): the refusal list and its order are those of 761b8ba. | Acceptance wired to the review profile only, or to the editing profile only; either task-review check left on, or deleted from, the old function. |
| An accepted pin that differs from the installed Codex (accepted 0.174.0, `codex --version` 0.170.0) still refuses `PinMismatch` in each of `review`, `task review`, `implement` and `correct`, in the same position as at 761b8ba against a competing refusal. | Acceptance that skips, replaces or reorders the installed-version check. |
| No leak to Claude: with an accepted Codex entry `codex-cli 0.174.0`, a Claude review and a Claude editor are judged exactly as today, also when the Claude pin string is `codex-cli 0.174.0`, with the installed Claude equal to that pin (passes) and different (`PinMismatch`); Claude's `pinsMatch` is unchanged; a `claude` entry is refused at decoding. | A trust function keyed by version alone, whatever the client. |
| Status (ruling 5): `reviewProfile` and `editingProfile` show `PinVerified`, `PinAccepted` with the note, and `PinUnverified`, with `matches` false for the accepted pin; `StateMissing` shows the same; the facade's serialized `status` JSON holds `trust` after `matches`; `next`'s lines for a Codex review, task review and editor under an accepted pin give explicitly written expected verdicts (allowed), and under an unaccepted one `CodexPinUnverified`, and agree with the commands (dogfood-28's parity helper). | `next` still reading `matches`; `matches` redefined; `trust` missing from the serialized result. |
| *Guard:* every existing pin test (`requireVerifiedPin`'s), status test and dogfood-28 parity test keeps its exact assertions, with only ruling 10's additions, and passes at 761b8ba (ruling 9). | A regression in the verified-only path. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js`,
   `eslint.rules.vocabularies.js` or `.claude/`.
2. Read the design section named in Task, the files named above and
   their tests, and dogfood-28's parity helper.
3. Test-first (rulings 8, 10). Run `bun run docs` and `bun run check`.
   Keep files under 250 lines: `tarlatan-config.ts` (243) will need a
   module beside it for `acceptedPins`.
4. Documentation: the configuration in `README.md` and
   `docs/how-it-works.md` (`acceptedPins`, the procedure of ruling 7,
   the blind spot of ruling 6), `docs/codex-only-target.md` ("What you
   need" and a section on a new Codex version), the Domain, Features,
   Format and Program READMEs (trust, status's `trust`), and the
   CHANGELOG under "Unreleased".
5. The coordinator, after implement: the full suite, the base run and
   the mutation runs (ruling 9).

### Rules

- Do not delete, skip or loosen any existing test or assertion, and do
  not rewrite an existing test file: add new files, except the surgical
  updates of ruling 10.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` other than `git status` and `git diff`,
  except inside a test's temporary repository. Do not start `claude`,
  `codex` or `tl`; never read or print a credential; do not touch
  `~/.config/tarlatan/`.
- Bash runs only `bun run docs`, `bun run check` and `rg`. A refusal of
  an in-worktree read or edit means use Read, Edit and Write; a refusal
  of the effect itself is a stop. Do not delete files; list any in the
  handoff.

### Done when

- Every fact has its test, written before its code, marked new behavior
  or regression guard in the handoff, with whether it needs ruling 9's
  base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.

### Owner answers (2026-12-08)

To the draft: acceptance needs no passing probe in code (ruling 7,
enforcement a v0.4 candidate), and the details of rulings 2 and 5 stand
as drafted. To the task review (run `task-review.mxf6iqgh-8vlr3`, 11
major findings): split the probe out to dogfood-30 with a design pass
first (F1, F3 to F7, F11's process boundary and the probe rows of F9 go
there); the cause on every finding stays in v0.3.1; the E1 and E2 probes
alone suffice to accept a pin (F1 to F5 superseded for that purpose); and
E1's evidence source is decided in dogfood-30's design, from 0.170.0 and
0.174.0 captures. The coordinator answered F2 (ruling 9), F8 (the
roadmap, design and this task's scope), F9's pin rows (the table), F10
(rulings 4 and 10) and F11's closed-vocabulary half (ruling 3).
