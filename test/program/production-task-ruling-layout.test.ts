// `task ruling add` and the layout `exitTarget` checks (dogfood-19 owner
// ruling 5; findings F2 and F3 of review mxalij1t-d0blwu): the task file
// is inspected before the target is settled, so a missing task under a
// layout `exitTarget` refuses still fails with `NotARegularFile`; and
// with a binding, the recorded layout is still checked, so a recorded
// ledger directory whose parent cannot be searched stops it with
// `LayoutRefused` and no ruling appended, though the configured ledger
// directory is searchable.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { chmodSync, mkdirSync } from "node:fs"
import { TaskRulingAdded } from "../../src/domain/events.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { cli, failureTag, succeeded } from "./production-harness-run.ts"

/** No permission at all: the directory can be neither read nor searched. */
const noAccess = 0o000

/** Owner read, write and search. */
const ownerOnly = 0o700

/** `task ruling add` on `task` with a fixed text. */
const rulingWords = (task: string) => [
  "task",
  "ruling",
  "add",
  "--task",
  task,
  "--text",
  "R.",
]

/** A run's status, failure tag and stdout, for one comparison. */
const refusalOf = (layout: Layout, task: string) =>
  Effect.map(cli(layout, rulingWords(task)), (run) => [
    run.status,
    failureTag(run),
    run.out,
  ])

/** The task rulings in the layout's log. */
const rulingsOf = (layout: Layout) =>
  Effect.map(loggedEvents(layout), Arr.filter(Schema.is(TaskRulingAdded)))

/** Makes `locked` and its `ledger` directory; returns the latter. */
const lockedLedger = (locked: string) => {
  mkdirSync(locked)
  mkdirSync(`${locked}/ledger`)
  return `${locked}/ledger`
}

/**
 * `locked`, which already exists, made unsearchable for the length of
 * `use` and given its owner's permission back afterwards, so the layout
 * can be removed.
 */
const whileUnsearchable = <A, E>(locked: string, use: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      chmodSync(locked, noAccess)
    }),
    () => use,
    () =>
      Effect.sync(() => {
        chmodSync(locked, ownerOnly)
      }),
  )

/**
 * Finding F2: on first use, a configured ledger directory whose parent
 * cannot be searched, so `exitTarget` refuses the layout. With the task
 * present the command fails with `LayoutRefused`, which shows the
 * fixture is refused; with the task missing it fails with
 * `NotARegularFile`. Settling the target before inspecting the task file
 * fails here.
 */
const missingTaskBeforeRefusedLayout = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const locked = `${layout.root}/locked`
      writeConfig(layout, configOf(layout, { ledgerDir: lockedLedger(locked) }))
      const runs = yield* whileUnsearchable(
        locked,
        Effect.all([
          refusalOf(layout, layout.taskFile),
          refusalOf(layout, `${layout.root}/missing.md`),
        ]),
      )
      expect(runs).toEqual([
        [1, "LayoutRefused", []],
        [1, "NotARegularFile", []],
      ])
    }),
  )

/**
 * Finding F3: the binding records a ledger directory under `locked`; the
 * configuration then names the layout's own, searchable ledger directory,
 * and `locked` is made unsearchable. The recorded layout is checked, so
 * the command fails with `LayoutRefused` and appends nothing. Skipping
 * the recorded layout's check, or checking the configured one, fails
 * here.
 */
const unsearchableRecordedLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const locked = `${layout.root}/locked`
      writeConfig(layout, configOf(layout, { ledgerDir: lockedLedger(locked) }))
      yield* succeeded(layout, ["worktree", "create"])
      writeConfig(layout, configOf(layout))
      const run = yield* whileUnsearchable(
        locked,
        refusalOf(layout, layout.taskFile),
      )
      expect(run).toEqual([1, "LayoutRefused", []])
      expect(yield* rulingsOf(layout)).toEqual([])
    }),
  )

describe("task ruling add and the layout exitTarget checks", () => {
  it.effect(
    "fails on a missing task before refusing the layout",
    missingTaskBeforeRefusedLayout,
    endToEndMillis,
  )
  it.effect(
    "refuses a bound ruling whose recorded ledger directory's parent " +
      "cannot be searched",
    unsearchableRecordedLedger,
    endToEndMillis,
  )
})
