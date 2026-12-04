// Shared steps of the project-log ruling tests: the busy wait, a session id, a
// bound event, a kept snapshot, a log path and the version an append raises
// a log to.
// Split from project-log-rulings.test.ts; its full header is in
// project-log-rulings.test.ts.
import { expect } from "@effect/vitest"
import { Effect } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  LedgerBound,
  LogPosition,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { versionOf } from "./store-version-fixtures.ts"

export const busyMillis = 50

export const sessionId = SessionId.make("s-1")

export const bound = new LedgerBound({ path: "/ledger/ledger.sqlite" })

export const snapshotKept = new SnapshotKept({
  sessionId,
  point: new KeptAtOpen(),
  tree: Revision.make("a".repeat(40)),
  ref: "refs/tarlatan/s-1/open",
  excludeDigest: Sha256.make(
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ),
})

/** Runs `use` with the path of a log in a fresh temporary directory, removed
 * afterwards. */
export const withLogPath = <A, E>(
  use: (path: string) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-log-`)
  return Effect.ensuring(
    Effect.scoped(use(`${dir}/log.sqlite`)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

/** Appends `bound` and sees the log at 1, then appends `raising` alone and sees
 * it at 2. */
export const raisedBy = (raising: ProjectEvent) => (path: string) =>
  Effect.gen(function* () {
    const log = yield* openProjectLog(path, busyMillis)
    yield* log.append(LogPosition.make(0), [bound])
    expect(yield* versionOf(path)).toBe(1)
    yield* log.append(LogPosition.make(1), [raising])
    expect(yield* versionOf(path)).toBe(2)
  })
