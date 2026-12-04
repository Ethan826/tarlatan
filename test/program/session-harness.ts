// Test harness for the assisted-session Program tests: a real project
// log, ledger and lock in a temporary directory, real state files, a fake
// client, and wrappers (session-tracing.ts) that record every write in
// one ordered trace and can inject a failure at a chosen write. A
// recorded supervisor worktree and a task file are in place, and so is
// the reviewer's Codex home with a stand-in login (dogfood-9). The
// worktree is made up unless a test asks for a real one; the handoff's
// git work runs real git through a traced process call.
import { Array as Arr, Effect } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { LogPosition } from "../../src/domain/events.ts"
import { type LedgerRow } from "../../src/domain/ledger.ts"
import {
  type HarnessOptions,
  type Harness,
  defaults,
} from "./session-harness-types.ts"
import { build } from "./session-harness-build.ts"
export {
  repositoryRoot,
  project,
  head,
  pins,
  nowMono,
  repositoryHarnessMillis,
  reading,
} from "./session-harness-constants.ts"
export {
  type WalkScript,
  type KeeperCall,
  fakeKeptTree,
  emptyDigest,
  fakeKeeper,
  type RestorerCall,
  type RestorerScript,
  scriptedRestorer,
} from "./session-harness-fakes.ts"
export {
  type Harness,
  type HarnessOptions,
  defaults,
  statusOver,
} from "./session-harness-types.ts"

export {
  type Injections,
  type TraceEntry,
  ledgerRows,
  logBatch,
  published,
  started,
} from "./session-tracing.ts"

/** Runs `use` over a fresh harness and removes its directory afterwards. */
export const withHarness = <A, E>(
  options: Partial<HarnessOptions>,
  use: (harness: Harness) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-session-`)
  return Effect.ensuring(
    Effect.scoped(Effect.flatMap(build(dir, { ...defaults, ...options }), use)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

/** Every event in the log, in order. */
export const eventsOf = (harness: Harness) =>
  Effect.map(
    harness.context.capabilities.log.readFrom(LogPosition.make(0)),
    (logged) => Arr.map(logged, (entry) => entry.event),
  )

/** Every ledger row, in seq order. */
export const rowsOf = (
  harness: Harness,
): Effect.Effect<ReadonlyArray<LedgerRow>, unknown> =>
  harness.rawLedger.transact((tx) =>
    Effect.map(tx.read, (snapshot) =>
      Arr.map(snapshot.entries, (entry) => entry.row),
    ),
  )
