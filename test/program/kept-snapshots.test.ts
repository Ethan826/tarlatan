// Snapshots kept by ref through the session commands (v0.2.0 design,
// "What is kept"; dogfood-8 owner rulings 2 to 6), over a real repository:
// every attempt keeps a start and an end tree and the session one at
// open, each on its own ref whose commit holds the recorded tree and has
// the session's base as its parent; no ref is written twice (claim C7);
// a refused snapshot at open or at implement's start stops the command
// before its batch, and one at the end leaves batch F without its
// `KeptAtEnd`; `close --finished` removes the session's refs and the
// other closes keep them; status lists every ref with orphans marked, a
// dangling symbolic ref git's own listing skips among them (review 2 F2);
// a file under the prefix that is no ref aborts neither status nor the
// close (review 3 F4); and in a reftable repository status shows the
// listing incomplete with its reason, and `close --finished` succeeds,
// deleting what it lists and leaving a dangling symbolic ref (review 3 F3),
// an alias of the open ref that sorts after it included; and a dangling
// symbolic ref stored as a symbolic link is listed and removed (review 3
// F3 re-review); a session directory linked to `refs/heads` makes the
// close delete no branch and report what remains (review F3A); and a ref
// whose object is missing fails neither status nor the close, which
// removes it with the healthy refs (dogfood-8a3 ruling 1).
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Exit,
  Match,
  Option,
  Schema,
  String,
} from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attributes.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  type ProjectEvent,
  ProjectLogError,
  ReportRecorded,
  SessionClosed,
  SnapshotKept,
  SnapshotTaken,
  Waived,
  WaiverExpired,
} from "../../src/domain/events.ts"
import { OpId, Revision, WaiverId } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  KeptRefFailed,
  KeptRefsRemain,
  keptRefName,
  type KeptPoint,
} from "../../src/domain/kept-snapshots.ts"
import { Grant } from "../../src/domain/ledger.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionId } from "../../src/domain/session.ts"
import { SnapshotPreflightRefused } from "../../src/domain/snapshot.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import {
  closeSession,
  openSession,
  stepEnded,
} from "../../src/program/session.ts"
import {
  type KeepRequest,
  type ListKeptRefs,
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import {
  KeptRefsIncomplete,
  KeptRefsListed,
  KeptRefsSkipped,
  status,
} from "../../src/program/status.ts"
import { startGit } from "../../src/runtime/git.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { codexReviewFindings } from "../fixtures/clients/codex-review-findings.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { cleanRun, emptyHome, git, withRepo } from "../runtime/git-repo.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  corrected,
  correctorEdit,
  editing,
  finished,
  implemented,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  rowsOf,
  withHarness,
} from "./session-harness.ts"
import {
  append,
  failsWith,
  opened,
  quotaHold,
  tranche,
} from "./session-steps.ts"
import { reftableSetting } from "./snapshot-setting.ts"

/** The `SnapshotKept` events in the log, in order. */
const keptOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), Arr.filter(Schema.is(SnapshotKept)))

/** The names of the refs under `prefix` in the harness's repository, in git's order. */
const refsUnder = (harness: Harness, prefix: string) =>
  Effect.map(
    git(harness.worktree.path, "for-each-ref", "--format=%(refname)", prefix),
    (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
  )

/** Every ref under `refs/tarlatan/`. */
const allKeptRefs = (harness: Harness) => refsUnder(harness, "refs/tarlatan/")

/** A ref's commit as `<tree> <parents>`. */
const commitOf = (harness: Harness, ref: string) =>
  git(harness.worktree.path, "log", "-1", "--format=%T %P", ref)

/** The last `count` events of the log, as the guards' names: `Finished`, `ReportRecorded`, or `other`. */
const lastKinds = (events: ReadonlyArray<ProjectEvent>, count: number) =>
  Arr.map(Arr.takeRight(events, count), (event) =>
    Schema.is(Finished)(event)
      ? "Finished"
      : Schema.is(ReportRecorded)(event)
        ? "ReportRecorded"
        : "other",
  )

/** A point as a key: `open`, `start:<opId>` or `end:<opId>`, to compare points in order. */
const pointKey = (point: KeptPoint): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => "open",
    KeptAtStart: (start) => `start:${start.opId}`,
    KeptAtEnd: (end) => `end:${end.opId}`,
  })

