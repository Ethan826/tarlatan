# Dogfood-9b task review (2026-11-30)

A fresh Opus reviewer, read-only, no git and no clients, 79,021 tokens,
read the first draft of [the task](2026-11-30-dogfood-9b-task.md)
against the code, tests, READMEs, CHANGELOG, `web/`, `site/` and
`research/`. The coordinator checked findings 1, 3 and 6 against the
code (`src/format/shell-word.ts:17`, `test/program/production-review.test.ts:86`,
`test/program/codex-home-login.test.ts:145`) and folded every finding
into the task.

1. Blocking. "Either can be pasted" was false for a path with an
   apostrophe: `shellWord` writes it as `'\''`, and JSON shows the
   backslash as `\\`. The configuration decoder also accepts `"`, `\`
   and control characters in a path. Fix: the claim is limited to paths
   without those characters, and the `jq -r` route stays in the
   READMEs for the rest.
2. Blocking. The stated cause did not match the error. "A value is
   required for '--config'" means `-c` got no argument at all, which
   escaping alone would not cause; the source says "quotes or a line
   break mangled in the paste". Fix: the cause is stated as unconfirmed,
   and the change claims only to remove the escaping risk.
3. Important. No test checked the displayed text: the stderr test used
   `toContain("cli_auth_credentials_store")`, and the status tests
   compared against `codexLoginCommand(paths)` itself. Fix: tests on the
   raw stderr text and on `status` against the literal line.
4. Important. Passages to change that the draft did not name:
   `README.md:42` and `:45`, `src/facade/README.md:72`, `:75-78` and
   `:85`, `src/program/README.md:50`, and the TSDoc at
   `src/program/codex-home.ts:79-86`.
5. Important. The claim that 0.170.0 reads `=file` as the string
   `file` rests on `research/live/l3-subset/plan.md:229` (an earlier
   version's help text) and Waxwing's report; no repository probe on
   0.170.0 confirms it. Fix: cite both and say so.
6. Important. The shell-split test already exists
   (`loginCommandQuoted`, `test/program/codex-home-login.test.ts:121-147`);
   the draft read as if it were new. Fix: update it, and add a run for a
   plain path.
7. Minor. The list of tests to change was vague. Fix: listed.
8. Minor. Row 2's counterexample was a case that should pass. Fix:
   replaced with the old line.
9. Minor. Gate details: the prose gate and the humanizer pass for
   README prose, `bun run check` running `git ls-files` internally, and
   a docs build with no warnings. Fix: named in the task.
