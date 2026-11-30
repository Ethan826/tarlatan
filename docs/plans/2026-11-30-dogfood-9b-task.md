# Dogfood-9b: a login line without double quotes (v0.2.1)

## Task

A patch for v0.2.1 (owner ruling of 2026-11-30). When the reviewer's
login is missing, tarlatan gives the owner one line to run:

```
HOME=<home> CODEX_HOME=<codex home> codex -c 'cli_auth_credentials_store="file"' login
```

`codexLoginCommand` builds it (`src/program/codex-home.ts:87`). The
owner sees it as a JSON string: on stderr inside `CodexLoginMissing`,
and in `status` as `codexLogin.command`. JSON shows each `"` as `\"`, so
the displayed text differs from the line itself, and the READMEs warn
not to paste it (`src/facade/README.md:75`). On 2026-11-30 Waxwing's
owner pasted the line and Codex refused it: "a value is required for
'--config <key=value>' but none was supplied". The cause is not
confirmed. That error means `-c` received no argument at all, which
escaping alone would not cause; Waxwing's own note says "quotes or a
line break mangled in the paste". The form without quotes,
`-c cli_auth_credentials_store=file`, worked, and the login it made was
a regular file (status showed `CodexLoginPresent`). Source:
`~/Desktop/tarlatan-feedback/waxwing.md`, "2026-11-30: switch to
v0.2.0", item 1. The fresh task review is
[beside this file](2026-11-30-dogfood-9b-task-review.md); its findings
are folded in below.

This task removes the double quotes, so that for an ordinary state
directory the displayed text and the line are the same. It claims
nothing about line breaks in a paste.

### Input domain

The login line as `codexLoginCommand` builds it, for any state
directory the configuration decoder accepts, displayed through
`CodexLoginMissing` on stderr and through `status`. A path with an
apostrophe, `"`, `\` or a control character still shows differently in
JSON: `shellWord` writes an apostrophe as `'\''`
(`src/format/shell-word.ts:17`), and JSON escapes the backslash. For
those paths the READMEs keep the `jq -r .codexLogin.command` route.

Codex is expected to take `-c cli_auth_credentials_store=file` as the
string `file`: a `-c` value that is not valid TOML is used as a literal
(`research/live/l3-subset/plan.md:229`, from an earlier version's
`codex --help`), and Waxwing's login made with this form on 0.170.0 was
a file. No repository probe on 0.170.0 confirms the parsing; say so in
the TSDoc.

The review argv (`codexReviewArgv`, `src/domain/profiles.ts`) passes
`'cli_auth_credentials_store="file"'` as one argument, with no shell and
no JSON display. It is outside this task and must not change.

### Owner rulings for this task (do not reopen)

1. **The line.** `codexLoginCommand` prints
   `-c cli_auth_credentials_store=file`. Everything else in the line is
   unchanged, including how each path becomes one shell word.
2. **Quoting.** `shellWord` is unchanged. A path that needs quoting
   keeps single quotes, and an apostrophe in it still gains a `\`.
3. **The review argv is unchanged**, as verified on 2026-11-29.
4. **Docs.** Every passage that quotes the old line shows the new one.
   The warnings about escaped quotes are narrowed: for a state
   directory without an apostrophe, `"`, `\` or control character, the
   displayed line can be pasted as shown; for any other, use the
   decoded line from `jq -r .codexLogin.command`. No README states a
   cause for Waxwing's failure.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| For plain paths the line is exactly `HOME=<home> CODEX_HOME=<codex home> codex -c cli_auth_credentials_store=file login`. | A test that checks the line contains `login` (as `test/program/codex-home.test.ts:53` does; it may stay, but it is not this test). |
| For plain paths the line holds no `"` and no `\`, so `JSON.stringify(line)` equals the line wrapped in `"`. | The old line, which holds `"`. |
| For the apostrophe path (`owner's state dir`, `test/program/codex-home-login.test.ts:120`), each path is still one shell word, the `loginCommandQuoted` shell run gives `-c\ncli_auth_credentials_store=file\n` in place of the old value, and `JSON.stringify(line)` differs from the line in quotes. | A plain path only. |
| A plain-path shell run through the existing `shellRun` splits into the expected words. | The apostrophe path only. |
| The raw stderr text of `review` with no login, not decoded, contains the exact literal line `HOME=${paths.home} CODEX_HOME=${paths.codexHome} codex -c cli_auth_credentials_store=file login` (the harness's paths are plain, `test/program/production-harness.ts:144`). | `toContain("cli_auth_credentials_store")`, which the old line passes (`test/program/production-review.test.ts:86`). |
| `status`'s `codexLogin.command` equals that literal string. | A comparison against `codexLoginCommand(paths)` itself (`test/program/production-status-codex.test.ts:63`, `test/facade/status-read-only.test.ts:134`), which passes whatever the line is. |
| The review argv is byte-for-byte as before. | None: its golden test (`test/domain/profiles.test.ts:60-80`) stays untouched. |

### Steps

1. Read `AGENTS.md` first and follow it. The skills it names are
   vendored in `.claude/skills/`; load them before writing code. Do not
   edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or anything under
   `.claude/`.
2. Read `src/program/codex-home.ts`, `src/format/shell-word.ts`,
   `src/program/production-status.ts`, `README.md`,
   `src/facade/README.md`, `src/program/README.md`, and the tests
   `test/program/codex-home-login.test.ts`, `codex-home.test.ts`,
   `production-review.test.ts`, `production-status-codex.test.ts`,
   `review-environment.test.ts`, `production-harness.ts`,
   `test/facade/status-read-only.test.ts` and
   `test/domain/profiles.test.ts`.
3. Make the change test-first. Run `bun run docs` and `bun run check`;
   the docs build must finish with no warnings.
4. Rewrite, within ruling 4: `README.md:42` and `:45`,
   `src/facade/README.md:72`, `:75-78` and `:85`,
   `src/program/README.md:50`, and the TSDoc at
   `src/program/codex-home.ts:79-86`, which should say that the login
   line and the review argv both set the string `file`, in different
   spellings, and that the parsing of the unquoted form on 0.170.0 rests
   on Waxwing's login, not on a probe. Leave `src/domain/README.md:262`,
   `src/domain/profiles.ts`, `CHANGELOG.md`, `research/` and `docs/plans/`
   alone.
5. README prose passes the prose gate (`bun run prose`, inside `bun run
   check`); AGENTS.md also asks for the humanizer skill on README prose.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you changed and why. Expected:
  the literal comparisons at `test/program/codex-home-login.test.ts:85`
  and `:145` and `test/program/review-environment.test.ts:102`;
  `test/program/production-review.test.ts:86` is strengthened, not
  replaced; the status tests gain the literal comparison beside their
  existing one.
- In new code use the Effect modules, never native array or string
  methods; named numbers.
- No lint-disable comments, casts, non-null assertions, or changes to
  lint configuration, check scripts, `package.json`, `bun.lock`,
  `CHANGELOG.md` or CI. The coordinator writes the CHANGELOG entry and
  the version.
- Do not commit; run no `git` command other than `git status` and
  `git diff` (`bun run check` runs `git ls-files` itself, which is
  fine). Do not run `codex`, and never read or print a credential file.

### Done when

`bun run docs` and `bun run check` pass in your step, the owner's
`bun run test` passes after it, and every fact in the table has a test
that would fail on its counterexample. End with a handoff listing every
file changed, the line as built for a plain and an apostrophe path,
each existing test changed and why, and anything you were unsure about.