/**
 * The context with the real keeper wrapped: the first time it is asked to
 * keep at a point `chosen` accepts, the ref that point names is created
 * first, pointing at the base, so the keeper's own `update-ref` finds it.
 */
const withRefTaken = (
  harness: Harness,
  chosen: (point: KeptPoint) => boolean,
): SessionContext => {
  let taken = false
  const occupy = (request: KeepRequest) =>
    Effect.gen(function* () {
      if (taken || !chosen(request.point)) return
      taken = true
      const ref = yield* Effect.fromOption(
        keptRefName(request.sessionId, request.point),
      )
      yield* git(harness.worktree.path, "update-ref", ref, harness.base)
    })
  return {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      keeper: (identity) => {
        const real = harness.context.capabilities.keeper(identity)
        return {
          takeAndKeep: (request) =>
            Effect.andThen(
              Effect.orDie(occupy(request)),
              real.takeAndKeep(request),
            ),
          keep: (tree, request) =>
            Effect.andThen(
              Effect.orDie(occupy(request)),
              real.keep(tree, request),
            ),
          removeSessionRefs: real.removeSessionRefs,
        }
      },
    },
  }
}

/** A Codex review with findings that also edits the worktree while it runs. */
const reviewThatEdits: ClientScript = {
  ...codexReviewFindings,
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Changed during the review.\n")
  },
}

/** A Claude run that leaves a directory holding a `.git` in the worktree, which the snapshot refuses. */
const leavesNestedRepository: ClientScript = {
  ...editing("Hello, world.\n", "Wrote the greeting."),
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, world.\n")
    mkdirSync(`${launch.cwd}/nested`)
    mkdirSync(`${launch.cwd}/nested/.git`)
    writeFileSync(`${launch.cwd}/nested/file.txt`, "inside\n")
  },
}

const everyAttemptKept = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    expect((yield* reviewed(harness, codexReviewClean)).outcome).toEqual(
      new Success(),
    )
    const events = yield* eventsOf(harness)
    const intents = Arr.filter(events, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.step.role)).toEqual([
      Roles.Implementer,
      Roles.Reviewer,
      Roles.Corrector,
      Roles.Reviewer,
      Roles.Corrector,
      Roles.Reviewer,
    ])
    const kept = yield* keptOf(harness)
    const expectedPoints = [
      "open",
      ...Arr.flatMap(intents, (intent) => [
        `start:${intent.opId}`,
        `end:${intent.opId}`,
      ]),
    ]
    expect(Arr.map(kept, (event) => pointKey(event.point))).toEqual(
      expectedPoints,
    )
    const sessionId = yield* sessionIdOf(harness)
    expect(Arr.map(kept, (event) => event.ref)).toEqual(
      Arr.map(kept, (event) =>
        Option.getOrElse(keptRefName(sessionId, event.point), () => "unnamed"),
      ),
    )
    expect(Arr.length(Arr.dedupe(Arr.map(kept, (event) => event.ref)))).toBe(
      Arr.length(expectedPoints),
    )
    for (const event of kept) {
      expect(yield* commitOf(harness, event.ref)).toBe(
        `${event.tree} ${harness.base}`,
      )
    }
    expect(yield* allKeptRefs(harness)).toEqual(
      Arr.sort(
        Arr.map(kept, (event) => event.ref),
        String.Order,
      ),
    )
    const reviews = Arr.filter(
      intents,
      (intent) => intent.step.role === Roles.Reviewer,
    )
    const reviewStarts = Arr.filter(kept, (event) =>
      Arr.some(
        reviews,
        (intent) => pointKey(event.point) === `start:${intent.opId}`,
      ),
    )
    const taken = Arr.filter(events, Schema.is(SnapshotTaken))
    expect(Arr.map(reviewStarts, (event) => event.tree)).toEqual(
      Arr.map(taken, (event) => event.tree),
    )
  })

const existingRefFailsReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const before = yield* eventsOf(harness)
    harness.client.enqueue(codexReviewFindings)
    const exit = yield* Effect.exit(
      review(withRefTaken(harness, Schema.is(KeptAtStart)), {
        waive: true,
        attest: true,
      }),
    )
    failsWith(exit, Schema.is(KeptRefFailed))
    const after = yield* eventsOf(harness)
    expect(Arr.filter(after, Schema.is(Intended))).toEqual(
      Arr.filter(before, Schema.is(Intended)),
    )
    expect(Arr.filter(after, Schema.is(WaiverExpired))).toEqual([])
    expect(harness.client.launches).toHaveLength(1)
    expect(
      Arr.length(Arr.filter(yield* rowsOf(harness), Schema.is(Grant))),
    ).toBe(2)
    const shown = (yield* status(harness.status)).keptRefs
    expect(Schema.is(KeptRefsListed)(shown)).toBe(true)
    const orphans = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) =>
          Arr.filter(session.refs, (ref) => ref.orphan),
        )
      : []
    expect(Arr.map(orphans, (ref) => ref.tree)).toHaveLength(1)
    expect(orphans[0]?.ref).toMatch(/\/start$/)
    expect((yield* reviewed(harness)).outcome).toEqual(new ChangesRequested())
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(Waived)),
    ).toHaveLength(1)
  })

const refusedAtOpen = (harness: Harness) =>
  Effect.gen(function* () {
    yield* git(harness.worktree.path, "init", "--quiet", "-b", "main", "nested")
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(
      openSession(harness.context, { tranche, taskFile: harness.taskFile }),
    )
    failsWith(exit, Schema.is(SnapshotPreflightRefused))
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(yield* allKeptRefs(harness)).toEqual([])
  })

/** A quota hold of Claude with an armed waiver `w-armed`, as a launch would find it. */
const armedWaiver = (harness: Harness) =>
  append(harness, [
    quotaHold(Clients.Claude),
    new Waived({
      provider: Clients.Claude,
      waiverId: WaiverId.make("w-armed"),
    }),
  ])

const refusedAtImplementStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armedWaiver(harness)
    yield* git(harness.worktree.path, "init", "--quiet", "-b", "main", "nested")
    const exit = yield* Effect.exit(implement(harness.context, { waive: true }))
    failsWith(exit, Schema.is(SnapshotPreflightRefused))
    const events = yield* eventsOf(harness)
    expect(Arr.filter(events, Schema.is(Intended))).toEqual([])
    expect(Arr.filter(events, Schema.is(WaiverExpired))).toEqual([
      new WaiverExpired({ waiverId: WaiverId.make("w-armed") }),
    ])
    expect(
      Arr.length(Arr.filter(yield* rowsOf(harness), Schema.is(Grant))),
    ).toBe(1)
    expect(harness.client.launches).toEqual([])
    expect(
      Arr.map(yield* keptOf(harness), (event) => pointKey(event.point)),
    ).toEqual(["open"])
    const sessionId = yield* sessionIdOf(harness)
    expect(yield* allKeptRefs(harness)).toEqual([
      `refs/tarlatan/${sessionId}/open`,
    ])
  })

const refWriteFailsAtImplementStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armedWaiver(harness)
    const exit = yield* Effect.exit(
      implement(withRefTaken(harness, Schema.is(KeptAtStart)), { waive: true }),
    )
    failsWith(exit, Schema.is(KeptRefFailed))
    const events = yield* eventsOf(harness)
    expect(Arr.filter(events, Schema.is(Intended))).toEqual([])
    expect(Arr.filter(events, Schema.is(WaiverExpired))).toEqual([])
    expect(harness.client.launches).toEqual([])
    yield* implemented(harness, undefined, true)
    const [intent] = Arr.filter(yield* eventsOf(harness), Schema.is(Intended))
    expect(intent?.waiverId).toEqual(Option.some(WaiverId.make("w-armed")))
  })

const refusedAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implemented(harness, leavesNestedRepository)
    expect(recorded.outcome).toEqual(new Success())
    const events = yield* eventsOf(harness)
    expect(lastKinds(events, 2)).toEqual(["Finished", "ReportRecorded"])
    expect(
      Arr.map(yield* keptOf(harness), (event) => pointKey(event.point)),
    ).toEqual(["open", `start:${recorded.opId}`])
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([
      recorded.opId,
    ])
  })

