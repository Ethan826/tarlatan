// `tl account` through the CLI for what real git cannot print (review
// mxmmlu4z-2f4wyc F6; new behavior): `main` over a real repository and
// log, with git's output for the implementer's link alone put in its place
// (this file replaces `startGitBytes` with the real one behind an override
// for that one diff). A read that disagrees with the base-to-final read in
// a.txt's content alone, or in its mode alone, fails the self-check: the
// account prints in full on stdout, names a.txt, and exits 3, with stderr
// empty, in JSON and Markdown. An undecodable read stops at the
// implementer's end tree with "not run" and exits 3. With no override the
// same session exits 0. Counterexamples: exit 0 on a failed self-check or
// an undecodable read; a self-check comparing path names or ignoring
// modes; an undecodable read as no change; a CLI that answers success.
import { describe, expect, it } from "@effect/vitest"
import type * as EffectModules from "effect"
import { Effect } from "effect"
import { vi } from "vitest"
import {
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { closed } from "../features/account-fixtures.ts"
import { bytesOf } from "../program/account-fake-git.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { at, rowsOf, stopOf } from "../program/account-trees.ts"
import { beforeImplementer } from "../program/account-unsupported-cases.ts"
import { git } from "../runtime/git-repo.ts"
import {
  type AccountState,
  implementedEvents,
  withAccountState,
} from "./account-cli-fixtures.ts"
import {
  incompleteStreams,
  stopLine,
  streamsOf,
  throughCli,
} from "./account-cli-runs.ts"

// Built in `vi.hoisted`, which runs before the file's imports, so the
// mock's factory hands Effect's modules to the override.
const injected = vi.hoisted(() => {
  /** The output put in place of `diff-tree` from one tree to another. */
  const store: { link: string; output: Uint8Array | null } = {
    link: "",
    output: null,
  }
  /** What the override reads of a git command. */
  interface Invocation {
    readonly args: ReadonlyArray<string>
  }
  /** `module` with `startGitBytes` behind the override. */
  const wrapped = (
    effect: typeof EffectModules,
    module: Record<string, unknown>,
  ): Record<string, unknown> => {
    const { Array: Arr, Effect, Option, Predicate } = effect
    /** The real `startGitBytes` called with `args`. */
    const real = (args: Array<unknown>): unknown => {
      const original = module.startGitBytes
      return Predicate.isFunction(original)
        ? Reflect.apply(original, undefined, args)
        : undefined
    }
    /** Whether a command with `args` is the overridden diff. */
    const overridden = (args: ReadonlyArray<string>) =>
      Arr.contains(args, "diff-tree") &&
      Arr.join(Arr.takeRight(args, 2), "..") === store.link
    /** The override's output for a command with `args`, if it is the diff. */
    const outputFor = (args: ReadonlyArray<string>) =>
      Option.filter(Option.fromNullishOr(store.output), () => overridden(args))
    /** `startGitBytes`, answering the overridden diff itself. */
    const start = (invocation: Invocation): unknown =>
      Option.match(outputFor(invocation.args), {
        onNone: () => real([invocation]),
        onSome: (stdout) => Effect.succeed({ exitCode: 0, stdout, stderr: "" }),
      })
    return { ...module, startGitBytes: start }
  }
  return { store, wrapped }
})

vi.mock("../../src/runtime/git.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) => injected.wrapped(effect, module)),
  ),
)

/** The id git prints on a change's absent side. */
const absentId = "0".repeat(40)

/** The implementer's read: a.txt added with `mode` and blob `id`. */
const addedRead = (mode: string, id: string) =>
  bytesOf(`:000000 ${mode} ${absentId} ${id} A\0a.txt\0`)

/** The implementer's link over `state`'s trees, `output` in its place. */
const overriding = (state: AccountState, output: Uint8Array | null) =>
  Effect.sync(() => {
    injected.store.link = `${state.open}..${state.implemented}`
    injected.store.output = output
  })

/** The session closed after its implementer. */
const events = (state: AccountState) => [...implementedEvents(state), closed()]

const mismatches = (state: AccountState) =>
  Effect.gen(function* () {
    const a = yield* git(state.repo, "rev-parse", `${state.implemented}:a.txt`)
    const w = yield* git(state.repo, "rev-parse", `${state.open}:wip.txt`)
    yield* overriding(state, null)
    const agreeing = yield* throughCli(state, events(state))
    expect(streamsOf(agreeing)).toEqual([0, "", 0, ""])
    for (const read of [addedRead("100644", w), addedRead("100755", a)]) {
      yield* overriding(state, read)
      const run = yield* throughCli(state, events(state))
      expect(streamsOf(run)).toEqual(incompleteStreams)
      expect([run.account.selfCheck, run.account.mismatches]).toEqual([
        SelfCheckResults.Failed,
        ["a.txt"],
      ])
      expect(stopOf(run.account)).toBeNull()
      expect(run.account.complete).toBe(false)
      expect(run.markdown.out).toContain(
        "- Self-check: failed; inconsistent: `a.txt`",
      )
      expect(run.markdown.out).toContain("- Complete: no")
    }
  })

const undecodable = (state: AccountState) =>
  Effect.gen(function* () {
    yield* overriding(state, bytesOf("not a diff"))
    const run = yield* throughCli(state, events(state))
    expect(streamsOf(run)).toEqual(incompleteStreams)
    expect(rowsOf(run.account)).toEqual(beforeImplementer)
    expect(stopOf(run.account)).toEqual([
      UnsupportedReasons.ReadUndecodable,
      at(6, 1),
    ])
    expect(run.account.selfCheck).toBe(SelfCheckResults.NotRun)
    expect(run.markdown.out).toContain(
      stopLine(UnsupportedReasons.ReadUndecodable, at(6, 1)),
    )
    expect(run.markdown.out).toContain("- Self-check: not run")
  })

describe("tl account through the CLI, with git's output put in place", () => {
  it.live(
    "exits 3 on a content-only or mode-only mismatch",
    () => withAccountState(mismatches),
    endToEndMillis,
  )

  it.live(
    "exits 3 on an undecodable read, stopped at the implementer",
    () => withAccountState(undecodable),
    endToEndMillis,
  )
})
