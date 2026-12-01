# Dogfood-13: a usage-limit cutoff is `RateLimited`, and `status` says how to go on (v0.2.2)

## Task

A fix for the v0.2.x line (owner, 2026-12-01). Today a Claude launch
cut off by the client's usage limit is classified `Unclassified`
(`src/features/step-outcome.ts:16-21` records that no evidence existed
of how a client reports a rate limit, so `RateLimited` is never
produced), and nothing tells the owner the way on, which is `back-up` to
the preceding step: it restores the same tree and, without
`--keep-count`, refunds the round. Pinnule hit this on 2026-11-30
(`~/Desktop/tarlatan-feedback/pinnule.md`), and tarlatan's own
dogfood-8a did too. The fresh task review is
[beside this file](2026-12-01-dogfood-13-task-review.md).

Evidence, two real streams (read only their last lines; never print a
credential): `~/Desktop/pinnule-state/mx3qrhck-tvl9dl.mx3ue9ye-92tt7z.raw.jsonl`
and `~/Desktop/tarlatan-state/mx0wnkq8-8wp2b8.mx0wzjf6-6csk4w.raw.jsonl`.
In both, a `rate_limit_event` with `rate_limit_info.unifiedWindows.five_hour.status:
"rejected"` comes before a final `result` with `subtype: "success"`,
`is_error: true`, `api_error_status: 429`, `api_error_type:
"rate_limit_error"` and `api_error: "usage_limit_reached"`. Note that 108
of 110 ordinary results in the state directories carry
`"api_error_status": null` and no other `api_error*` field.

After this task such an attempt is `RateLimited` with the rejected
windows, and `status` names them and the `back-up` that goes on. Nothing
about how the log is read changes, so v0.2.1 replays a v0.2.2 log
identically. The coordinator cherry-picks the change onto `release/0.2`
(from the v0.2.1 tag) for v0.2.2, so it must not depend on anything added
since v0.2.1.

### Input domain

Claude Code 2.1.331's stream (the pin), on macOS and Linux. Codex's
reporting of a limit is outside: no evidence exists, so a Codex attempt
keeps today's classification (say so in the module's header, replacing
the "guess to confirm" text for Claude).

### Owner rulings for this task (do not reopen)

1. **Scope** (owner, 2026-12-01, after the review's B3): classification
   and `status` only. No change to `correctionsCounted`, `retry`, the
   session line's fold, any event, the store version, or quota holds
   (`src/domain/holds.ts:47-49` describes a `Quota` hold for a
   rate-limited outcome; none is written in this task, and the deferral
   is recorded in the Features README).
2. **Decoding** (review B1, I2). Format decodes `api_error_status`,
   `api_error_type` and `api_error` on Claude's `result` as optional and
   nullable (`null` and absent both decode). A new Format function
   returns the rejected windows of the last `rate_limit_event` before
   the last `result` line: each window in `unifiedWindows` whose
   `status` is `rejected`, read independently of `utilization`, mapped
   from the wire's names by the existing `wireWindow` order
   (`src/format/claude.ts:62`); unknown names are ignored. A
   `rate_limit_event` that does not decode contributes no window and is
   not a malformed line. `claudeStreamLine` stays results-only.
   `ClaudeDecoded` gains `rejectedWindows: ReadonlyArray<Window>`.
3. **Classification.** A Claude attempt is `RateLimited` with
   `rejectedWindows` when its final `result` has `is_error` true,
   `api_error_status` 429, `api_error_type` `rate_limit_error` and
   `api_error` `usage_limit_reached` (owner, review M2: a transient 429
   the client retries itself must not count), whatever its `subtype`
   and exit code. Precedence: a signal (`Crashed`) first, then a
   malformed line (`Unclassified`), then this rule, then today's rules.
   Every other result with `is_error` true stays `Unclassified`.
4. **Status** (review I6). `StatusReport` gains `rateLimited`: `None`,
   or, when the open session's last attempt is `RateLimited`,
   `Some({ opId, role, windows, backUp })`, where `backUp` is the
   back-up target status already reports for that position (the
   preceding step's op, or `open`) as the command
   `back-up <target> --note <reason> --attest`. Rendered in the
   machine-readable report like the rest, and in the facade README.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A real successful result line with `"api_error_status": null` still classifies `Success`. | A decoder that requires a number. |
| The Pinnule stream's last events (a fixture with no credential) classify `RateLimited` with `[fiveHour]`. | The same result with `api_error` other than `usage_limit_reached`, or `api_error_status` 500, or `api_error_type` other than `rate_limit_error` (each `Unclassified`). |
| A rejected event followed by a result with `is_error` false is `Success`. | Classifying by the event alone. |
| An earlier rejected event and a later allowed one give `RateLimited` with `[]`; a `seven_day` rejection maps to `weekly`; an unknown window name is ignored. | Any rejected event anywhere in the stream. |
| A leader killed by a signal with the 429 result is `Crashed`; a malformed line with the 429 result is `Unclassified`. | Exit by code, no malformed line. |
| `status` after a `RateLimited` attempt of each role reports `rateLimited` with the windows and the back-up command; after any other outcome it is `None`. | A session whose last attempt succeeded. |
| `back-up` to the reported target after a `RateLimited` correction restores the tree and refunds the round, as today (no rule changed). | `back-up --keep-count` (still counted). |
| The existing `claude-rate-limited` fixture (a rejected event with no 429 result) still classifies `Unclassified`, and `rateLimitedIsCloseOnly` stays as it is; fix only the fixture's comment, which now describes the counterexample. | — |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the review beside this file, the two streams' last lines, and
   `src/format/claude.ts`, `src/program/client-output.ts`,
   `src/features/step-outcome.ts`, `src/program/status.ts`,
   `src/domain/outcomes.ts`, `window.ts`, `holds.ts`, and their tests,
   with `test/fixtures/clients/claude-rate-limited.ts` and
   `test/program/session-commands.test.ts`.
3. Test-first. `bun run docs` and `bun run check`.
4. Documentation: the Format, Features and Program READMEs (including
   Features README's line that `RateLimited` is never produced) and the
   facade README's `status` section. Do not edit `CHANGELOG.md`; the
   coordinator writes the 0.2.2 entry on the release branch.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why. Expected: the
  `new ClaudeDecoded({...})` literals gaining `rejectedWindows`.
- New tests must not use the session harness's fields added after v0.2.1
  (`warned`, `testRoots`, `repositoryRoot`), and nothing may import a
  module added by dogfood-10 or 11, so the change cherry-picks onto v0.2.1.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never read
  or print a credential.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, each existing test
changed and why, and anything you were unsure about.
