// `back-up` over a real repository (v0.2.0 design, "Back-up", "The
// restore"; dogfood-8c owner rulings 1, 5 to 9). A back-up to an
// implementation restores its kept end tree exactly, keeps an ignored
// file, moves neither HEAD nor the base, and a later launch writes new
// refs under a fresh opId; one to a correction restores its kept end tree,
// not its start; one to a review restores the tree it was given
// even when the reviewer changed the worktree, and `correct` runs on it;
// `back-up open` restores the open tree, also over the files an
// implementer changed before it crashed. A back-up to a review puts that
// review's findings draft back for the owner; when that write fails, the
// session stays held and the rerun writes it. A back-up from a rejected review
// to the earlier implementation clears the rejection. A back-up refunds the corrections
// it supersedes, or keeps them counted with `--keep-count`, which the next
// `correct` shows. After a back-up to an earlier review R1, the next
// correction, `overrule` and `close --unconverged` are decided on R1, not
// on a later review, and rulings made after R1 stay in force. An
// unremovable path holds the session, moves nothing, shows in status, and
// `close --abandoned` closes with the refs kept; a pre-check refusal
// appends nothing and leaves the files as they were.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Exit,
  Option,
  Order,
  Schema,
  String as Str,
} from "effect"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
  BriefRecorded,
  HandoffApproved,
  Intended,
  type ProjectEvent,
  ReviewChecked,
  SessionClosed,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type OpId, Revision } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-snapshots.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import {
  AwaitingHandoff,
  OpenNoAttempt,
  type OpenSession,
} from "../../src/domain/session-state.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { correct, findingsCopyPath } from "../../src/program/correct.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import { BackUpHeld, BackUpRefused } from "../../src/program/session-errors.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import type { GitInvocation } from "../../src/runtime/git.ts"
import { StateFileFailed } from "../../src/runtime/state-files.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import { codexReviewFindings } from "../fixtures/clients/codex-review-findings.ts"
import { codexReviewTwoFindings } from "../fixtures/clients/codex-review-two-findings.ts"
import { git } from "../runtime/git-repo.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  correctedFrom,
  draftPathOf,
  editing,
  eventsWhere,
  findingsFileOf,
  implemented,
  ownerFindings,
  rejected,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { commandOf } from "./session-tracing.ts"
import { failsWith, opened, refusedFor } from "./session-steps.ts"

/** The ignore rules the worktree holds, untracked, before the session opens. */
const ignoreRules = "*.log\n"

/** The text the implementer leaves in `greeting.txt`. */
const implementedGreeting = "Hello, world.\n"

/** The text the first correction leaves in `greeting.txt`. */
const correctedGreeting = "Hello, Ada.\n"

/** The owner's `back-up` to `target`, with `--attest` and, when asked, `--keep-count`. */
const backedUpTo = (
  harness: Harness,
  target: BackUpTarget,
  keepCount = false,
) =>
  backUp(harness.context, {
    target,
    keepCount,
    note: "Back to a known point.",
    attest: true,
  })

/** The attempts launched in `role`, in log order. */
const launchedAs = (harness: Harness, role: Role) =>
  Effect.map(eventsWhere(harness, Schema.is(Intended)), (intents) =>
    Arr.filter(intents, (intent) => intent.step.role === role),
  )

/** The `index`th attempt launched in `role`, from 0; the test fails when there is none. */
const launchedAt = (harness: Harness, role: Role, index: number) =>
  Effect.flatMap(launchedAs(harness, role), (intents) =>
    Effect.fromOption(Arr.get(intents, index)),
  )

/** The back-up target of the attempt `intent` launched. */
const toAttemptOf = (intent: Intended) =>
  new BackUpToAttempt({ opId: intent.opId })

/** Whether two kept points are the same, read by the test itself. */
const isPoint = (
  point: KeptPoint,
  wanted: "open" | "start" | "end",
  opId: Option.Option<OpId>,
) =>
  wanted === "open"
    ? Schema.is(KeptAtOpen)(point)
    : wanted === "start"
      ? Schema.is(KeptAtStart)(point) && Option.contains(opId, point.opId)
      : Schema.is(KeptAtEnd)(point) && Option.contains(opId, point.opId)

