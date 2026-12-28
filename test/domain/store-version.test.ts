// The store format version decision (dogfood-5, owner rulings P2 and
// P3; v0.2.0, dogfood-6): total over every 32-bit `user_version`, decided
// per store against its own known version (the ledger 1, the log 6 since
// dogfood-55), and no outcome lowers a version, since only a store that
// read 0 is stamped. The format each event needs is checked over every row
// of the golden encoding fixture; v0.2.x's decision (known version 2)
// refuses a log a task review raised.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Schema } from "effect"
import {
  decideStoreVersion,
  firstStoreVersion,
  invalidVersionReason,
  knownLedgerVersion,
  knownLogVersion,
  StoreCurrent,
  StoreNewer,
  StoreOlderReadable,
  StoreUnstamped,
  StoreVersionInvalid,
} from "../../src/domain/store-version.ts"
import {
  formatNeeded,
  sessionRecordFormat,
} from "../../src/domain/log-format.ts"
import { FindingOverruledElsewhere } from "../../src/domain/events.ts"
import { OpId, RulingId } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  findingsRecorded,
  taskReviewIntended,
} from "./store-version-fixtures.ts"
import { changeRecorded } from "./change-fixtures.ts"

/** An overrule elsewhere, which needs format 6 (dogfood-55 ruling 4). */
const elsewhere = new FindingOverruledElsewhere({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findingId: "F2",
  rulingId: RulingId.make("R1"),
  note: "Fixed by a logged change.",
})

/** The bounds of SQLite's signed 32-bit `user_version`. */
const int32Max = 2_147_483_647

const int32Min = -2_147_483_648

/** The known version of v0.1.1, which versioned both stores with one constant.
 * */
const v011Known = 1

/** The log's known version in v0.2.x, whose `store-version.ts` decides a log
 * with it (dogfood-17). */
const v02Known = 2

/** The log's known version in the dogfood-21 build (c2beb7d). */
const dogfood21Known = 4

