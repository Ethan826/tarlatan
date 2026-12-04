// `close --finished` removes the session's refs and the other closes keep
// them; status lists every ref with orphans marked, a dangling symbolic
// ref git's own listing skips among them (review 2 F2); a file under the
// prefix that is no ref aborts neither status nor the close (review 3 F4).
// Split from kept-snapshots.test.ts; its full header is in
// kept-snapshots-attempts.test.ts.
import { nowhere } from "./kept-snapshots-fixtures.ts"
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema, String } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { SessionClosed } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { KeptRefsRemain } from "../../src/domain/kept-ref-errors.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import {
  KeptRefsListed,
  KeptRefsSkipped,
} from "../../src/program/status-entries.ts"
import { cleanRun, git } from "../runtime/git-repo.ts"
import {
  afterClean,
  afterImplement,
  finished,
  sessionIdOf,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith } from "./session-steps.ts"
import { keptOf, refsUnder, allKeptRefs } from "./kept-snapshots-fixtures.ts"

const finishedRemovesRefs = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const orphan = `refs/tarlatan/${sessionId}/op-orphan/start`
    yield* git(harness.worktree.path, "update-ref", orphan, harness.base)
    expect(
      Arr.length(yield* refsUnder(harness, `refs/tarlatan/${sessionId}/`)),
    ).toBe(6)
    yield* finished(harness)
    expect(yield* allKeptRefs(harness)).toEqual([])
    expect((yield* status(harness.status)).keptRefs).toEqual(
      new KeptRefsListed({ sessions: [] }),
    )
  })

const finishedRemovesDangling = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const dangling = `refs/tarlatan/${sessionId}/op-dangling/end`
    yield* git(harness.worktree.path, "symbolic-ref", dangling, nowhere)
    expect(yield* allKeptRefs(harness)).not.toContain(dangling)
    const shown = (yield* status(harness.status)).keptRefs
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(Arr.filter(refs, (ref) => ref.ref === dangling)).toEqual([
      {
        ref: dangling,
        tree: Option.none(),
        point: Option.some(new KeptAtEnd({ opId: OpId.make("op-dangling") })),
        orphan: true,
      },
    ])
    yield* finished(harness)
    expect(
      (yield* cleanRun(harness.worktree.path, [
        "symbolic-ref",
        "--quiet",
        dangling,
      ])).exitCode,
    ).not.toBe(0)
    expect(yield* refsUnder(harness, nowhere)).toEqual([])
    expect((yield* status(harness.status)).keptRefs).toEqual(
      new KeptRefsListed({ sessions: [] }),
    )
  })

/**
 * A file under the session's prefix whose name holds a newline: no valid ref
 * name, so no ref (review 3 F4).
 */
const newlineName = "bad\nname"

const nonRefFileAbortsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const nonRef =
      `${harness.worktree.commonDir}/refs/tarlatan/` +
      `${sessionId}/${newlineName}`
    writeFileSync(nonRef, `${harness.base}\n`)
    const shown = (yield* status(harness.status)).keptRefs
    expect(shown).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId }],
    })
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(Arr.length(refs)).toBe(5)
    expect(
      Arr.filter(refs, (ref) => String.includes(newlineName)(ref.ref)),
    ).toEqual([])
    yield* finished(harness)
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
    ).toMatchObject([{ how: CloseKinds.Finished }])
    expect(yield* allKeptRefs(harness)).toEqual([])
    expect(existsSync(nonRef)).toBe(true)
    expect((yield* status(harness.status)).keptRefs).toEqual(
      new KeptRefsListed({ sessions: [] }),
    )
  })

const abandonedKeepsRefs = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const sessionId = yield* sessionIdOf(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    const kept = yield* keptOf(harness)
    expect(yield* allKeptRefs(harness)).toEqual(
      Arr.sort(
        Arr.map(kept, (event) => event.ref),
        String.Order,
      ),
    )
    expect(Arr.length(kept)).toBe(3)
    const orphan = `refs/tarlatan/${sessionId}/op-orphan/end`
    yield* git(harness.worktree.path, "update-ref", orphan, harness.base)
    const shown = (yield* status(harness.status)).keptRefs
    expect(shown).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId }],
    })
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(
      Arr.map(
        Arr.filter(refs, (ref) => ref.orphan),
        (ref) => ref.ref,
      ),
    ).toEqual([orphan])
    expect(Arr.length(Arr.filter(refs, (ref) => !ref.orphan))).toBe(3)
    expect(
      Option.flatMap(
        Arr.findFirst(refs, (ref) => ref.ref === orphan),
        (ref) => ref.point,
      ),
    ).toEqual(Option.some(new KeptAtEnd({ opId: OpId.make("op-orphan") })))
  })

const failedDeletionRemains = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const openRef = `refs/tarlatan/${sessionId}/open`
    harness.inject.gitFails = Option.some(
      (args) =>
        Arr.contains(args, "update-ref") &&
        Arr.contains(args, "-d") &&
        Arr.contains(args, openRef),
    )
    const exit = yield* Effect.exit(finished(harness))
    failsWith(exit, Schema.is(KeptRefsRemain))
    expect(
      Exit.isFailure(exit)
        ? Option.getOrUndefined(Exit.findErrorOption(exit))
        : undefined,
    ).toEqual(new KeptRefsRemain({ refs: [openRef] }))
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
    ).toMatchObject([{ how: CloseKinds.Finished }])
    expect(yield* allKeptRefs(harness)).toEqual([openRef])
    const shown = (yield* status(harness.status)).keptRefs
    expect(shown).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId, refs: [{ ref: openRef, orphan: false }] }],
    })
  })

const listingSkipped = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.inject.gitFails = Option.some((args) => args[0] === "for-each-ref")
    const report = yield* status(harness.status)
    const reason = Schema.is(KeptRefsSkipped)(report.keptRefs)
      ? report.keptRefs.reason
      : ""
    expect(reason).toContain("git did not run")
    expect(report.worktree.passed).toBe(true)
  })

describe("kept refs at the close and in status", () => {
  it.effect(
    "close --finished removes the session's refs, orphans included",
    () => withHarness({ repository: true }, finishedRemovesRefs),
    repositoryHarnessMillis,
  )
  it.effect(
    "status lists a dangling symbolic ref of the session as an orphan, and " +
      "close --finished removes it (review 2 F2)",
    () => withHarness({ repository: true }, finishedRemovesDangling),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --abandoned keeps them, and status lists them with an orphan marked",
    () => withHarness({ repository: true }, abandonedKeepsRefs),
    repositoryHarnessMillis,
  )
  it.effect(
    "a failed deletion fails the close with KeptRefsRemain, the close " +
      "standing, and status lists the ref",
    () => withHarness({ repository: true }, failedDeletionRemains),
    repositoryHarnessMillis,
  )
  it.effect(
    "status reports the listing skipped when git cannot run",
    () => withHarness({ repository: true }, listingSkipped),
    repositoryHarnessMillis,
  )
  it.effect(
    "a file under the session's prefix whose name holds a newline aborts " +
      "neither status nor close --finished (review 3 F4)",
    () => withHarness({ repository: true }, nonRefFileAbortsNothing),
    repositoryHarnessMillis,
  )
})
