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
give them to the reviewer in a new brief section, with an instruction to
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

1. (coordinator) Outside the worktree: an absolute or home-relative
   candidate (`~` expanded to the reviewing user's home) whose lexical
   normalization is not the worktree root or under it. No file system
   access decides it: a path that does not exist is still listed, and no
   link is followed. Relative candidates are inside by definition.
2. (coordinator) Protected: a candidate, of any kind, one of whose
   path components equals a protected name in any letter case
   (`protectedNames`, the same list and comparison the protected-path
   check uses; reuse its comparison, do not copy it).
3. (coordinator) The brief gains one section, "Paths to check", placed
   right before "Questions", with two lists, each sorted, without
   duplicates, every path written as the task wrote it: "Outside the
   worktree" and "With a protected name". An empty list reads `none`.
   The section ends with this instruction: "For each path listed, say
   whether the implementer must read it (outside the worktree it
   cannot) or change it (a protected path it cannot). Each one it must
   is a finding. A path cited only as a source or for the record is
   not." Question 1's wording is unchanged.
4. (coordinator) The same section goes into both clients' task-review
   briefs. No other byte of either brief changes; the session review
   and editing briefs are unchanged.
5. (coordinator) Nothing is refused and nothing new is recorded: no
   event, field, exit code or log format change. `tl task review`'s
   stdout and stderr are unchanged.
6. (coordinator) Documentation in the same change: the README's
   `task review` paragraph, `docs/coordinating.md` (task review
   section), the Format README, and a `CHANGELOG.md` "Unreleased" entry.
   On the roadmap, mark the out-of-worktree read item (durable-effect
   de-21) and Heald feedback item 6 done by dogfood-47.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a task citing `~/.claude/skills/effect-v4/SKILL.md`, `/Users/x/elsewhere/file.ts:12` and a worktree path `<worktree>/src/a.ts` lists the first two (as written, suffix removed) under "Outside the worktree", and leaves the third out | inside paths listed, or `~` not expanded |
| 2 | `<worktree>/../sibling/f` and `<worktree>/x/../../y` are outside; `<worktree>/x/../y` is inside, judged lexically with no file read | `..` not normalized, or the disk consulted |
| 3 | `AGENTS.md`, `docs/AGENTS.md`, `./agents.md`, `.claude/settings.json` and `/abs/.github/CLAUDE.md` are listed under "With a protected name"; `AGENTS.mdx` and `src/agents/x.ts` are not | a substring match, or letter case not folded |
| 4 | a path in prose, in backticks, in a fenced block and in a Markdown link is found; `https://example.com/a/b` is not | a URL listed, or fenced text skipped |
| 5 | each list is sorted and deduplicated, an empty list reads `none`, and the instruction text is exactly ruling 3's | duplicates, or a missing instruction |
| 6 | the Codex and the Claude task-review briefs each hold the section once, right before "Questions", and are otherwise byte-identical to today's (asserted against expected texts written out in the test) | the section in only one client's brief, or other bytes changed |
| 7 | session review and editing briefs are byte-identical to today's | the section leaking into other briefs |
| 8 | a task with no candidates gives both lists as `none`, and a task review's events and exit code are unchanged | a refusal or a new event |

## Rules

- Do not loosen, delete or skip an existing test. Task-review brief
  goldens change only by the new section; name each changed test in the
  handoff with why.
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
