// The facts `foldSession` reads from a log: corrections counted per corrector,
// the reviewed tree from the latest handoff, each attempt's report, attempts
// in log order, and the armed waiver of each provider.
import { describe, it, expect } from "@effect/vitest"
import {
  finished,
  approved,
  intended,
  treeB,
  treeA,
  reported,
  waived,
  opened,
} from "./session-fixtures.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Option } from "effect"
import { Intended } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { foldSession } from "../../src/features/session.ts"
import { Clients } from "../../src/domain/clients.ts"
import { implemented, reviewed, sessionOf } from "./session-fold-fixtures.ts"

describe("foldSession facts", () => {
  it("counts each corrector Intended as one correction", () => {
    const corrected = [
      ...reviewed,
      finished(2, new ChangesRequested()),
      approved(2, Roles.Corrector),
      intended(3, Roles.Corrector),
      finished(3, new Success()),
      approved(3, Roles.Reviewer, treeB),
      intended(4, Roles.Reviewer),
      finished(4, new ChangesRequested()),
      approved(4, Roles.Corrector, treeB),
      intended(5, Roles.Corrector),
    ]
    expect(sessionOf(corrected).corrections).toBe(2)
    expect(sessionOf(reviewed).corrections).toBe(0)
  })

  it("takes the reviewed tree from the latest handoff to a reviewer", () => {
    expect(sessionOf(implemented).reviewedTree).toEqual(Option.none())
    expect(sessionOf(reviewed).reviewedTree).toEqual(Option.some(treeA))
    const again = [
      ...reviewed,
      finished(2, new ChangesRequested()),
      approved(2, Roles.Corrector, treeA),
    ]
    const second = [
      ...again,
      intended(3, Roles.Corrector),
      finished(3, new Success()),
      approved(3, Roles.Reviewer, treeB),
      intended(4, Roles.Reviewer),
    ]
    expect(sessionOf(again).reviewedTree).toEqual(Option.some(treeA))
    expect(sessionOf(second).reviewedTree).toEqual(Option.some(treeB))
  })

  it("keeps each attempt's recorded report", () => {
    expect(sessionOf([...implemented, reported(1)]).reports).toEqual([
      reported(1),
    ])
  })

  it("lists attempts in log order", () => {
    expect(
      sessionOf(reviewed).attempts.map((attempt) => attempt.intent),
    ).toEqual([intended(1), intended(2, Roles.Reviewer)])
  })

  it("reports the armed waiver of each provider", () => {
    const plain = intended(1)
    const used = new Intended({
      opId: plain.opId,
      tranche: plain.tranche,
      step: plain.step,
      baseRevision: plain.baseRevision,
      grantId: plain.grantId,
      client: plain.client,
      waiverId: Option.some(WaiverId.make("w-1")),
    })
    expect(foldSession([waived(Clients.Codex)]).armedWaivers).toEqual({
      [Clients.Claude]: Option.none(),
      [Clients.Codex]: Option.some(WaiverId.make("w-1")),
    })
    expect(
      foldSession([opened(), waived(Clients.Claude), used]).armedWaivers[
        Clients.Claude
      ],
    ).toEqual(Option.none())
  })
})
