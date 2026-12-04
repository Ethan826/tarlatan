// A dangling symbolic ref stored as a symbolic link is listed and removed
// (review 3 F3 re-review); a session directory linked to `refs/heads`
// makes the close delete no branch and report what remains (review F3A);
// and a ref whose object is missing fails neither status nor the close,
// which removes it with the healthy refs (dogfood-8a3 ruling 1).
// Split from kept-snapshots.test.ts; its full header is in
// kept-snapshots-attempts.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema, String } from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { SessionClosed } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { KeptRefsRemain } from "../../src/domain/kept-ref-errors.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { status } from "../../src/program/status.ts"
import { KeptRefsListed } from "../../src/program/status-entries.ts"
import { git } from "../runtime/git-repo.ts"
import { afterClean, finished, sessionIdOf } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refsUnder, allKeptRefs } from "./kept-snapshots-fixtures.ts"
import { nowhere } from "./kept-snapshots-fixtures.ts"

/**
 * A dangling symbolic ref of the session stored as a symbolic link, as the
 * files backend stores one under `core.preferSymlinkRefs` (review 3 F3
 * re-review): status lists it as an orphan with no tree, and `close
 * --finished` removes the link, creating nothing it names.
 */
const finishedRemovesSymlinkRef = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const linked = `refs/tarlatan/${sessionId}/op-link/end`
    const link = `${harness.worktree.commonDir}/${linked}`
    mkdirSync(
      `${harness.worktree.commonDir}/refs/tarlatan/${sessionId}/op-link`,
    )
    symlinkSync(nowhere, link)
    expect(
      yield* git(harness.worktree.path, "symbolic-ref", "--quiet", linked),
    ).toBe(nowhere)
    expect(yield* allKeptRefs(harness)).not.toContain(linked)
    const shown = (yield* status(harness.status)).keptRefs
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(Arr.filter(refs, (ref) => ref.ref === linked)).toEqual([
      {
        ref: linked,
        tree: Option.none(),
        point: Option.some(new KeptAtEnd({ opId: OpId.make("op-link") })),
        orphan: true,
      },
    ])
    yield* finished(harness)
    const linkLeft = yield* Effect.exit(
      Effect.try({ try: () => lstatSync(link), catch: (cause) => cause }),
    )
    expect(Exit.isFailure(linkLeft)).toBe(true)
    expect(yield* refsUnder(harness, nowhere)).toEqual([])
    expect((yield* status(harness.status)).keptRefs).toEqual(
      new KeptRefsListed({ sessions: [] }),
    )
  })

/** An object id that no object in the harness's repository has. */
const missingObject = "1111111111111111111111111111111111111111"

/**
 * The refs a session holds after `afterClean`: the open and each attempt's
 * start and end.
 */
const refsAfterClean = 5

/**
 * A loose ref of the session whose object is missing, beside its healthy
 * refs (dogfood-8a3 ruling 1): git 2.50's name listing shows it, and a
 * listing that asked for its tree would fail as a whole. Status lists it
 * as an orphan with no tree beside the healthy refs, each with its tree,
 * and `close --finished` is recorded and removes them all, the broken ref
 * included, so status then lists none.
 */
const finishedRemovesMissingObjectRef = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const broken = `refs/tarlatan/${sessionId}/op-missing/end`
    const brokenFile = `${harness.worktree.commonDir}/${broken}`
    mkdirSync(
      `${harness.worktree.commonDir}/refs/tarlatan/${sessionId}/op-missing`,
    )
    writeFileSync(brokenFile, `${missingObject}\n`)
    const shown = (yield* status(harness.status)).keptRefs
    expect(shown).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId }],
    })
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(Arr.filter(refs, (ref) => ref.ref === broken)).toEqual([
      {
        ref: broken,
        tree: Option.none(),
        point: Option.some(new KeptAtEnd({ opId: OpId.make("op-missing") })),
        orphan: true,
      },
    ])
    const healthy = Arr.filter(refs, (ref) => ref.ref !== broken)
    expect(Arr.length(healthy)).toBe(refsAfterClean)
    expect(
      Arr.every(healthy, (ref) => Option.isSome(ref.tree) && !ref.orphan),
    ).toBe(true)
    yield* finished(harness)
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
    ).toMatchObject([{ how: CloseKinds.Finished }])
    expect(existsSync(brokenFile)).toBe(false)
    expect(yield* allKeptRefs(harness)).toEqual([])
    expect((yield* status(harness.status)).keptRefs).toEqual(
      new KeptRefsListed({ sessions: [] }),
    )
  })

/** Where a branch's name starts: after `refs/heads/`. */
const branchRoot = "refs/heads/"

/**
 * The session's directory under `refs/tarlatan/` replaced by a symbolic
 * link to `refs/heads` (review F3A): `close --finished` is recorded,
 * deletes no branch, and fails with `KeptRefsRemain` naming each branch as
 * it reads under the session's prefix; status still lists them.
 */
const linkedSessionDirectoryKeepsBranches = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const branchesBefore = yield* git(
      harness.worktree.path,
      "for-each-ref",
      "--format=%(refname) %(objectname)",
      branchRoot,
    )
    const branches = yield* refsUnder(harness, branchRoot)
    expect(Arr.isReadonlyArrayNonEmpty(branches)).toBe(true)
    const sessionDirectory =
      `${harness.worktree.commonDir}/refs/tarlatan/` + sessionId
    rmSync(sessionDirectory, { recursive: true, force: false })
    symlinkSync(`${harness.worktree.commonDir}/refs/heads`, sessionDirectory)
    const exit = yield* Effect.exit(finished(harness))
    const throughLink = Arr.map(
      branches,
      (branch) =>
        `refs/tarlatan/${sessionId}/` +
        String.slice(String.length(branchRoot))(branch),
    )
    expect(
      Exit.isFailure(exit)
        ? Option.getOrUndefined(Exit.findErrorOption(exit))
        : undefined,
    ).toEqual(new KeptRefsRemain({ refs: throughLink }))
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
    ).toMatchObject([{ how: CloseKinds.Finished }])
    expect(
      yield* git(
        harness.worktree.path,
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        branchRoot,
      ),
    ).toBe(branchesBefore)
    const shown = (yield* status(harness.status)).keptRefs
    const refs = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
    expect(shown).toMatchObject({
      _tag: "KeptRefsListed",
      sessions: [{ sessionId }],
    })
    expect(Arr.map(refs, (ref) => ref.ref)).toEqual(
      expect.arrayContaining(throughLink),
    )
  })

describe("kept refs at the close and in status", () => {
  it.effect(
    "status lists a dangling symbolic ref stored as a symbolic link, and " +
      "close --finished removes it (review 3 F3 re-review)",
    () => withHarness({ repository: true }, finishedRemovesSymlinkRef),
    repositoryHarnessMillis,
  )
  it.effect(
    "status lists a ref whose object is missing as an orphan beside the " +
      "healthy refs, and close --finished removes them all (dogfood-8a3)",
    () => withHarness({ repository: true }, finishedRemovesMissingObjectRef),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --finished with the session's directory linked to refs/heads is " +
      "recorded, deletes no branch, and reports KeptRefsRemain (review F3A)",
    () =>
      withHarness({ repository: true }, linkedSessionDirectoryKeepsBranches),
    repositoryHarnessMillis,
  )
})
