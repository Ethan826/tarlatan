// The session line across a back-up and a retry: corrections refunded and
// rejections cleared, a 2,000-attempt chain reported on the current line, and
// a retried correction counted once, with no waiver re-armed, and its session
// returned to the state before its launch.
import { describe, it, expect } from "@effect/vitest"
import { backUp, toAttempt, toOpen, retried } from "./line-requests.ts"
import { batchI, keptAtEnd } from "./line-kept-trees.ts"
import { endedByTheOwner, attempt } from "./line-batches.ts"
import {
  rejected,
  opId,
  opened,
  intended,
  finished,
  treeA,
} from "./session-fixtures.ts"
import { Option, Array as Arr, Schema } from "effect"
import { OpenNoAttempt } from "../../src/domain/session-state.ts"
import { OnCurrentLine } from "../../src/domain/session-line.ts"
import { Intended, Waived } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { lineReport } from "../../src/features/session-line-report.ts"
import { maxCorrections } from "../../src/features/correction-limit.ts"
import { Roles } from "../../src/domain/roles.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { Clients } from "../../src/domain/clients.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  awaitedIn,
  comparable,
  lineIn,
  rejectedIn,
  sessionIn,
  stateIn,
} from "./session-line-steps.ts"
import {
  firstCorrection,
  firstReview,
  longChain,
  secondReview,
} from "./session-line-property-run.ts"

describe("back-up's count, rejections and round numbers", () => {
  it(
    "refunds the corrections a back-up supersedes, and keeps them with " +
      "keep-count",
    () => {
      expect(sessionIn(secondReview).corrections).toBe(1)
      expect(
        sessionIn([...secondReview, ...backUp(toAttempt(2))]).corrections,
      ).toBe(0)
      expect(
        sessionIn([...secondReview, ...backUp(toAttempt(2), true)]).corrections,
      ).toBe(1)
      expect(sessionIn([...secondReview, ...backUp(toOpen)]).corrections).toBe(
        0,
      )
    },
  )

  it("clears a rejection of the target and of a later attempt", () => {
    const targetRejected = [...firstReview, rejected(2)]
    expect(rejectedIn(stateIn(targetRejected))).toEqual(Option.some(opId(2)))
    expect(
      awaitedIn(stateIn([...targetRejected, ...backUp(toAttempt(2))])),
    ).toEqual(Option.some(opId(2)))
    const laterRejected = [...firstCorrection, rejected(3)]
    expect(rejectedIn(stateIn(laterRejected))).toEqual(Option.some(opId(3)))
    expect(
      awaitedIn(stateIn([...laterRejected, ...backUp(toAttempt(2))])),
    ).toEqual(Option.some(opId(2)))
    expect(stateIn([...laterRejected, ...backUp(toOpen)])).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

  it(
    "repeats a round number after a refund: the next correction's round " +
      "is the corrections counted plus one",
    () => {
      const roundOf = (log: ReadonlyArray<ProjectEvent>) =>
        sessionIn(log).corrections + 1
      expect(roundOf(firstReview)).toBe(1)
      expect(roundOf(secondReview)).toBe(2)
      expect(roundOf([...secondReview, ...backUp(toAttempt(2))])).toBe(1)
    },
  )
})

describe("the line over a long chain (task review finding F5)", () => {
  // Under the old report, which walked the line again for every attempt
  // and copied it at every parent, 600 attempts took about 3 seconds and
  // this chain would take minutes, past the test's timeout.
  it(
    "reports every attempt of a 2,000-attempt chain on the current line, " +
      "walking the line once",
    () => {
      const log = [
        opened(),
        ...Arr.flatMap(Arr.range(1, longChain), (n) => [
          intended(n),
          finished(n, new Success()),
        ]),
      ]
      const report = lineReport(lineIn(log), maxCorrections)
      expect(Arr.length(report.attempts)).toBe(longChain)
      expect(
        Arr.every(report.attempts, (shown) =>
          Schema.is(OnCurrentLine)(shown.standing),
        ),
      ).toBe(true)
      expect(report.position).toEqual(Option.some(opId(longChain)))
    },
  )
})

describe("retry's effect on the fold", () => {
  /** A correction, attempt 3, launched with waiver w-1, ended by the owner. */
  const waivedCorrection = (() => {
    const plain = intended(3, Roles.Corrector)
    const withWaiver = new Intended({
      opId: plain.opId,
      tranche: plain.tranche,
      step: plain.step,
      baseRevision: plain.baseRevision,
      grantId: plain.grantId,
      client: plain.client,
      waiverId: Option.some(WaiverId.make("w-1")),
    })
    return [
      ...firstReview,
      new Waived({ provider: Clients.Claude, waiverId: WaiverId.make("w-1") }),
      ...Arr.map(batchI(3, Roles.Corrector, Option.some(2)), (event) =>
        Schema.is(Intended)(event) ? withWaiver : event,
      ),
      ...endedByTheOwner(3),
    ]
  })()

  it("counts a retried correction once and does not re-arm its waiver", () => {
    expect(sessionIn(waivedCorrection).corrections).toBe(1)
    const afterRetry = [...waivedCorrection, ...retried(3)]
    expect(sessionIn(afterRetry).corrections).toBe(0)
    expect(foldSession(afterRetry).armedWaivers[Clients.Claude]).toEqual(
      Option.none(),
    )
    const relaunched = [
      ...afterRetry,
      ...attempt(4, Roles.Corrector, Option.some(2), new Success()),
    ]
    expect(sessionIn(relaunched).corrections).toBe(1)
  })

  it(
    "C5: returns a retried correction's session to the state before its " +
      "batch I, apart from the reviewed tree and waivers",
    () => {
      // The implementation's end kept on the tree the retry's request
      // restores, so the current tree before batch I and after the retry
      // is the same, as in a log tarlatan writes (dogfood-22).
      const reviewed = [...firstReview, keptAtEnd(1, treeA)]
      const before = stateIn(reviewed)
      const ended = [
        ...reviewed,
        ...batchI(3, Roles.Corrector, Option.some(2)),
        ...endedByTheOwner(3),
      ]
      expect(sessionIn(ended).corrections).toBe(1)
      const after = stateIn([...ended, ...retried(3)])
      expect(comparable(after, [opId(3)], false)).toEqual(
        comparable(before, [opId(3)], false),
      )
      expect(awaitedIn(after)).toEqual(Option.some(opId(2)))
    },
  )
})