const interruptedNamed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    expect(
      Exit.isFailure(
        yield* Effect.exit(implement(harness.context, { waive: false })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    expect(Arr.filter(yield* eventsOf(harness), Schema.is(Finished))).toEqual(
      [],
    )
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([intent.opId])
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([intent.opId])
  })

const reviewEndDiffers = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, reviewThatEdits)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    const kept = yield* keptOf(harness)
    const treeAt = (key: string) =>
      Option.map(
        Arr.findFirst(kept, (event) => pointKey(event.point) === key),
        (event) => event.tree,
      )
    const start = treeAt(`start:${recorded.opId}`)
    const end = treeAt(`end:${recorded.opId}`)
    expect(Option.isSome(start) && Option.isSome(end)).toBe(true)
    expect(end).not.toEqual(start)
    const shown = (yield* status(harness.status)).keptRefs
    const listedTrees = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) =>
          Arr.filter(session.refs, (ref) =>
            String.includes(recorded.opId)(ref.ref),
          ),
        ).map((ref) => ref.tree)
      : []
    expect(listedTrees).toEqual([end, start])
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([])
  })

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

/** A ref that exists nowhere, for a dangling symbolic ref to name. */
const nowhere = "refs/heads/nowhere"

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

/** A file under the session's prefix whose name holds a newline: no valid ref name, so no ref (review 3 F4). */
const newlineName = "bad\nname"

const nonRefFileAbortsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const sessionId = yield* sessionIdOf(harness)
    const nonRef = `${harness.worktree.commonDir}/refs/tarlatan/${sessionId}/${newlineName}`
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

/**
 * Status over the harness's log, with the ref listing run in a reftable
 * repository (review 3 F3) that holds a kept ref and a dangling symbolic
 * ref: it shows the kept ref and the listing incomplete with its reason.
 */
const reftableStatusIncomplete = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      const setting = yield* reftableSetting(dir)
      const sessionId = SessionId.make("s-rt")
      const keeper = snapshotKeeperWith(startGit, noAttributeAllowance)(
        emptyHome,
        setting.state,
      )(setting.identity)
      const tree = Revision.make(
        yield* git(
          setting.identity.path,
          "rev-parse",
          `${setting.base}^{tree}`,
        ),
      )
      const open = yield* keeper.keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      yield* git(
        setting.identity.path,
        "symbolic-ref",
        `refs/tarlatan/${sessionId}/op-1/end`,
        nowhere,
      )
      const listKeptRefs: ListKeptRefs = () =>
        listKeptRefsWith(startGit)(emptyHome)(setting.identity)
      const report = yield* status({
        ...harness.status,
        capabilities: { ...harness.status.capabilities, listKeptRefs },
      })
      expect(report.keptRefs).toMatchObject({
        _tag: "KeptRefsIncomplete",
        sessions: [
          {
            sessionId,
            refs: [{ ref: open.ref, tree: Option.some(tree), orphan: true }],
          },
        ],
      })
      const reason = Schema.is(KeptRefsIncomplete)(report.keptRefs)
        ? report.keptRefs.reason
        : ""
      expect(reason).toContain("reftable storage")
      expect(reason).toContain("dangling symbolic ref")
    }),
  )

/**
 * `close --finished` with the session's refs in a reftable repository
 * (review 3 F3 re-review): the session runs over the harness's repository,
 * then the close and status use the real keeper and listing over a
 * reftable repository holding the session's kept open ref and a dangling
 * symbolic ref under its prefix. The close succeeds and is recorded, the
 * listed ref is deleted, the dangling ref remains, nothing it names is
 * created, and status still reports the listing incomplete with its reason.
 */
const reftableFinishedClose = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      yield* afterClean(harness)
      const sessionId = yield* sessionIdOf(harness)
      const setting = yield* reftableSetting(dir)
      const keeperOver = () =>
        snapshotKeeperWith(startGit, noAttributeAllowance)(
          emptyHome,
          setting.state,
        )(setting.identity)
      const tree = Revision.make(
        yield* git(
          setting.identity.path,
          "rev-parse",
          `${setting.base}^{tree}`,
        ),
      )
      const open = yield* keeperOver().keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      const dangling = `refs/tarlatan/${sessionId}/op-dangling/end`
      yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
      const isSymbolic = Effect.map(
        cleanRun(setting.identity.path, ["symbolic-ref", "--quiet", dangling]),
        (run) => run.exitCode === 0,
      )
      expect(yield* isSymbolic).toBe(true)
      const refsThere = (prefix: string) =>
        Effect.map(
          git(
            setting.identity.path,
            "for-each-ref",
            "--format=%(refname)",
            prefix,
          ),
          (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
        )
      expect(yield* refsThere("refs/tarlatan/")).toEqual([open.ref])
      const context: SessionContext = {
        ...harness.context,
        capabilities: { ...harness.context.capabilities, keeper: keeperOver },
      }
      yield* closeFinished(context, { note: "done", attest: true })
      expect(
        Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
      ).toMatchObject([{ how: CloseKinds.Finished }])
      expect(yield* refsThere("refs/tarlatan/")).toEqual([])
      expect(yield* isSymbolic).toBe(true)
      expect(yield* refsThere(nowhere)).toEqual([])
      const listKeptRefs: ListKeptRefs = () =>
        listKeptRefsWith(startGit)(emptyHome)(setting.identity)
      const report = yield* status({
        ...harness.status,
        capabilities: { ...harness.status.capabilities, listKeptRefs },
      })
      expect(report.keptRefs).toMatchObject({
        _tag: "KeptRefsIncomplete",
        sessions: [],
      })
      const reason = Schema.is(KeptRefsIncomplete)(report.keptRefs)
        ? report.keptRefs.reason
        : ""
      expect(reason).toContain("reftable storage")
      expect(reason).toContain("dangling symbolic ref")
    }),
  )