/** The `SnapshotKept` of `wanted` (of attempt `opId` for a start or an end) in the log; the test fails when there is none. */
const keptOf = (
  harness: Harness,
  wanted: "open" | "start" | "end",
  opId: Option.Option<OpId> = Option.none(),
) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(SnapshotKept)), (kept) =>
    Effect.fromOption(
      Arr.findLast(kept, (event) => isPoint(event.point, wanted, opId)),
    ),
  )

/** A fresh snapshot of the worktree's covered contents. */
const snapshotNow = (harness: Harness) => {
  const { path, gitDir, commonDir } = harness.worktree
  return harness.context.capabilities
    .handoffGit({ path, gitDir, commonDir })
    .snapshot(harness.base)
}

/** The open session's facts now; the test fails when none is open. */
const sessionNow = (harness: Harness) =>
  Effect.flatMap(
    eventsOf(harness),
    (events): Effect.Effect<OpenSession, unknown> =>
      Effect.fromOption(openSessionOf(foldSession(events).state)),
  )

/** The text of `greeting.txt` in the worktree. */
const greeting = (harness: Harness) =>
  readFileSync(`${harness.worktree.path}/greeting.txt`, "utf8")

/** Writes `text` to `greeting.txt` in the worktree. */
const writeGreeting = (harness: Harness, text: string) => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/** The refs the real keeper's `update-ref` calls wrote, in order; deletions are left out. */
const refsWritten = (
  calls: ReadonlyArray<GitInvocation>,
): ReadonlyArray<string> =>
  Arr.getSomes(Arr.map(calls, (call) => refWrittenBy(commandOf(call))))

/** The ref an `update-ref --no-deref <ref> ...` writes; none for any other command or a deletion. */
const refWrittenBy = (args: ReadonlyArray<string>): Option.Option<string> =>
  Arr.contains(args, "update-ref") && !Arr.contains(args, "-d")
    ? Option.flatMap(
        Arr.findFirstIndex(args, (arg) => arg === "--no-deref"),
        (index) => Arr.get(args, index + 1),
      )
    : Option.none()

/** The refs under `refs/tarlatan/` in the worktree's repository. */
const refsListed = (harness: Harness) =>
  Effect.map(
    git(
      harness.worktree.path,
      "for-each-ref",
      "--format=%(refname)",
      "refs/tarlatan/",
    ),
    (listing) => Arr.filter(Str.split("\n")(listing), Str.isNonEmpty),
  )

