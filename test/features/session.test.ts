// The assisted session fold (plan "Commands and their prerequisites",
// "Outcomes and usable attempts"): every state the log can leave a
// session in, the correction count, the reviewed tree and the armed
// waivers.
import { describe, it, expect } from "@effect/vitest"
import {
  NoSession,
  SessionEnded,
  OpenNoAttempt,
  AttemptIncomplete,
  Interrupted,
  AwaitingHandoff,
  Rejected,
} from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { Option, Schema } from "effect"
import {
  sessionId,
  opened,
  intended,
  launched,
  opId,
  endedByOwner,
  grantId,
  finished,
  rejected,
  closed,
} from "./session-fixtures.ts"
import { CloseKinds, SessionId } from "../../src/domain/session.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  Success,
  Crashed,
  ChangesRequested,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import {
  implemented,
  reviewed,
  sessionOf,
  stateOf,
} from "./session-fold-fixtures.ts"

describe("foldSession states", () => {
  it("is NoSession for an empty log", () => {
    expect(stateOf([])).toEqual(new NoSession())
  })

  it("has no open session facts when none is open", () => {
    expect(openSessionOf(new NoSession())).toEqual(Option.none())
    expect(
      openSessionOf(new SessionEnded({ sessionId, how: CloseKinds.Finished })),
    ).toEqual(Option.none())
  })

  it("is OpenNoAttempt right after SessionOpened", () => {
    const state = stateOf([opened()])
    expect(state).toBeInstanceOf(OpenNoAttempt)
    expect(sessionOf([opened()]).opened).toEqual(opened())
  })

  it("is AttemptIncomplete after Intended, before and after Launched", () => {
    const before = stateOf([opened(), intended(1)])
    const after = stateOf([opened(), intended(1), launched(1)])
    expect(before).toBeInstanceOf(AttemptIncomplete)
    expect(after).toBeInstanceOf(AttemptIncomplete)
    if (!Schema.is(AttemptIncomplete)(after)) return
    expect(after.incomplete.map((attempt) => attempt.intent.opId)).toEqual([
      opId(1),
    ])
    expect(after.incomplete[0]?.launched).toEqual(Option.some(launched(1)))
  })

  it("is Interrupted once the owner attested every incomplete attempt", () => {
    const state = stateOf([opened(), intended(1), launched(1), endedByOwner(1)])
    expect(state).toBeInstanceOf(Interrupted)
    if (!Schema.is(Interrupted)(state)) return
    expect(state.incomplete[0]?.endedByOwner).toEqual(
      Option.some(endedByOwner(1)),
    )
  })

  it("ignores an attestation naming another grant", () => {
    const state = stateOf([opened(), intended(1), endedByOwner(1, grantId(9))])
    expect(state).toBeInstanceOf(AttemptIncomplete)
  })

  it("ignores an attestation of an unknown attempt", () => {
    expect(stateOf([opened(), intended(1), endedByOwner(2)])).toBeInstanceOf(
      AttemptIncomplete,
    )
  })

  it("awaits a handoff after a usable implement", () => {
    const state = stateOf(implemented)
    expect(state).toEqual(
      new AwaitingHandoff({
        session: sessionOf(implemented),
        opId: opId(1),
        role: Roles.Implementer,
        outcome: new Success(),
        usable: true,
      }),
    )
  })

  it("marks an implement that crashed as unusable", () => {
    const state = stateOf([
      opened(),
      intended(1),
      finished(1, new Crashed({ signal: "SIGKILL" })),
    ])
    expect(state).toMatchObject({ _tag: "AwaitingHandoff", usable: false })
  })

  it("marks a review asking for changes as usable, in role reviewer", () => {
    const state = stateOf([...reviewed, finished(2, new ChangesRequested())])
    expect(state).toMatchObject({
      _tag: "AwaitingHandoff",
      role: Roles.Reviewer,
      usable: true,
      opId: opId(2),
    })
  })

  it("marks an unclassified review as unusable", () => {
    const state = stateOf([...reviewed, finished(2, new Unclassified())])
    expect(state).toMatchObject({ _tag: "AwaitingHandoff", usable: false })
  })

  it("is Rejected after HandoffRejected", () => {
    expect(stateOf([...implemented, rejected(1)])).toEqual(
      new Rejected({ session: sessionOf(implemented), fromOpId: opId(1) }),
    )
  })

  it("is SessionEnded after SessionClosed", () => {
    expect(stateOf([...implemented, closed(CloseKinds.Abandoned)])).toEqual(
      new SessionEnded({ sessionId, how: CloseKinds.Abandoned }),
    )
  })

  it("keeps an incomplete attempt in charge over an earlier rejection", () => {
    const state = stateOf([
      ...implemented,
      rejected(1),
      intended(2, Roles.Reviewer),
    ])
    expect(state).toBeInstanceOf(AttemptIncomplete)
  })
})

describe("foldSession scope", () => {
  it("ignores attempts written while no session is open", () => {
    expect(stateOf([intended(1)])).toEqual(new NoSession())
    const afterClose = [opened(), closed(CloseKinds.Abandoned), intended(2)]
    expect(stateOf(afterClose)).toBeInstanceOf(SessionEnded)
  })

  it("starts a new session with no attempts, reports or corrections", () => {
    const second = SessionId.make("s-2")
    const log = [
      ...implemented,
      intended(2, Roles.Corrector),
      closed(CloseKinds.Abandoned),
      opened(second),
    ]
    expect(stateOf(log)).toBeInstanceOf(OpenNoAttempt)
    expect(sessionOf(log)).toMatchObject({
      attempts: [],
      reports: [],
      corrections: 0,
    })
    expect(sessionOf(log).opened.sessionId).toBe(second)
  })

  it("does not complete an attempt with another attempt's Finished", () => {
    const state = stateOf([opened(), intended(1), finished(2, new Success())])
    expect(state).toBeInstanceOf(AttemptIncomplete)
  })
})
