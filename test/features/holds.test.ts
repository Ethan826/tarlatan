// Holds and their release rules (plan Task B6; design "Holds (S7)", claims
// C1 to C3): each hold is released only by its own event; quota holds
// block only their provider and are released by a post-hold reading that
// allows, or by a waiver; no clock or timer releases anything.
import { describe, it, expect } from "@effect/vitest"
import {
  Approved,
  Waived,
  Released,
  Reconciled,
  Adopted,
  RestoreRequested,
  RequestCompleted,
  ProtectedReleased,
} from "../../src/domain/events.ts"
import { TrancheId, WaiverId, OpId } from "../../src/domain/ids.ts"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { blocks } from "../../src/features/holds.ts"
import {
  approval,
  create,
  drift,
  failure,
  head,
  held,
  protectedHold,
  quota,
  rev,
  uncertain,
} from "./holds-fixtures.ts"

describe("holdsOf: each hold is released only by its own event", () => {
  it(
    "releases an approval hold only by an approval of the same tranche " +
      "and revision",
    () => {
      expect(
        held([
          create(approval),
          new Approved({
            tranche: TrancheId.make("t-2"),
            revision: rev,
            permits: [],
            base: Option.none(),
          }),
        ]),
      ).toEqual([approval])
      expect(
        held([
          create(approval),
          new Approved({
            tranche: TrancheId.make("t-1"),
            revision: head,
            permits: [],
            base: Option.none(),
          }),
        ]),
      ).toEqual([approval])
      expect(
        held([
          create(approval),
          new Approved({
            tranche: TrancheId.make("t-1"),
            revision: rev,
            permits: [],
            base: Option.none(),
          }),
        ]),
      ).toEqual([])
    },
  )

  it("releases a quota hold by a waiver of its provider only", () => {
    expect(
      held([
        create(quota()),
        new Waived({ provider: Clients.Codex, waiverId: WaiverId.make("w-1") }),
      ]),
    ).toEqual([quota()])
    expect(
      held([
        create(quota()),
        new Waived({
          provider: Clients.Claude,
          waiverId: WaiverId.make("w-1"),
        }),
      ]),
    ).toEqual([])
  })

  it(
    "releases uncertain by a reconciliation of its opId and failure by a " +
      "release of its opId",
    () => {
      expect(
        held([create(uncertain), new Released({ opId: OpId.make("op-1") })]),
      ).toEqual([uncertain])
      expect(
        held([
          create(uncertain),
          new Reconciled({ opId: OpId.make("op-1"), resolution: "discard" }),
        ]),
      ).toEqual([])
      expect(
        held([
          create(failure),
          new Reconciled({ opId: OpId.make("op-1"), resolution: "accept" }),
        ]),
      ).toEqual([failure])
      expect(
        held([create(failure), new Released({ opId: OpId.make("op-2") })]),
      ).toEqual([failure])
      expect(
        held([create(failure), new Released({ opId: OpId.make("op-1") })]),
      ).toEqual([])
    },
  )

  it(
    "releases supervisor drift by adoption or a completed restore, " +
      "review drift only by a completed review restore",
    () => {
      expect(
        held([create(drift("supervisor")), new Adopted({ revision: head })]),
      ).toEqual([])
      expect(
        held([create(drift("review")), new Adopted({ revision: head })]),
      ).toEqual([drift("review")])
      expect(
        held([
          create(drift("review")),
          new RestoreRequested({ worktree: "supervisor" }),
          new RequestCompleted({ position: 2 }),
        ]),
      ).toEqual([drift("review")])
      expect(
        held([
          create(drift("review")),
          new RestoreRequested({ worktree: "review" }),
          new RequestCompleted({ position: 2 }),
        ]),
      ).toEqual([])
      expect(
        held([
          create(drift("supervisor")),
          new RestoreRequested({ worktree: "supervisor" }),
        ]),
      ).toEqual([drift("supervisor")])
    },
  )

  it("releases a protected hold by release-protected", () => {
    expect(
      held([create(protectedHold), new ProtectedReleased({ accept: false })]),
    ).toEqual([])
  })

  it("does not release a hold created after its release event", () => {
    expect(
      held([new Released({ opId: OpId.make("op-1") }), create(failure)]),
    ).toEqual([failure])
  })
})

describe("blocks", () => {
  it(
    "lets a quota hold block only its provider and every other hold " +
      "block all",
    () => {
      expect([
        blocks(quota(), Clients.Claude),
        blocks(quota(), Clients.Codex),
      ]).toEqual([true, false])
      expect([
        blocks(failure, Clients.Claude),
        blocks(failure, Clients.Codex),
      ]).toEqual([true, true])
    },
  )
})
