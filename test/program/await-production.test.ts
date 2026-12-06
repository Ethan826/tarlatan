// `tl await` over the production reader (dogfood-21 owner ruling 6,
// finding F1): on a real log in a temporary state directory, with a
// launcher record for this test's own process, `await` through
// production's own composition (`productionAwaitObserved`, which
// `productionAwait` is, its reads only counted) sees an end appended by a
// second connection holding the project lock once its first polling round
// has read the log, so it reads each round afresh rather than one cached
// snapshot, and holds no lock that would stop the append. A
// log stamped 6 is refused with its own failure, and a state directory
// with no log gives `AwaitStateMissing` and is left as it was. Real time:
// the loop polls every 2 seconds, so the end is seen in the second round.
import { describe, expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber, Option, Ref, Schema } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { AwaitStateMissing } from "../../src/domain/await.ts"
import { Clients } from "../../src/domain/clients.ts"
import { LogPosition } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { LauncherRecorded, UtcZone } from "../../src/domain/launcher.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { CostUnrecorded } from "../../src/domain/step-cost-totals.ts"
import {
  knownLogVersion,
  StoreVersionNewer,
} from "../../src/domain/store-version.ts"
import { utcStartOf } from "../../src/format/utc-start.ts"
import { AttemptRecorded } from "../../src/program/attempt.ts"
import {
  productionAwait,
  productionAwaitObserved,
} from "../../src/program/await.ts"
import type { AwaitReads } from "../../src/program/await-reads.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import {
  finished,
  grantId,
  intended,
  opId,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import { setVersion } from "../runtime/store-version-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"

/** How long the stores here wait for a lock, in milliseconds. */
const busyMillis = 1_000

/**
 * The log reads an explicit `await` has taken once its first polling round
 * has read the log: the lookup's and the round's.
 */
const firstRoundReads = 2

/**
 * `reads` with `done` completed once {@link firstRoundReads} log reads
 * have returned, so the test appends the end only after `await` has read
 * the incomplete log in its first polling round (correction finding F2):
 * a reader that kept its first snapshot would then never see the end.
 */
const signalled = <E>(reads: AwaitReads<E>, done: Signal) =>
  Effect.map(Ref.make(0), countedWith(reads, done))

/** What the test waits on: the count of log reads, at the first round. */
type Signal = Deferred.Deferred<number>

/** `reads` whose log reads are counted in `count`. */
const countedWith =
  <E>(reads: AwaitReads<E>, done: Signal) =>
  (count: Ref.Ref<number>): AwaitReads<E> => ({
    ...reads,
    readEvents: Effect.tap(reads.readEvents, () => counted(count, done)),
  })

/**
 * Counts one log read, completing `done` with the count at
 * {@link firstRoundReads}.
 */
const counted = (count: Ref.Ref<number>, done: Signal) =>
  Effect.flatMap(Ref.updateAndGet(count, increment), (reads) =>
    reads === firstRoundReads
      ? Effect.asVoid(Deferred.succeed(done, reads))
      : Effect.void,
  )

/** One more. */
const increment = (n: number) => n + 1

/** Writes a configuration whose state directory is `${dir}/state`. */
const configIn = (dir: string) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: {
      [Clients.Claude]: "2.1.328 (Claude Code)",
      [Clients.Codex]: "codex-cli 0.170.0",
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/** The log of `dir`'s state directory. */
const logPath = (dir: string) => `${dir}/state/log.sqlite`

/** Appends `events` at `position` through a connection of its own. */
const appended = (
  dir: string,
  position: number,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.scoped(
    Effect.flatMap(openProjectLog(logPath(dir), busyMillis), (log) =>
      log.append(LogPosition.make(position), events),
    ),
  )

/** This process as the launcher of op-1, its start read from a UTC listing. */
const ownLauncher = Effect.map(
  readProcesses(new UtcZone()),
  (listing) =>
    new LauncherRecorded({
      opId: opId(1),
      pid: process.pid,
      startedAt: utcStartOf(listing, process.pid),
    }),
)

/**
 * `await op-1` through production's own composition
 * (`productionAwaitObserved`, which `productionAwait` is), with `done`
 * completed once its first polling round has read the log.
 */
const awaitSignalled = (config: string, done: Signal) =>
  productionAwaitObserved((reads) => signalled(reads, done))(config, {
    opId: Option.some(opId(1)),
    timeoutSeconds: Option.none(),
  })

const seesLaterEnd = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    const config = configIn(dir)
    const launcher = yield* ownLauncher
    expect(Option.isSome(launcher.startedAt)).toBe(true)
    yield* appended(dir, 0, [opened(), intended(1), launcher])
    const firstRound = yield* Deferred.make<number>()
    const waiting = yield* Effect.forkChild(
      Effect.scoped(awaitSignalled(config, firstRound)),
    )
    yield* Deferred.await(firstRound)
    expect(waiting.pollUnsafe()).toBeUndefined()
    yield* Effect.scoped(
      Effect.andThen(
        tryLock(`${dir}/state/lock.sqlite`),
        appended(dir, 3, [finished(1, new Success()), reported(1)]),
      ),
    )
    const result = yield* Fiber.join(waiting)
    expect(result).toEqual(
      new AttemptRecorded({
        opId: opId(1),
        grantId: grantId(1),
        outcome: new Success(),
        rawPath: "/state/op-1.jsonl",
        handoffPath: "/state/op-1.md",
        cost: new CostUnrecorded(),
      }),
    )
  })

const newerLogRefused = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    yield* appended(dir, 0, [opened(), intended(1)])
    yield* setVersion(logPath(dir), knownLogVersion + 1)
    const failure = yield* Effect.flip(
      Effect.scoped(
        productionAwait(configIn(dir), {
          opId: Option.some(opId(1)),
          timeoutSeconds: Option.none(),
        }),
      ),
    )
    expect(Schema.is(StoreVersionNewer)(failure)).toBe(true)
    expect(failure).toMatchObject({ found: 6, known: 5 })
  })

const missingLogRefused = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    const config = configIn(dir)
    const before = readdirSync(dir).sort()
    const failure = yield* Effect.flip(
      Effect.scoped(
        productionAwait(config, {
          opId: Option.none(),
          timeoutSeconds: Option.none(),
        }),
      ),
    )
    expect(failure).toEqual(new AwaitStateMissing({ stateDir: `${dir}/state` }))
    expect(readdirSync(dir).sort()).toEqual(before)
    expect(readdirSync(`${dir}/state`)).toEqual([])
  })

const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-await-production-`)),
    ),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("await over the production reader (dogfood-21 ruling 6)", () => {
  it.live(
    "sees an end appended under the lock after it began",
    () => withDirectory(seesLaterEnd),
    endToEndMillis,
  )
  it.live(
    "refuses a log stamped 6 with its failure",
    () => withDirectory(newerLogRefused),
    endToEndMillis,
  )
  it.live(
    "fails with AwaitStateMissing on a state directory with no log",
    () => withDirectory(missingLogRefused),
    endToEndMillis,
  )
})
