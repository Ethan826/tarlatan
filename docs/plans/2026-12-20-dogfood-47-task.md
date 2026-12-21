# dogfood-47: the task review lists paths the implementer cannot use

Owner approval (2026-12-20): the queue's small items, combined into one
session ("One combined task"). Two reports of a task that asked an
editor for something its sandbox forbids:

- durable-effect's coordinator, de-21 (session `mxuslkel-5oqftn`,
  implement 1, op `mxuslvz8-qowrw8`): task ruling 12 told the
  implementer to read `~/.claude/skills/effect-v4/SKILL.md`, outside the
  worktree; both reads were refused ("Permission to use Read has been
  denied because Claude Code is running in don't ask mode") and the
  launch was lost. The Codex task review before it did not flag the
  path.
- Heald's coordinator, feedback item 6: a task that requires an edit to
  `AGENTS.md` cannot be finished by an editor, since `AGENTS.md` is a
  protected name (`src/domain/protected-names.ts:28-36`) and an attempt
  that changes it is discarded (Codex editing design D2). Heald makes
  such edits at landing.

## The problem, as the code stands (91fe65e)

- `src/format/task-review-brief.ts:59-73`: question 1 already asks
  whether every input is inside the worktree, but the reviewer must find
  the paths itself in prose, and in de-21 it did not.
- Nothing in the brief names the protected names, so a reviewer cannot
  check a required edit against them without knowing the list.

## The task

Make `tl task review` compute two lists from the task file's text and
the text of every task ruling in force that the brief already includes,
and give them to the reviewer in a new brief section, with an instruction to
judge each entry: paths the task cites outside the worktree, and paths
the task cites that have a protected name as a component. tl decides
nothing itself; the reviewer judges each entry in its findings.

## Input domain

- Any task file the task review already accepts (UTF-8, its size
  limit). Its text may hold paths in prose, in backticks, in fenced
  blocks, in links, or not at all.
- A path candidate is a token that starts with `/` or `~/` (absolute
  or home-relative), or a relative token that contains a `/` or is a
  bare protected name. Tokens are split on whitespace and on the
  characters `` ` ``, `"`, `'`, `(`, `)`, `<`, `>`, `[`, `]` and `,`; a
  trailing `.`, `:` or `;` and a `:<line>` or `:<line>-<line>` suffix are
  removed. A token with a URL scheme (`<letters>://`) is never a
  candidate.

## Rulings (settled)

1. (owner, 2026-12-20) Outside the worktree: an absolute or
   home-relative candidate whose lexical normalization is not the
   worktree root or under it, component by component (so
   `<worktree>-other/x` is outside). `~/` expands with tl's own `HOME`
   as tl read it at start (never the reviewer's temporary `HOME`, which
   `src/features/review-temporary-environment.ts:40-51` sets for Codex);
   with no `HOME`, every `~/` candidate is listed as outside. `~user/`
   is not a candidate. No file system access decides it: a path that
   does not exist is still listed, and no link is followed. Relative
   candidates are inside by definition.
1a. (owner, 2026-12-20) The scan covers the task file and every task
   ruling in force that the brief includes
   (`src/program/task-review-stage.ts:80-87`); a path found in both is
   listed once.
1b. (owner, 2026-12-20) The rule is the same for both editing clients:
   the implementer is drawn after the task review, so a task must not
   depend on reading outside the worktree even though a Codex editor
   can (`src/format/codex-editing-config.ts:130-137`). The section's
   instruction says so.
2. (coordinator) Protected: a candidate, of any kind, one of whose
   path components equals a protected name in any letter case
   (`protectedNames`, the same list and comparison the protected-path
   check uses; reuse its comparison, do not copy it).
3. (coordinator) The brief gains one section, "Paths to check", placed
   right before "Questions", with two lists, each sorted, without
   duplicates, every path written as the task wrote it: "Outside the
   worktree" and "With a protected name". An empty list reads `none`.
   The section ends with this instruction: "For each path listed, say
   whether the implementer must read it or change it. Either client may
   be drawn to implement, so treat a path outside the worktree as one
   it cannot read, and a protected path as one it cannot change. Each
   one it must use is a finding. A path cited only as a source or for
   the record is not." Question 1's wording is unchanged.
4. (coordinator) The same section goes into both clients' task-review
   briefs. No other byte of either brief changes; the session review
   and editing briefs are unchanged.
5. (owner, 2026-12-20) No new refusal and nothing new recorded: no
   event, field, exit code or log format change, and `tl task review`'s
   stdout and stderr are unchanged. The section counts toward the
   brief's existing byte limit (`src/program/task-review-stage.ts:113-119`),
   so a task that now overflows gets the existing
   `TaskReviewBriefTooLarge` refusal.
5a. (coordinator, task review F7) Layers: the classification is pure
   (Features or Format), taking the text, the worktree path and the
   home as values; Program passes the recorded worktree and tl's `HOME`;
   rendering is its own function in Format. Keep the module and
   declaration limits and the layer rules of `eslint.rules.layers.js`.
6. (coordinator) Documentation in the same change: the README's
   `task review` paragraph, `docs/coordinating.md` (task review
   section), the Format README, and a `CHANGELOG.md` "Unreleased" entry.
   On the roadmap, mark the out-of-worktree read item (durable-effect
   de-21) and Heald feedback item 6 done by dogfood-47.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a task citing `~/.claude/skills/effect-v4/SKILL.md`, `/Users/x/elsewhere/file.ts:12` and a worktree path `<worktree>/src/a.ts` lists the first two under "Outside the worktree", written as the task wrote them less the `:12` suffix, and leaves the third out | inside paths listed, `~` left unexpanded, or the spelling rewritten |
| 2 | `<worktree>/../sibling/f`, `<worktree>/x/../../y` and `<worktree>-other/x` are outside; `<worktree>/x/../y` and `<worktree>` itself are inside, judged lexically with no file read | `..` not normalized, a prefix match, or the disk consulted |
| 3 | `~/a` expands with the `HOME` given; with no `HOME` it is listed as outside; `~user/a` and a bare `~` are not candidates | the reviewer's temporary `HOME` used, or `~user` treated as a home path |
| 4 | `AGENTS.md`, `docs/AGENTS.md`, `./agents.md`, `.claude/settings.json` and `/abs/.github/CLAUDE.md` are listed under "With a protected name"; `AGENTS.mdx` and `src/agents/x.ts` are not | a substring match, or letter case not folded |
| 5 | paths are found in prose, backticks, fenced blocks and Markdown links; a trailing `.`, `:` or `;` is removed; `https://example.com/a/b` and `file:///x` are not candidates | a URL listed, fenced text skipped, or punctuation kept |
| 6 | a path that appears only in a task ruling in force is listed; one in both the task and a ruling is listed once | rulings not scanned, or duplicates |
| 7 | each list is sorted and deduplicated, an empty list reads `none`, and the instruction text is exactly ruling 3's | duplicates, or a missing instruction |
| 8 | each client's task-review brief holds the section once, right before "Questions"; every other byte matches today's, for a task with paths as for one without (expected texts written out in the test) | the section in only one client's brief, or other bytes changed |
| 9 | session review and editing briefs are byte-identical to today's | the section leaking into other briefs |
| 10 | a task just under today's limit whose section pushes it over is refused `TaskReviewBriefTooLarge`, as an over-limit task is today; with lists populated or empty, the recorded events and the command's output are as today | a new refusal kind, or the limit ignoring the section |

## Rules

- Do not loosen, delete or skip an existing test. Task-review brief
  goldens and the section-adjacency assertions (among them
  `test/format/denials.test.ts:216-218`) change only by the new section,
  to exact new expectations; the byte-limit tests keep their contracts.
  Name each changed test in the handoff with why.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json` or `bun.lock`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes;
  where the implementer cannot run the suite, the handoff says so and
  lists the tests it wrote or changed.
- The handoff lists every file changed and why, and which test covers
  each row.

## Task review

Codex task review `mxwf79vm-zg9j4e` (2026-12-20, at the task's first
commit) requested changes with seven findings, each checked against the
code. The owner settled F1 (the section counts toward the byte limit,
ruling 5, row 10), F2 (rulings are scanned, ruling 1a, row 6) and F3/F4
(home expansion and one rule for both clients, rulings 1 and 1b, row
3). F5: rows 1 to 5 discriminate. F6: the Rules name the adjacency
tests. F7: ruling 5a.

### Session record (mxwj5nkx-z8396t, 2026-12-20)

Not enrolled in the study: its implementer draw was refused because
wave w1's cap of 12 implementer draws was reached, and the owner chose
the usual roles (an `opt-out` with that reason is in the measurement
log). Opened on `c15b12a` with task rulings T1 to T7; Codex
(`gpt-6.2-sol`) implemented and corrected, Claude (Opus 5.5) reviewed.
Claude cost $1.69 (reviews $0.47, $0.69 and $0.53); Codex used its
plan.

- Implement (Codex): `tl check` `mxwjpbgz-3v2wcs` passed (the suite took
  593 s at a load average near 59).
- Review 1 (Claude, whole): 1 minor; the implementer deleted the
  module's header and two doc comments of `task-review-brief.ts` to stay
  under the 250-line limit. Correction 1 (Codex) restored them and moved
  code out; `tl check` passed.
- Review 2 (Claude): 1 minor; the roadmap marked a Waxwing item done
  under Heald's name. Correction 2 (Codex) fixed the attribution; `tl
  check` passed.
- Review 3 (Claude, whole): clean, the gate. Closed finished by the
  owner: 2 built-in rounds, no grants.

A coordinator error: a refused draw's empty output was committed and
pushed as the receipt (0863f56, removed in c15b12a); the steps are now
chained so a refused draw commits nothing.

The account's one landing difference is the roadmap: the landed file also
holds the Skills field notes (927e525), committed outside the session.