/**
 * `close --finished` in a reftable repository whose session holds its kept
 * open ref and `z-alias`, a symbolic ref to it that sorts after it (review
 * 3 F3 re-review): the open ref is deleted first, which leaves the alias
 * dangling, and the alias is still deleted, so the close succeeds with
 * nothing left and no `KeptRefsRemain`.
 */
const reftableAliasClose = (harness: Harness) =>
  withRepo((dir) =>
    Effect.gen(function* () {
      yield* afterClean(harness)
      const sessionId = yield* sessionIdOf(harness)
      const setting = yield* reftableSetting(dir)
      const keeperOver = () =>
        snapshotKeeperWith(startGit, noAttributeAllowance)(
          emptyHome,
          setting.state,
        )(setting.identity)
      const tree = Revision.make(
        yield* git(
          setting.identity.path,
          "rev-parse",
          `${setting.base}^{tree}`,
        ),
      )
      const open = yield* keeperOver().keep(tree, {
        sessionId,
        point: new KeptAtOpen(),
        base: setting.base,
      })
      const alias = `refs/tarlatan/${sessionId}/z-alias`
      yield* git(setting.identity.path, "symbolic-ref", alias, open.ref)
      const refsThere = (prefix: string) =>
        Effect.map(
          git(
            setting.identity.path,
            "for-each-ref",
            "--format=%(refname)",
            prefix,
          ),
          (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
        )
      expect(yield* refsThere("refs/tarlatan/")).toEqual([open.ref, alias])
      const context: SessionContext = {
        ...harness.context,
        capabilities: { ...harness.context.capabilities, keeper: keeperOver },
      }
      const exit = yield* Effect.exit(
        closeFinished(context, { note: "done", attest: true }),
      )
      expect(Exit.isSuccess(exit)).toBe(true)
      expect(
        Arr.filter(yield* eventsOf(harness), Schema.is(SessionClosed)),
      ).toMatchObject([{ how: CloseKinds.Finished }])
      expect(yield* refsThere("refs/tarlatan/")).toEqual([])
      expect(
        (yield* cleanRun(setting.identity.path, [
          "symbolic-ref",
          "--quiet",
          alias,
        ])).exitCode,
      ).not.toBe(0)
    }),
  )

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

/** The refs a session holds after `afterClean`: the open and each attempt's start and end. */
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
    const sessionDirectory = `${harness.worktree.commonDir}/refs/tarlatan/${sessionId}`
    rmSync(sessionDirectory, { recursive: true, force: false })
    symlinkSync(`${harness.worktree.commonDir}/refs/heads`, sessionDirectory)
    const exit = yield* Effect.exit(finished(harness))
    const throughLink = Arr.map(
      branches,
      (branch) =>
        `refs/tarlatan/${sessionId}/${String.slice(String.length(branchRoot))(branch)}`,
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

const correctionKeptToo = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const recorded = yield* corrected(harness, correctorEdit)
    const [, , , , , start, end] = yield* keptOf(harness)
    expect([start?.point, end?.point]).toEqual([
      new KeptAtStart({ opId: recorded.opId }),
      new KeptAtEnd({ opId: recorded.opId }),
    ])
    expect(Option.some(start?.tree)).toEqual(
      Option.map(
        Arr.findLast(yield* eventsOf(harness), Schema.is(SnapshotTaken)),
        (taken) => taken.tree,
      ),
    )
    expect(end?.tree).not.toBe(start?.tree)
  })

