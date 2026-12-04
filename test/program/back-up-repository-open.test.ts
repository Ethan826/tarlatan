// `back-up open` over a real repository restores the open tree and returns to
// `OpenNoAttempt`, also over the files an implementer changed before it
// crashed.
// Split from back-up-repository.test.ts; its full header is in
// back-up-repository-restore.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { BackUpToOpen } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { OpenNoAttempt } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import { git } from "../runtime/git-repo.ts"
import { afterImplement, implemented } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import {
  backedUpTo,
  greeting,
  implementedGreeting,
  keptOf,
  launchedAt,
  snapshotNow,
} from "./back-up-repository-fixtures.ts"

const restoresOpenTree = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/draft.txt`, "the owner's draft\n")
    yield* afterImplement(harness)
    expect(greeting(harness)).toBe(implementedGreeting)
    const open = yield* keptOf(harness, "open")
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(yield* snapshotNow(harness)).toBe(open.tree)
    expect(greeting(harness)).toBe("Hello.\n")
    expect(readFileSync(`${path}/draft.txt`, "utf8")).toBe(
      "the owner's draft\n",
    )
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

/** The text the crashing implementer leaves half written in `greeting.txt`. */
const halfWrittenGreeting = "Half written.\n"

/**
 * An implementer that rewrites `greeting.txt` and adds a file, then is killed
 * before any result.
 */
const crashAfterEditing = {
  ...claudeCrash,
  alongside: (launch: { readonly cwd: string }) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, halfWrittenGreeting)
    writeFileSync(`${launch.cwd}/scratch.txt`, "left behind\n")
  },
}

const restoresOpenAfterCrash = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* opened(harness)
    const open = yield* keptOf(harness, "open")
    yield* Effect.exit(implemented(harness, crashAfterEditing))
    const crashed = yield* launchedAt(harness, Roles.Implementer, 0)
    const crashedState = foldSession(yield* eventsOf(harness)).state
    expect(crashedState).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: crashed.opId,
      usable: false,
    })
    expect(greeting(harness)).toBe(halfWrittenGreeting)
    expect(yield* snapshotNow(harness)).not.toBe(open.tree)
    const result = yield* backedUpTo(harness, new BackUpToOpen())
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: new BackUpToOpen(),
    })
    expect(yield* snapshotNow(harness)).toBe(open.tree)
    expect(greeting(harness)).toBe("Hello.\n")
    expect(existsSync(`${path}/scratch.txt`)).toBe(false)
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

describe("back-up over a real repository", () => {
  it.effect(
    "to the open restores the open tree and returns to OpenNoAttempt",
    () => withHarness({ repository: true }, restoresOpenTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "to the open from a crashed implement restores the open tree over the " +
      "files the implementer left",
    () => withHarness({ repository: true }, restoresOpenAfterCrash),
    repositoryHarnessMillis,
  )
})
