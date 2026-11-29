# Dogfood-8b2: review the finished dogfood-8b (second session)

## Read this first: the worktree already holds dogfood-8b

This is the second session for [dogfood-8b](2026-11-29-dogfood-8b-task.md)
(the session line, the retry and back-up events, the hold, `retry`). Its
change is in the worktree, uncommitted. Session `mx159xi3-budy81` ran an
implement, six corrections (the owner granted four rounds beyond the
default two) and six reviews; after correction 6 the owner's check
passed, 2,168 of 2,168 tests. Its seventh review could not run: Codex
reached its usage limit and the review came back unclassified, which
the running release cannot retry, so the session closed abandoned with
the worktree kept. Every finding of review 6 is settled: F1 was
overruled by the owner's ruling below, and correction 6 did F2.

The rulings of the dogfood-8b task still hold, and so do the owner's
rulings of the first session, recorded again in this session with
`ruling add`:

- Review 5 F1: the order in which refusals are reported is not
  specified. A busy shared ledger may be reported as `LedgerBusy` before
  a held restore is seen; both refuse, nothing is lost, and the owner
  retries when the ledger is free.
- Review 5 F2: `RestoreHeld` is a deliberate refusal, so a launch refused
  for a held restore expires armed waivers as every refusal does under
  the existing waiver rule; the held session's log may gain
  `WaiverExpired`.
- Review 6 F1: the line's property test generates logs that are
  production-shaped in every event and field the line and the fold
  read: attempts, outcomes, handoffs, kept snapshots, retry and back-up
  requests and results, rulings, overrules, grants and rejections.
  Admission events (the worktree record, quota readings, waivers) are
  outside its input domain; the launch and admission tests cover them.

## Task

Make no change unless a check fails. Read `AGENTS.md`, then run
`bun run docs` and `bun run check`. If both pass, change nothing and
write a handoff that says so and lists the files the worktree changes
against its base (`git status`). If one fails, fix only what it reports,
within the dogfood-8b task's rules, and list each change.

## Rules

- Do not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or anything
  under `.claude/`. Do not delete, skip or loosen any test.
- Do not commit; run no `git` command other than `git status` and
  `git diff`.