const restoresImplementation = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/.gitignore`, ignoreRules)
    yield* afterFindings(harness)
    yield* corrected(harness)
    expect(greeting(harness)).toBe(correctedGreeting)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const kept = yield* keptOf(harness, "end", Option.some(implementation.opId))
    writeFileSync(`${path}/kept.log`, "ignored output\n")
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const result = yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(implementation),
    })
    expect(yield* snapshotNow(harness)).toBe(kept.tree)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(readFileSync(`${path}/.gitignore`, "utf8")).toBe(ignoreRules)
    expect(existsSync(`${path}/stray.txt`)).toBe(false)
    expect(readFileSync(`${path}/kept.log`, "utf8")).toBe("ignored output\n")
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({
      opId: implementation.opId,
      session: { opened: { baseRevision: harness.base }, corrections: 0 },
    })
    const relaunch = yield* reviewed(harness)
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.opId)).toEqual(
      Arr.dedupe(Arr.map(intents, (intent) => intent.opId)),
    )
    const listed = yield* refsListed(harness)
    expect(listed).toEqual(Arr.dedupe(listed))
    expect(Arr.filter(listed, Str.includes(`/${relaunch.opId}/`))).toHaveLength(
      2,
    )
    const written = refsWritten(harness.refGitCalls)
    expect(written).toEqual(Arr.dedupe(written))
    expect(Arr.sort(written, Order.String)).toEqual(
      Arr.sort(listed, Order.String),
    )
  })

/** A review asking for changes whose reviewer also rewrites `greeting.txt` while it runs. */
const reviewerThatEdits = {
  ...codexReviewFindings,
  alongside: (launch: { readonly cwd: string }) => {
    writeFileSync(
      `${launch.cwd}/greeting.txt`,
      "Changed while it was reviewed.\n",
    )
  },
}

const restoresReviewedTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, reviewerThatEdits)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const start = yield* keptOf(harness, "start", Option.some(firstReview.opId))
    const end = yield* keptOf(harness, "end", Option.some(firstReview.opId))
    expect(end.tree).not.toBe(start.tree)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["TreeChanged"],
    )
    yield* backedUpTo(harness, toAttemptOf(firstReview))
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(yield* sessionNow(harness)).toMatchObject({
      reviewedTree: Option.some(start.tree),
    })
    const correction = yield* corrected(harness)
    expect(correction.outcome).toEqual(new Success())
  })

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

/** An implementer that rewrites `greeting.txt` and adds a file, then is killed before any result. */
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

/**
 * Opens, implements, reviews (R1), corrects (C1), reviews again (R2) and
 * corrects again (C2) to `Hello, Grace.`: the session's corrections reach
 * the limit of two. Returns R2's `Intended`.
 */
const atTheLimit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    expect((yield* sessionNow(harness)).corrections).toBe(2)
    return yield* launchedAt(harness, Roles.Reviewer, 1)
  })

const refundAllowsCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    const secondReview = yield* atTheLimit(harness)
    yield* backedUpTo(harness, toAttemptOf(secondReview))
    expect(greeting(harness)).toBe(correctedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(1)
    const third = yield* corrected(
      harness,
      editing("Hello, Lin.\n", "Named Lin."),
      { waive: true },
    )
    expect(third.outcome).toEqual(new Success())
    expect((yield* sessionNow(harness)).corrections).toBe(2)
  })

const restoresCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* atTheLimit(harness)
    expect(greeting(harness)).toBe("Hello, Grace.\n")
    const firstCorrection = yield* launchedAt(harness, Roles.Corrector, 0)
    const start = yield* keptOf(
      harness,
      "start",
      Option.some(firstCorrection.opId),
    )
    const end = yield* keptOf(harness, "end", Option.some(firstCorrection.opId))
    expect(end.tree).not.toBe(start.tree)
    const result = yield* backedUpTo(harness, toAttemptOf(firstCorrection))
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(firstCorrection),
    })
    expect(yield* snapshotNow(harness)).toBe(end.tree)
    expect(greeting(harness)).toBe(correctedGreeting)
    expect(
      Revision.make(yield* git(harness.worktree.path, "rev-parse", "HEAD")),
    ).toBe(harness.base)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({
      opId: firstCorrection.opId,
      usable: true,
      session: { corrections: 1 },
    })
  })

const clearsLaterRejection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* rejected(harness)
    expect(foldSession(yield* eventsOf(harness)).state).toMatchObject({
      _tag: "Rejected",
      fromOpId: firstReview.opId,
    })
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(greeting(harness)).toBe(implementedGreeting)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId, usable: true })
    const relaunch = yield* reviewed(harness)
    expect(relaunch.opId).not.toBe(firstReview.opId)
  })

const keepCountRefusesCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    const secondReview = yield* atTheLimit(harness)
    yield* backedUpTo(harness, toAttemptOf(secondReview), true)
    expect(greeting(harness)).toBe(correctedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(2)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["CorrectionsExhausted"],
    )
  })

/** The ruling the owner adds after review R1, which every later brief carries. */
const laterRuling = "End every greeting with a period."

/** The owner's reason for overruling R2's finding F2, which the overrule's ruling quotes. */
const laterOverruleNote = "Only R2 asked for this, and it is out of scope."

/**
 * The line the owner adds to R1's findings for the correction after the
 * back-up, so its bytes, and the copy published for them, differ from the
 * first correction's (owner finding F4 of the correction).
 */
const laterFindingsNote = "\nOwner: keep the greeting on one line.\n"

/** The text of the brief recorded for `intent`. */
const briefOf = (harness: Harness, intent: Intended) =>
  Effect.map(
    Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
      Effect.fromOption(
        Arr.findFirst(briefs, (brief) => brief.opId === intent.opId),
      ),
    ),
    (brief) => readFileSync(brief.briefPath, "utf8"),
  )

/** The events of the log after the `count` first. */
const eventsAfter = (events: ReadonlyArray<ProjectEvent>, count: number) =>
  Arr.drop(events, count)

const decidedOnTheTarget = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const draftPath = yield* draftPathOf(harness)
    const firstDraft = readFileSync(draftPath, "utf8")
    yield* corrected(harness)
    yield* reviewed(harness, codexReviewTwoFindings)
    expect(readFileSync(draftPath, "utf8")).not.toBe(firstDraft)
    expect(readFileSync(draftPath, "utf8")).toContain("F2")
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const secondReview = yield* launchedAt(harness, Roles.Reviewer, 1)
    yield* addRuling(harness.context, {
      text: laterRuling,
      supersedes: Option.none(),
    })
    const laterOverrule = yield* overrule(harness.context, {
      findingId: "F2",
      note: laterOverruleNote,
      reviewOpId: Option.none(),
    })
    expect(laterOverrule).toMatchObject({
      reviewOpId: secondReview.opId,
      findingId: "F2",
    })
    yield* backedUpTo(harness, toAttemptOf(firstReview))
    expect(readFileSync(draftPath, "utf8")).toBe(firstDraft)
    expect(readFileSync(draftPath, "utf8")).not.toContain("F2")
    const reviewedTree = (yield* keptOf(
      harness,
      "start",
      Option.some(firstReview.opId),
    )).tree
    const afterBackUp = yield* sessionNow(harness)
    expect(afterBackUp).toMatchObject({
      reviewedTree: Option.some(reviewedTree),
      corrections: 0,
    })
    expect(afterBackUp.overrules).toContainEqual({
      reviewOpId: secondReview.opId,
      findingId: "F2",
      rulingId: laterOverrule.rulingId,
    })
    yield* refusedFor(
      harness,
      overrule(harness.context, {
        findingId: "F2",
        note: "R1 never said it.",
        reviewOpId: Option.none(),
      }),
      ["FindingNotRecorded"],
    )
    const overruled = yield* overrule(harness.context, {
      findingId: "F1",
      note: "A name is not required.",
      reviewOpId: Option.none(),
    })
    expect(overruled).toMatchObject({
      reviewOpId: firstReview.opId,
      findingId: "F1",
    })
    writeGreeting(harness, correctedGreeting)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["TreeChanged"],
    )
    writeGreeting(harness, implementedGreeting)
    const before = Arr.length(yield* eventsOf(harness))
    const laterFindings = `${firstDraft}${laterFindingsNote}`
    writeFileSync(findingsFileOf(harness), laterFindings)
    yield* correctedFrom(harness, findingsFileOf(harness))
    const batch = eventsAfter(yield* eventsOf(harness), before)
    const checked = yield* Effect.fromOption(
      Arr.findFirst(batch, Schema.is(ReviewChecked)),
    )
    expect(checked).toMatchObject({
      reviewOpId: firstReview.opId,
      reviewedTree,
    })
    const handoff = yield* Effect.fromOption(
      Arr.findFirst(batch, Schema.is(HandoffApproved)),
    )
    expect(handoff).toMatchObject({
      fromOpId: firstReview.opId,
      toRole: Roles.Corrector,
      tree: reviewedTree,
    })
    const sha256 = yield* Effect.fromOption(handoff.findingsSha256)
    const sessionId = yield* sessionIdOf(harness)
    const { stateDir } = harness.context.settings
    expect(
      readFileSync(
        findingsCopyPath(stateDir, sessionId, firstReview.opId, sha256),
        "utf8",
      ),
    ).toBe(laterFindings)
    expect(
      existsSync(
        findingsCopyPath(stateDir, sessionId, secondReview.opId, sha256),
      ),
    ).toBe(false)
    expect(secondReview.opId).not.toBe(firstReview.opId)
    const brief = yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Corrector, 1),
    )
    expect(brief).toContain(laterRuling)
    expect(brief).toContain(laterOverruleNote)
  })

/** Whether `path` is a session's findings draft, the file a back-up to a review publishes. */
const isFindingsDraft = Str.endsWith(".findings-draft.md")

/**
 * A back-up to review R1 past a later R2 whose draft write fails after the
 * tree is restored (owner finding F3 of the correction): the request stays
 * held with no result and R2's draft in place; the matching rerun appends
 * no request, publishes R1's draft and appends exactly one `BackedUp`. A
 * command that appended `BackedUp` before the draft, or a rerun that
 * skipped the draft, fails here.
 */
const draftFailureHolds = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const draftPath = yield* draftPathOf(harness)
    const firstDraft = readFileSync(draftPath, "utf8")
    yield* corrected(harness)
    yield* reviewed(harness, codexReviewTwoFindings)
    const secondDraft = readFileSync(draftPath, "utf8")
    expect(secondDraft).not.toBe(firstDraft)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const start = yield* keptOf(harness, "start", Option.some(firstReview.opId))
    harness.inject.publishFails = Option.some(isFindingsDraft)
    const exit = yield* Effect.exit(
      backedUpTo(harness, toAttemptOf(firstReview)),
    )
    failsWith(exit, Schema.is(StateFileFailed))
    expect(Option.isNone(harness.inject.publishFails)).toBe(true)
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    expect(readFileSync(draftPath, "utf8")).toBe(secondDraft)
    const held = yield* eventsOf(harness)
    expect(Option.exists(Arr.last(held), Schema.is(BackUpRequested))).toBe(true)
    expect(Arr.filter(held, Schema.is(BackedUp))).toEqual([])
    expect(Option.isSome((yield* sessionNow(harness)).heldRestore)).toBe(true)
    const rerun = yield* backUp(harness.context, {
      target: toAttemptOf(firstReview),
      keepCount: false,
      note: "Once more.",
      attest: true,
    })
    expect(rerun).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(firstReview),
    })
    expect(readFileSync(draftPath, "utf8")).toBe(firstDraft)
    const after = yield* eventsOf(harness)
    expect(eventsAfter(after, Arr.length(held))).toEqual([rerun])
    expect(Arr.filter(after, Schema.is(BackUpRequested))).toHaveLength(1)
    expect(Arr.filter(after, Schema.is(BackedUp))).toHaveLength(1)
    const session = yield* sessionNow(harness)
    expect(Option.isNone(session.heldRestore)).toBe(true)
    expect(session.reviewedTree).toEqual(Option.some(start.tree))
  })

const unconvergedOnTheTarget = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* overrule(harness.context, {
      findingId: "F1",
      note: "Settled for R2.",
      reviewOpId: Option.none(),
    })
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* backedUpTo(harness, toAttemptOf(firstReview), true)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: firstReview.opId,
      session: { corrections: 2 },
    })
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["CorrectionsExhausted"],
    )
    const closed = yield* closeSession(harness.context, {
      how: CloseKinds.Unconverged,
      note: "Out of rounds.",
    })
    expect(closed).toMatchObject({ how: CloseKinds.Unconverged })
    expect(closed).toBeInstanceOf(SessionClosed)
  })

/** The line's position after `events`. */
const positionAfter = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(lineOf(events), (line) => line.position)

/** The directory the restore cannot empty: its mode leaves no write permission. */
const lockedDirectory = "ro"

/** The modes of the locked directory: read and search only, and the usual one to undo it. */
const readOnlyMode = 0o555
const writableMode = 0o755

/**
 * After a counted correction, a back-up to the open without `--keep-count`
 * (which, once complete, would refund that correction) meets an
 * unremovable path: the incomplete result moves nothing, so the count
 * stays at one (owner finding F2 of the correction); a fold that reset or
 * refunded it on `BackUpIncomplete` fails here.
 */
const unremovableHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* afterFindings(harness)
    yield* corrected(harness)
    const correction = yield* launchedAt(harness, Roles.Corrector, 0)
    mkdirSync(`${path}/${lockedDirectory}`)
    writeFileSync(`${path}/${lockedDirectory}/new.txt`, "cannot go\n")
    chmodSync(`${path}/${lockedDirectory}`, readOnlyMode)
    const before = yield* eventsOf(harness)
    expect((yield* sessionNow(harness)).corrections).toBe(1)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpHeld))
    const after = yield* eventsOf(harness)
    const result = yield* Effect.fromOption(Arr.last(after))
    expect(Schema.is(BackUpIncomplete)(result)).toBe(true)
    expect(result).toMatchObject({
      target: new BackUpToOpen(),
      paths: [`${lockedDirectory}/new.txt`],
    })
    const was = foldSession(before).state
    const now = foldSession(after).state
    expect(now).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: correction.opId,
      session: { corrections: 1 },
    })
    expect(
      Option.map(openSessionOf(now), (session) => session.corrections),
    ).toEqual(Option.map(openSessionOf(was), (session) => session.corrections))
    expect(positionAfter(after)).toEqual(positionAfter(before))
    const shown = yield* status(harness.status)
    expect(Option.getOrUndefined(shown.heldRestore)).toMatchObject({
      request: { target: new BackUpToOpen(), keepCount: false },
      last: Option.some(result),
    })
    const refsBefore = yield* refsListed(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "Giving up on this one.",
    })
    expect(
      Option.exists(
        Arr.last(yield* eventsOf(harness)),
        Schema.is(SessionClosed),
      ),
    ).toBe(true)
    expect(Arr.isReadonlyArrayNonEmpty(refsBefore)).toBe(true)
    expect(yield* refsListed(harness)).toEqual(refsBefore)
  })

/** Runs `use`, then makes the locked directory writable again so the harness can remove it. */
const unlockingAfter =
  (use: (harness: Harness) => Effect.Effect<void, unknown>) =>
  (harness: Harness) =>
    Effect.ensuring(
      use(harness),
      Effect.sync(() => {
        const locked = `${harness.worktree.path}/${lockedDirectory}`
        if (existsSync(locked)) chmodSync(locked, writableMode)
      }),
    )

const realRefusalTouchesNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* afterImplement(harness)
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const info = `${harness.worktree.commonDir}/info`
    if (!existsSync(info)) mkdirSync(info)
    const exclude = `${info}/exclude`
    writeFileSync(
      exclude,
      `${existsSync(exclude) ? readFileSync(exclude, "utf8") : ""}*.tmp\n`,
    )
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpRefused))
    expect(
      Exit.isFailure(exit)
        ? Option.getOrUndefined(Exit.findErrorOption(exit))
        : undefined,
    ).toMatchObject({
      _tag: "BackUpRefused",
      refusal: { paths: [".git/info/exclude"] },
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(readFileSync(`${path}/stray.txt`, "utf8")).toBe("partial\n")
  })

describe("back-up over a real repository", () => {
  it.effect(
    "to an implementation restores its kept end tree exactly, keeps ignored files, moves no HEAD, and a launch writes new refs",
    () => withHarness({ repository: true }, restoresImplementation),
    repositoryHarnessMillis,
  )
  it.effect(
    "to a correction restores its kept end tree, not its start, and awaits that correction's handoff",
    () => withHarness({ repository: true }, restoresCorrection),
    repositoryHarnessMillis,
  )
  it.effect(
    "to a review restores the tree it was given though the reviewer changed the worktree, and correct then runs",
    () => withHarness({ repository: true }, restoresReviewedTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "to the open restores the open tree and returns to OpenNoAttempt",
    () => withHarness({ repository: true }, restoresOpenTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "to the open from a crashed implement restores the open tree over the files the implementer left",
    () => withHarness({ repository: true }, restoresOpenAfterCrash),
    repositoryHarnessMillis,
  )
  it.effect(
    "refunds the corrections it supersedes, so the next correct runs",
    () => withHarness({ repository: true }, refundAllowsCorrect),
    repositoryHarnessMillis,
  )
  it.effect(
    "from a rejected review to the earlier implementation clears the rejection, and a review then runs",
    () => withHarness({ repository: true }, clearsLaterRejection),
    repositoryHarnessMillis,
  )
  it.effect(
    "with --keep-count keeps them counted, so the next correct is refused at the limit",
    () => withHarness({ repository: true }, keepCountRefusesCorrect),
    repositoryHarnessMillis,
  )
  it.effect(
    "to R1 past a later R2 on another tree: the next correction, overrule and the rulings are decided on R1",
    () => withHarness({ repository: true }, decidedOnTheTarget),
    repositoryHarnessMillis,
  )
  it.effect(
    "to R1 past R2 with a failed draft write stays held, and the rerun publishes R1's draft and appends one BackedUp",
    () => withHarness({ repository: true }, draftFailureHolds),
    repositoryHarnessMillis,
  )
  it.effect(
    "to R1 at the limit past a later R2: correct and close --unconverged are decided on R1",
    () => withHarness({ repository: true }, unconvergedOnTheTarget),
    repositoryHarnessMillis,
  )
  it.effect(
    "an unremovable path holds the session, moves nothing, shows in status, and close --abandoned keeps the refs",
    () => withHarness({ repository: true }, unlockingAfter(unremovableHolds)),
    repositoryHarnessMillis,
  )
  it.effect(
    "a pre-check refusal appends nothing and leaves the files as they were",
    () => withHarness({ repository: true }, realRefusalTouchesNothing),
    repositoryHarnessMillis,
  )
})
