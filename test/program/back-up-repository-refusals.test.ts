// An unremovable path holds the session, moves nothing, shows in status,
// and `close --abandoned` closes with the refs kept; a pre-check refusal
// appends nothing and leaves the files as they were.
// Split from back-up-repository.test.ts; its full header is in
// back-up-repository-restore.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import {
  BackUpIncomplete,
  BackUpToOpen,
  SessionClosed,
} from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { BackUpHeld, BackUpRefused } from "../../src/program/session-errors.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { afterFindings, afterImplement, corrected } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith } from "./session-steps.ts"
import { changed } from "./change-steps.ts"
import {
  implementedGreeting,
  backedUpTo,
  launchedAt,
  sessionNow,
  greeting,
  refsListed,
  positionAfter,
} from "./back-up-repository-fixtures.ts"

/**
 * The directory the restore cannot empty: its mode leaves no write permission.
 */
const lockedDirectory = "ro"

/**
 * The modes of the locked directory: read and search only, and the usual one to
 * undo it.
 */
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
    // Logged, so back-up's drift check passes and the restore meets the
    // path (dogfood-22 owner ruling 8).
    yield* changed(harness)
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

/**
 * Runs `use`, then makes the locked directory writable again so the harness can
 * remove it.
 */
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
    // Logged, so back-up's drift check passes and the pre-check decides
    // (dogfood-22 owner ruling 8).
    yield* changed(harness)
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
    "an unremovable path holds the session, moves nothing, shows in " +
      "status, and close --abandoned keeps the refs",
    () => withHarness({ repository: true }, unlockingAfter(unremovableHolds)),
    repositoryHarnessMillis,
  )
  it.effect(
    "a pre-check refusal appends nothing and leaves the files as they were",
    () => withHarness({ repository: true }, realRefusalTouchesNothing),
    repositoryHarnessMillis,
  )
})