describe("snapshots kept by ref", () => {
  it.effect(
    "keep every attempt's start and end and the open, each on a new ref whose commit holds the tree over the base",
    () => withHarness({ repository: true }, everyAttemptKept),
    repositoryHarnessMillis,
  )
  it.effect(
    "keep a correction's start as its step-2 snapshot and its end as a fresh one",
    () => withHarness({ repository: true }, correctionKeptToo),
    repositoryHarnessMillis,
  )
  it.effect(
    "an existing ref fails the review before batch I, keeping its waiver, and status marks the orphan",
    () => withHarness({ repository: true }, existingRefFailsReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused snapshot fails session open with nothing appended",
    () => withHarness({ repository: true }, refusedAtOpen),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused snapshot at implement's start stops it before batch I, orphans the grant and expires the waiver",
    () => withHarness({ repository: true }, refusedAtImplementStart),
    repositoryHarnessMillis,
  )
  it.effect(
    "a failed ref write at implement's start stops it before batch I and keeps the waiver",
    () => withHarness({ repository: true }, refWriteFailsAtImplementStart),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused end snapshot still appends Finished and ReportRecorded, and status names the attempt",
    () => withHarness({ repository: true }, refusedAtEnd),
    repositoryHarnessMillis,
  )
  it.effect(
    "a review whose worktree changed records an end tree unlike its start",
    () => withHarness({ repository: true }, reviewEndDiffers),
    repositoryHarnessMillis,
  )
  it.effect(
    "status names an interrupted attempt, and the same attempt once the owner attests it ended",
    () => withHarness({}, interruptedNamed),
  )
})

describe("kept refs at the close and in status", () => {
  it.effect(
    "close --finished removes the session's refs, orphans included",
    () => withHarness({ repository: true }, finishedRemovesRefs),
    repositoryHarnessMillis,
  )
  it.effect(
    "status lists a dangling symbolic ref of the session as an orphan, and close --finished removes it (review 2 F2)",
    () => withHarness({ repository: true }, finishedRemovesDangling),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --abandoned keeps them, and status lists them with an orphan marked",
    () => withHarness({ repository: true }, abandonedKeepsRefs),
    repositoryHarnessMillis,
  )
  it.effect(
    "a failed deletion fails the close with KeptRefsRemain, the close standing, and status lists the ref",
    () => withHarness({ repository: true }, failedDeletionRemains),
    repositoryHarnessMillis,
  )
  it.effect(
    "status reports the listing skipped when git cannot run",
    () => withHarness({ repository: true }, listingSkipped),
    repositoryHarnessMillis,
  )
  it.effect(
    "a file under the session's prefix whose name holds a newline aborts neither status nor close --finished (review 3 F4)",
    () => withHarness({ repository: true }, nonRefFileAbortsNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "in a reftable repository, status shows the refs it could list and the listing incomplete with its reason (review 3 F3)",
    () => withHarness({}, reftableStatusIncomplete),
    repositoryHarnessMillis,
  )
  it.effect(
    "in a reftable repository, close --finished is recorded and succeeds, deleting the listed ref and leaving the dangling one, and status reports the listing incomplete (review 3 F3 re-review)",
    () => withHarness({ repository: true }, reftableFinishedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "in a reftable repository, close --finished deletes an alias of the open ref that sorts after it, dangling by its turn (review 3 F3 re-review)",
    () => withHarness({ repository: true }, reftableAliasClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "status lists a dangling symbolic ref stored as a symbolic link, and close --finished removes it (review 3 F3 re-review)",
    () => withHarness({ repository: true }, finishedRemovesSymlinkRef),
    repositoryHarnessMillis,
  )
  it.effect(
    "status lists a ref whose object is missing as an orphan beside the healthy refs, and close --finished removes them all (dogfood-8a3)",
    () => withHarness({ repository: true }, finishedRemovesMissingObjectRef),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --finished with the session's directory linked to refs/heads is recorded, deletes no branch, and reports KeptRefsRemain (review F3A)",
    () =>
      withHarness({ repository: true }, linkedSessionDirectoryKeepsBranches),
    repositoryHarnessMillis,
  )
})
