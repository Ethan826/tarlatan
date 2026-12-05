// `task ruling add` on the recorded target (dogfood-19 owner ruling 5;
// finding F9): with a binding it settles its target as `step-ended` does,
// so a configured ledger directory whose parent cannot be searched, and a
// configuration naming another target, do not stop it, and the other
// target's directories are left as they were; with no binding it still
// creates the log on first use, recording no binding.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { chmodSync, existsSync, mkdirSync } from "node:fs"
import { TaskRulingAdded } from "../../src/domain/events.ts"
import { bindingPath } from "../../src/program/target-binding.ts"
import { filesOf } from "../facade/state-snapshot.ts"
import { makeRepo } from "../runtime/git-repo.ts"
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

/** `task ruling add` on the layout's task with `text`. */
const rulingWords = (layout: Layout, text: string) => [
  "task",
  "ruling",
  "add",
  "--task",
  layout.taskFile,
  "--text",
  text,
]

/** A task ruling's text. */
const textOf = (added: TaskRulingAdded) => added.text

/** The texts of the task rulings in the layout's log, in order. */
const rulingTexts = (layout: Layout) =>
  Effect.map(loggedEvents(layout), (events) =>
    Arr.map(Arr.filter(events, Schema.is(TaskRulingAdded)), textOf),
  )

/**
 * `locked` made with no permission for the length of `use`, and given its
 * owner's permission back afterwards, so the layout can be removed.
 */
const whileLocked = <A, E>(locked: string, use: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      mkdirSync(locked)
      mkdirSync(`${locked}/ledger`)
      chmodSync(locked, noAccess)
    }),
    () => use,
    () =>
      Effect.sync(() => {
        chmodSync(locked, ownerOnly)
      }),
  )

/**
 * Finding F9: the binding's ledger directory is searchable, the
 * configured one's parent is not. Resolving the configured ledger
 * directory fails here; the recorded target does not.
 */
const unsearchableConfiguredLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      const locked = `${layout.root}/locked`
      writeConfig(layout, configOf(layout, { ledgerDir: `${locked}/ledger` }))
      yield* whileLocked(
        locked,
        succeeded(layout, rulingWords(layout, "Past the lock.")),
      )
      expect(yield* rulingTexts(layout)).toEqual(["Past the lock."])
    }),
  )

/**
 * A configuration naming another target, every path of it searchable:
 * the ruling goes to the recorded target's log, and nothing of the other
 * target is made or changed. Comparing the configuration with the
 * binding fails here with `TargetMismatch`.
 */
const otherTargetConfigured = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      yield* makeRepo(layout.root, "owner2")
      const otherLedger = `${layout.root}/ledger2`
      const otherSupervisor = `${layout.root}/supervisor2`
      mkdirSync(otherLedger)
      writeConfig(
        layout,
        configOf(layout, {
          projectId: "beta",
          ownerCheckout: `${layout.root}/owner2`,
          supervisor: { path: otherSupervisor, name: "u" },
          ledgerDir: otherLedger,
        }),
      )
      const before = [filesOf(`${layout.root}/owner2`), filesOf(otherLedger)]
      yield* succeeded(layout, rulingWords(layout, "On the recorded one."))
      expect(yield* rulingTexts(layout)).toEqual(["On the recorded one."])
      expect([filesOf(`${layout.root}/owner2`), filesOf(otherLedger)]).toEqual(
        before,
      )
      expect(existsSync(otherSupervisor)).toBe(false)
    }),
  )

/**
 * With no binding the command still creates the log on first use, under
 * the configured layout, and records no binding.
 */
const firstUseWithoutBinding = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      expect(existsSync(`${layout.state}/log.sqlite`)).toBe(false)
      yield* succeeded(layout, rulingWords(layout, "First."))
      expect(yield* rulingTexts(layout)).toEqual(["First."])
      expect(existsSync(bindingPath(layout.state))).toBe(false)
    }),
  )

/**
 * Finding F1 of review mxaktamk-op9wq8: the task file is inspected before
 * anything else. On first use, a missing task and a directory each fail
 * with `NotARegularFile` and status 1, and leave the existing state
 * directory empty and a configured state directory that does not exist
 * uncreated. Settling the target or opening the log first fails here.
 */
const firstUseRefusedCreatesNothing = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const directory = `${layout.root}/a-directory`
      mkdirSync(directory)
      const tasks = [`${layout.root}/missing.md`, directory]
      const fresh = `${layout.root}/state-fresh`
      const words = (task: string) => [
        "task",
        "ruling",
        "add",
        "--task",
        task,
        "--text",
        "R.",
      ]
      const refusedOn = (task: string) =>
        Effect.map(cli(layout, words(task)), (run) => [
          run.status,
          failureTag(run),
          run.out,
        ])
      const refused = [1, "NotARegularFile", []]
      expect(yield* Effect.forEach(tasks, refusedOn)).toEqual([
        refused,
        refused,
      ])
      writeConfig(layout, configOf(layout, { stateDir: fresh }))
      expect(yield* Effect.forEach(tasks, refusedOn)).toEqual([
        refused,
        refused,
      ])
      expect(filesOf(layout.state)).toEqual([])
      expect(existsSync(fresh)).toBe(false)
    }),
  )

describe("task ruling add on the recorded target", () => {
  it.effect(
    "inspects the task first: a refused first use creates no state",
    firstUseRefusedCreatesNothing,
    endToEndMillis,
  )
  it.effect(
    "runs past a configured ledger directory whose parent cannot be " +
      "searched",
    unsearchableConfiguredLedger,
    endToEndMillis,
  )
  it.effect(
    "appends to the recorded target's log under a configuration naming " +
      "another target",
    otherTargetConfigured,
    endToEndMillis,
  )
  it.effect(
    "creates the log on first use with no binding",
    firstUseWithoutBinding,
    endToEndMillis,
  )
})