describe("decideStoreVersion", () => {
  it(
    "knows ledger format version 1 and log format version 2, and stamps " + "1",
    () => {
      expect(knownLedgerVersion).toBe(1)
      expect(decideStoreVersion(2, v02Known)).toEqual(new StoreCurrent())
      expect(firstStoreVersion).toBe(1)
    },
  )

  // dogfood-55 ("Rules"): the current version became 6; it was 5 from
  // dogfood-22, the shared session record.
  it(
    "knows log format version 6 since the finding ledger's overrule " +
      "(dogfood-55)",
    () => {
      expect(knownLogVersion).toBe(6)
    },
  )

  it("decides 0 as unstamped, the one outcome a writer stamps", () => {
    expect(decideStoreVersion(0, knownLedgerVersion)).toEqual(
      new StoreUnstamped(),
    )
  })

  it(
    "decides 1 as current for the ledger and older readable for the " + "log",
    () => {
      expect(decideStoreVersion(1, knownLedgerVersion)).toEqual(
        new StoreCurrent(),
      )
      expect(decideStoreVersion(1, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 1 }),
      )
    },
  )

  it("decides 2 as newer for the ledger and current for the log", () => {
    expect(decideStoreVersion(2, knownLedgerVersion)).toEqual(
      new StoreNewer({ found: 2 }),
    )
    expect(decideStoreVersion(2, v02Known)).toEqual(new StoreCurrent())
  })

  // dogfood-55 ("Rules"): the current version became 6, so 5 is now a
  // readable older version and 6 the current one; it was "2, 3 and 4 as
  // older readable and 5 as current" since dogfood-22.
  it(
    "decides 2, 3, 4 and 5 as older readable and 6 as current for the " +
      "log since dogfood-55",
    () => {
      expect(decideStoreVersion(2, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 2 }),
      )
      expect(decideStoreVersion(3, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 3 }),
      )
      expect(decideStoreVersion(4, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 4 }),
      )
      expect(decideStoreVersion(5, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 5 }),
      )
      expect(decideStoreVersion(6, knownLogVersion)).toEqual(new StoreCurrent())
    },
  )

  it("decides 0 as unstamped and -1 as invalid for both stores", () => {
    expect(decideStoreVersion(0, knownLogVersion)).toEqual(new StoreUnstamped())
    expect(decideStoreVersion(-1, knownLedgerVersion)).toEqual(
      new StoreVersionInvalid({ found: -1 }),
    )
    expect(decideStoreVersion(-1, knownLogVersion)).toEqual(
      new StoreVersionInvalid({ found: -1 }),
    )
  })

  it("decides 3 as newer for the log", () => {
    expect(decideStoreVersion(3, v02Known)).toEqual(
      new StoreNewer({ found: 3 }),
    )
  })

  // dogfood-55 ("Rules"): the first unknown version became 7; it was 6
  // from dogfood-22.
  it("decides 7 as newer for the log since dogfood-55", () => {
    expect(decideStoreVersion(7, knownLogVersion)).toEqual(
      new StoreNewer({ found: 7 }),
    )
  })

  it(
    "refuses a log at 6 under a release that knows 5, such as " +
      "dogfood-54's, with the version found",
    () => {
      expect(decideStoreVersion(6, sessionRecordFormat)).toEqual(
        new StoreNewer({ found: 6 }),
      )
      expect(
        decideStoreVersion(formatNeeded(elsewhere), sessionRecordFormat),
      ).toEqual(new StoreNewer({ found: 6 }))
    },
  )

  it(
    "refuses a log at 5 under the dogfood-21 build's decision (known 4), " +
      "with the version found (F6)",
    () => {
      expect(decideStoreVersion(5, dogfood21Known)).toEqual(
        new StoreNewer({ found: 5 }),
      )
      expect(
        decideStoreVersion(formatNeeded(changeRecorded), dogfood21Known),
      ).toEqual(new StoreNewer({ found: 5 }))
    },
  )

  it("refuses a raised log under v0.1.1's decision", () => {
    expect(decideStoreVersion(2, v011Known)).toEqual(
      new StoreNewer({ found: 2 }),
    )
  })

  it(
    "refuses a log a task review raised under v0.2.x's decision, and reads " +
      "a log at 2 there",
    () => {
      expect(
        decideStoreVersion(formatNeeded(taskReviewIntended), v02Known),
      ).toEqual(new StoreNewer({ found: 3 }))
      expect(
        decideStoreVersion(formatNeeded(findingsRecorded), v02Known),
      ).toEqual(new StoreCurrent())
    },
  )

  it(
    "decides 2 and the 32-bit maximum as newer, with the version " + "found",
    () => {
      expect(decideStoreVersion(2, knownLedgerVersion)).toEqual(
        new StoreNewer({ found: 2 }),
      )
      expect(decideStoreVersion(int32Max, knownLedgerVersion)).toEqual(
        new StoreNewer({ found: int32Max }),
      )
    },
  )

  it(
    "decides -1 and the 32-bit minimum as invalid, not newer, with the " +
      "version found",
    () => {
      expect(decideStoreVersion(-1, knownLedgerVersion)).toEqual(
        new StoreVersionInvalid({ found: -1 }),
      )
      expect(decideStoreVersion(int32Min, knownLedgerVersion)).toEqual(
        new StoreVersionInvalid({ found: int32Min }),
      )
    },
  )

  it("stamps only a store that read 0, so no decision lowers a version", () => {
    const versions = [int32Min, -1, 0, 1, 2, int32Max]
    const stamped = Arr.filter(versions, (version) =>
      Schema.is(StoreUnstamped)(
        decideStoreVersion(version, knownLedgerVersion),
      ),
    )
    expect(stamped).toEqual([0])
    const stampedLog = Arr.filter(versions, (version) =>
      Schema.is(StoreUnstamped)(decideStoreVersion(version, knownLogVersion)),
    )
    expect(stampedLog).toEqual([0])
  })

  it("gives ruling P2's reason for a negative version", () => {
    expect(invalidVersionReason(-1)).toBe(
      "store format version -1 is not one tarlatan writes",
    )
  })
})
