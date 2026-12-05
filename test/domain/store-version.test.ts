// The store format version decision (dogfood-5, owner rulings P2 and
// P3; v0.2.0, dogfood-6): total over every 32-bit `user_version`, decided
// per store against its own known version (the ledger 1, the log 4 since
// dogfood-20), and no outcome lowers a version, since only a store that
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
import { formatNeeded } from "../../src/domain/log-format.ts"
import {
  findingsRecorded,
  taskReviewIntended,
} from "./store-version-fixtures.ts"

/** The bounds of SQLite's signed 32-bit `user_version`. */
const int32Max = 2_147_483_647

const int32Min = -2_147_483_648

/** The known version of v0.1.1, which versioned both stores with one constant.
 * */
const v011Known = 1

/** The log's known version in v0.2.x, whose `store-version.ts` decides a log
 * with it (dogfood-17). */
const v02Known = 2

describe("decideStoreVersion", () => {
  it(
    "knows ledger format version 1 and log format version 2, and stamps " + "1",
    () => {
      expect(knownLedgerVersion).toBe(1)
      expect(decideStoreVersion(2, v02Known)).toEqual(new StoreCurrent())
      expect(firstStoreVersion).toBe(1)
    },
  )

  it(
    "knows log format version 4 since the first step cost " + "(dogfood-20)",
    () => {
      expect(knownLogVersion).toBe(4)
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

  it(
    "decides 2 and 3 as older readable and 4 as current for the log since " +
      "dogfood-20",
    () => {
      expect(decideStoreVersion(2, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 2 }),
      )
      expect(decideStoreVersion(3, knownLogVersion)).toEqual(
        new StoreOlderReadable({ found: 3 }),
      )
      expect(decideStoreVersion(4, knownLogVersion)).toEqual(new StoreCurrent())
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

  it("decides 5 as newer for the log since dogfood-20", () => {
    expect(decideStoreVersion(5, knownLogVersion)).toEqual(
      new StoreNewer({ found: 5 }),
    )
  })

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
