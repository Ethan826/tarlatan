// `status` through the production composition under the owner's
// requirements B11 and B04 together: it creates nothing, writes nothing
// and stays reachable when the configuration names another target. It
// reports the state directory's target binding (a mismatch is shown, not
// refused) and git's private HOME as B02 judges it. It never makes that
// HOME: when the HOME is missing or fails B02's checks, status says so and
// skips the git-based worktree check instead of running git with it.

// `status`'s ledger finding when the ledger is stamped with a newer store
// version between its open and its read (review finding F6): the finding
// is `StoreVersionNewer` with the version found and no rows, because the
// read decides on the stamp it sees, not the open's.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { StoreVersionNewer } from "../../src/domain/store-version.ts"
import { ledgerTaken } from "../../src/program/status-ledger.ts"
import { openLedgerReader } from "../../src/runtime/state-read.ts"
import { rawExec, setVersion } from "../runtime/store-version-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { ledgerPath } from "./production-harness-ledger.ts"
import { openedSession } from "./production-harness-run.ts"
import { withLayout } from "./production-harness-layout.ts"

/** How long the test's ledger reader waits for a lock, in milliseconds. */
const readerBusyMillis = 1_000

/**
 * Review finding F6, one level below `main`: production status opens and
 * reads the ledger in one call, so no seam lets a test stamp between the
 * two. Here the ledger is opened at 1, another connection stamps it 2 and
 * adds a row that would not decode, and the read's snapshot goes through
 * `ledgerTaken`, the function status turns a ledger read into its finding
 * with. A read that decided on the open's version would read the bad row.
 */
const stampedBetweenOpenAndRead = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const path = ledgerPath(layout)
      const taken = yield* Effect.scoped(
        Effect.gen(function* () {
          const reader = yield* Effect.flatMap(
            openLedgerReader(path, readerBusyMillis),
            Effect.fromOption,
          )
          yield* rawExec(
            path,
            "INSERT INTO readings (seq, body, grantId) VALUES (99, 'not " +
              "a row', NULL)",
          )
          yield* setVersion(path, 2)
          return ledgerTaken(path)(yield* reader.snapshot)
        }),
      )
      expect(taken.finding).toEqual(
        Option.some(new StoreVersionNewer({ path, found: 2, known: 1 })),
      )
      expect(taken.version).toEqual(Option.some(2))
      expect(taken.rows).toEqual(Option.none())
    }),
  )

describe(
  "status in production: a ledger stamped " +
    "between its open and its read " +
    "(review finding F6)",
  () => {
    it.effect(
      "gives P6's finding, the version found and no rows",
      stampedBetweenOpenAndRead,
      endToEndMillis,
    )
  },
)
