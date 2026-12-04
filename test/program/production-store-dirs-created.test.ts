// The state and ledger directories through the production composition
// (dogfood-1 finding): a command that writes state creates a missing
// state directory before it records the binding and a missing ledger
// directory before it opens the ledger, each one directory with mode 0700,
// when the parent exists, and judges both before it makes either (owner
// finding F7, dogfood-2). A missing parent, or a file at the path, is
// refused with the path named and nothing created; an owner exit refuses
// the file before it reads the binding (owner finding F2, dogfood-2). A
// symbolic link to a directory is followed and a dangling one stays
// `LayoutRefused` (owner ruling, dogfood-2). A ledger directory directly
// inside a missing state directory is made after it; one two levels below
// is refused (owner ruling F12, dogfood-2). `status` creates neither and
// still reports `StateMissing`.

// The state and ledger directories through the production composition
// (dogfood-1 finding): a command that writes state creates a missing
// state directory before it records the binding and a missing ledger
// directory before it opens the ledger, each one directory with mode 0700,
// when the parent exists. A missing parent is refused with the path named
// and nothing created, and both directories are judged before either is
// made, for `worktree create` and an owner close (owner finding F7,
// dogfood-2).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { existsSync } from "node:fs"
import { cli, failureTag, succeeded } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withLayout } from "./production-harness-layout.ts"
import {
  privateMode,
  modeOf,
  freshDirectories,
  configNaming,
} from "./production-store-dirs-fixtures.ts"

const createdOnFirstUse = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { state, ledger } = freshDirectories(layout)
      const config = configNaming(layout, state, ledger)
      yield* succeeded(layout, ["worktree", "create"], { config })
      expect(modeOf(state)).toBe(privateMode)
      expect(modeOf(ledger)).toBe(privateMode)
      expect(existsSync(`${state}/target-binding.json`)).toBe(true)
      expect(existsSync(`${ledger}/ledger.sqlite`)).toBe(true)
      expect(existsSync(layout.supervisor)).toBe(true)
    }),
  )

const missingParentRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/absent/state`
      const run = yield* cli(layout, ["worktree", "create"], {
        config: configNaming(layout, state, layout.ledgerDir),
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryParentMissing",
      ])
      expect(Arr.join(run.err, "\n")).toContain(state)
      expect(existsSync(`${layout.root}/absent`)).toBe(false)
      expect(existsSync(layout.supervisor)).toBe(false)
    }),
  )

const missingLedgerParentRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const ledger = `${layout.root}/absent/ledger`
      const run = yield* cli(layout, ["worktree", "create"], {
        config: configNaming(layout, layout.state, ledger),
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryParentMissing",
      ])
      expect(Arr.join(run.err, "\n")).toContain(ledger)
      expect(existsSync(`${layout.root}/absent`)).toBe(false)
      expect(existsSync(layout.supervisor)).toBe(false)
      expect(existsSync(`${layout.state}/target-binding.json`)).toBe(false)
      expect(existsSync(`${layout.state}/git-home`)).toBe(false)
    }),
  )

/**
 * A command run with a fresh state directory and a ledger directory whose
 * parent is missing: it is refused before anything is written, so neither
 * the state directory, nor a binding or git's HOME in it, appears (owner
 * finding F7, dogfood-2).
 */
const ledgerJudgedFirst = (words: ReadonlyArray<string>) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      const ledger = `${layout.root}/absent/ledger`
      const run = yield* cli(layout, words, {
        config: configNaming(layout, state, ledger),
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryParentMissing",
      ])
      expect(Arr.join(run.err, "\n")).toContain(ledger)
      expect(existsSync(state)).toBe(false)
      expect(existsSync(`${state}/target-binding.json`)).toBe(false)
      expect(existsSync(`${state}/git-home`)).toBe(false)
      expect(existsSync(`${layout.root}/absent`)).toBe(false)
    }),
  )

describe("the state and ledger directories in production", () => {
  it.effect(
    "worktree create makes a missing state and ledger directory, mode 0700",
    createdOnFirstUse,
    endToEndMillis,
  )
  it.effect(
    "a state directory whose parent is missing is refused, nothing created",
    missingParentRefused,
    endToEndMillis,
  )
  it.effect(
    "a ledger directory whose parent is missing is refused, nothing created",
    missingLedgerParentRefused,
    endToEndMillis,
  )
  it.effect(
    "worktree create judges the ledger directory before it makes the " +
      "state directory",
    ledgerJudgedFirst(["worktree", "create"]),
    endToEndMillis,
  )
  it.effect(
    "an owner close judges the ledger directory before it makes the " +
      "state directory",
    ledgerJudgedFirst(["session", "close", "--abandoned"]),
    endToEndMillis,
  )
})
