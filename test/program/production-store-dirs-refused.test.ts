// The state and ledger directories in production (dogfood-2): a ledger
// directory directly inside a missing state directory is made after it and
// one two levels below is refused (owner ruling F12); a file at the state
// path is refused, also by an owner exit before it reads the binding (owner
// finding F2); a symbolic link to a directory is followed and a dangling
// one stays `LayoutRefused`; `status` creates neither directory.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { cli, failureTag, succeeded } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  privateMode,
  modeOf,
  freshDirectories,
  configNaming,
} from "./production-store-dirs-fixtures.ts"

/**
 * A ledger directory directly inside a missing state directory: the state
 * directory is the ledger's parent and is one tarlatan is configured to
 * own, so both are created, each mode 0700 (owner ruling F12, dogfood-2).
 */
const nestedBothCreated = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      const ledger = `${state}/ledger`
      yield* succeeded(layout, ["worktree", "create"], {
        config: configNaming(layout, state, ledger),
      })
      expect(modeOf(state)).toBe(privateMode)
      expect(modeOf(ledger)).toBe(privateMode)
      expect(existsSync(`${ledger}/ledger.sqlite`)).toBe(true)
    }),
  )

/**
 * A ledger directory two levels below a missing state directory: its
 * parent is no configured store directory, so it is refused and nothing,
 * not even the state directory, is created (owner ruling F12, dogfood-2).
 */
const nestedTwoLevelsRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      const ledger = `${state}/sub/ledger`
      const run = yield* cli(layout, ["worktree", "create"], {
        config: configNaming(layout, state, ledger),
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryParentMissing",
      ])
      expect(Arr.join(run.err, "\n")).toContain(ledger)
      expect(existsSync(state)).toBe(false)
      expect(existsSync(layout.supervisor)).toBe(false)
    }),
  )

/**
 * Puts something other than a directory at a fresh state path, then expects
 * `worktree create` refused.
 */
const stateRefused = (plant: (layout: Layout, state: string) => void) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      plant(layout, state)
      const run = yield* cli(layout, ["worktree", "create"], {
        config: configNaming(layout, state, layout.ledgerDir),
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryRefused",
      ])
      expect(Arr.join(run.err, "\n")).toContain(state)
      expect(existsSync(layout.supervisor)).toBe(false)
    }),
  )

const fileAtState = (_layout: Layout, state: string) => {
  writeFileSync(state, "")
}

/**
 * A mode the directory a link names keeps: group and others may read and
 * search.
 */
const openMode = 0o755

const linkFollowed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      mkdirSync(`${layout.root}/elsewhere`)
      chmodSync(`${layout.root}/elsewhere`, openMode)
      symlinkSync(`${layout.root}/elsewhere`, state)
      yield* succeeded(layout, ["worktree", "create"], {
        config: configNaming(layout, state, layout.ledgerDir),
      })
      expect(lstatSync(state).isSymbolicLink()).toBe(true)
      expect(existsSync(`${layout.root}/elsewhere/target-binding.json`)).toBe(
        true,
      )
      expect(modeOf(`${layout.root}/elsewhere`)).toBe(openMode)
    }),
  )

const danglingLinkRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      symlinkSync(`${layout.root}/not-yet`, state)
      const run = yield* cli(layout, ["worktree", "create"], {
        config: configNaming(layout, state, layout.ledgerDir),
      })
      expect([run.status, failureTag(run)]).toEqual([1, "LayoutRefused"])
      expect(existsSync(`${layout.root}/not-yet`)).toBe(false)
      expect(existsSync(layout.supervisor)).toBe(false)
    }),
  )

const fileRefusedByExit = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const state = `${layout.root}/new-state`
      writeFileSync(state, "")
      const config = configNaming(layout, state, layout.ledgerDir)
      const run = yield* cli(layout, ["session", "close", "--abandoned"], {
        config,
      })
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "StoreDirectoryRefused",
      ])
      expect(Arr.join(run.err, "\n")).toContain(state)
      expect(lstatSync(state).isFile()).toBe(true)
    }),
  )

const statusCreatesNeither = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { state, ledger } = freshDirectories(layout)
      const run = yield* cli(layout, ["status"], {
        config: configNaming(layout, state, ledger),
      })
      expect(run.status).toBe(0)
      expect(Arr.join(run.out, "\n")).toContain("StateMissing")
      expect(existsSync(state)).toBe(false)
      expect(existsSync(ledger)).toBe(false)
    }),
  )

describe("the state and ledger directories in production", () => {
  it.effect(
    "a ledger directory directly inside a missing state directory: both " +
      "made, mode 0700",
    nestedBothCreated,
    endToEndMillis,
  )
  it.effect(
    "a ledger directory two levels below a missing state directory is refused",
    nestedTwoLevelsRefused,
    endToEndMillis,
  )
  it.effect(
    "a file at the state directory's path is refused",
    stateRefused(fileAtState),
    endToEndMillis,
  )
  it.effect(
    "a symbolic link to a directory is followed and that directory used " +
      "as it is",
    linkFollowed,
    endToEndMillis,
  )
  it.effect(
    "a dangling symbolic link at the state directory's path stays " +
      "LayoutRefused",
    danglingLinkRefused,
    endToEndMillis,
  )
  it.effect(
    "an owner exit refuses a file at the state directory's path before " +
      "the binding",
    fileRefusedByExit,
    endToEndMillis,
  )
  it.effect(
    "status creates neither directory and reports the state missing",
    statusCreatesNeither,
    endToEndMillis,
  )
})
