// Fakes of the session harness: a scripted file walk, a fake snapshot keeper
// with its calls, and a scripted restorer.
import { Array as Arr, Effect, MutableRef, Option } from "effect"
import { LogPosition, type ProjectLog } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Revision } from "../../src/domain/ids.ts"
import { keptRefName } from "../../src/domain/kept-snapshots.ts"
import { SnapshotKept } from "../../src/domain/retry-events.ts"
import { type SessionId, Sha256 } from "../../src/domain/session.ts"
import { type WalkFiles } from "../../src/runtime/file-walk.ts"
import {
  type ListKeptRefs,
  type SnapshotKeeper,
} from "../../src/program/snapshot-keeper.ts"
import { type KeepRequest } from "../../src/program/snapshot-keeping.ts"
import { type Restorer } from "../../src/program/restore.ts"
import { type RestoreTarget } from "../../src/program/restore-site.ts"
import {
  Restored,
  type RestoreRefused,
  type RestoreResult,
} from "../../src/domain/restore.ts"

/**
 * What the harness's walk answers; a test replaces `walk` before the command.
 */
export interface WalkScript {
  walk: WalkFiles
}

/** One call the fake keeper received. */
export type KeeperCall =
  | { readonly kind: "takeAndKeep"; readonly request: KeepRequest }
  | {
      readonly kind: "keep"
      readonly tree: Revision
      readonly request: KeepRequest
    }
  | { readonly kind: "removeSessionRefs"; readonly sessionId: SessionId }

/** The tree the fake keeper reports for every snapshot it takes. */
export const fakeKeptTree = Revision.make("f".repeat(40))

/** The digest the fake keeper reports: the SHA-256 of the empty input. */
export const emptyDigest = Sha256.make(
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
)

/** The ref the fake keeper reports when the request's ids cannot form one. */
const fakeRef = "refs/tarlatan/fake"

/**
 * The made-up worktree's keeper (dogfood-8 owner ruling 8): it runs no
 * git, records each call in `calls`, and keeps every tree at the fixed
 * {@link fakeKeptTree}, on the ref the request names, and removes every ref.
 */
export const fakeKeeper = (calls: Array<KeeperCall>) => (): SnapshotKeeper => ({
  takeAndKeep: (request) =>
    Effect.sync(() => {
      calls.push({ kind: "takeAndKeep", request })
      return keptAs(fakeKeptTree, request)
    }),
  keep: (tree, request) =>
    Effect.sync(() => {
      calls.push({ kind: "keep", tree, request })
      return keptAs(tree, request)
    }),
  removeSessionRefs: (sessionId) =>
    Effect.sync(() => {
      calls.push({ kind: "removeSessionRefs", sessionId })
      return []
    }),
})

/**
 * One call the scripted restorer received: which step, the base and the
 * target, and the last event the log held when the call ran, read from
 * the log itself, so a test sees whether a request was committed before
 * the restore (task review finding F3).
 */
export interface RestorerCall {
  readonly kind: "precheck" | "apply"
  readonly base: Revision
  readonly target: RestoreTarget
  readonly lastLogged: Option.Option<ProjectEvent>
}

/**
 * What the scripted restorer answers: `precheck` to every pre-check, and
 * the verdicts of its applies in order, `Restored` once they run out.
 */
export interface RestorerScript {
  precheck: Option.Option<RestoreRefused>
  results: ReadonlyArray<RestoreResult>
}

/**
 * Records `call` in `calls` with the last event `log` holds
 * now. A log that cannot be read is a broken harness, a defect.
 */
const recordCall = (
  calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>,
  log: ProjectLog,
  call: Omit<RestorerCall, "lastLogged">,
) =>
  Effect.flatMap(Effect.orDie(log.readFrom(LogPosition.make(0))), (logged) =>
    Effect.sync(() =>
      MutableRef.update(
        calls,
        Arr.append({
          ...call,
          lastLogged: Option.map(Arr.last(logged), (entry) => entry.event),
        }),
      ),
    ),
  )

/** The number of applies `calls` holds so far. */
const appliesIn = (calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>) =>
  Arr.length(Arr.filter(MutableRef.get(calls), (call) => call.kind === "apply"))

/**
 * The made-up worktree's restorer (dogfood-8b owner ruling 6): it runs no
 * git, records each call in `calls` with the last event of `log` at that
 * moment, and answers as `script` says.
 */
export const scriptedRestorer =
  (
    calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>,
    script: RestorerScript,
    log: ProjectLog,
  ) =>
  (): Restorer => ({
    precheck: (base, target) =>
      Effect.map(
        recordCall(calls, log, { kind: "precheck", base, target }),
        () => script.precheck,
      ),
    apply: (base, target) =>
      Effect.suspend(() => {
        const result = Option.getOrElse(
          Arr.get(script.results, appliesIn(calls)),
          (): RestoreResult => new Restored(),
        )
        return Effect.as(
          recordCall(calls, log, { kind: "apply", base, target }),
          result,
        )
      }),
  })

/** The `SnapshotKept` the fake keeper reports for `tree`. */
const keptAs = (tree: Revision, request: KeepRequest) =>
  new SnapshotKept({
    sessionId: request.sessionId,
    point: request.point,
    tree,
    ref: Option.getOrElse(
      keptRefName(request.sessionId, request.point),
      () => fakeRef,
    ),
    excludeDigest: emptyDigest,
  })

/** The made-up worktree's ref listing: no refs, and no git run. */
export const noKeptRefs: ListKeptRefs = () =>
  Effect.succeed({ entries: [], incomplete: Option.none() })
