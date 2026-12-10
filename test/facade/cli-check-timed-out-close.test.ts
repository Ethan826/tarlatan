// `session close --finished` and `next` after a check whose command timed
// out, through the CLI's `main` over the production composition with the
// real holder (dogfood-35, task review F5 and F6). The close is otherwise
// eligible: the session was checked and reviewed by its gate client, then
// the owner's edit was logged with `tl change`, and only then did the check
// of the new tree time out. `next --json` then refuses the close line with
// exactly `CheckRequired` and allows `check`; the close exits 1 with stdout
// empty, `CheckRequired` naming the logged tree and no state refusal. On
// one path a later `tl check` that passes, on another `tl check waive`,
// lets `next` allow the close and the close exit 0, its `check` naming the
// standing check's or the waiver's op id on that tree. New behavior,
// failing on the base, where the timed-out check satisfies the gate and
// close prints it as `check`. Counterexamples: the timed-out check standing
// at close or in `next`; a later check or waiver not standing; `next` and
// the close disagreeing.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { CheckWaived } from "../../src/domain/check-events.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { lines } from "../program/check-gate-next-parity.ts"
import { changeRun, loggedOf } from "./change-facade-fixtures.ts"
import {
  checkPassing,
  checkTimingOut,
  closeWords,
  nextVerdict,
  requiredBy,
  withNode,
} from "./cli-check-timed-out-fixtures.ts"

/** Allowed, as compared. */
const allowed = { allowed: true }

/** Refused for exactly `names`, as compared. */
const refused = (...names: ReadonlyArray<string>) => ({ refused: names })

/**
 * Opens a session, implements, checks with the passing command and passes
 * Codex's whole review, then logs the owner's edit and runs `tl check` on
 * the new tree, which times out. Asserts `next` and the close's refusal
 * and gives the logged tree.
 */
const timedOutAtClose = (layout: Layout) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    yield* checkPassing(layout)
    yield* succeeded(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout),
    )
    writeFileSync(`${layout.supervisor}/note.txt`, "By hand.\n")
    const change = yield* changeRun(layout, "By hand.")
    expect([change.status, change.err]).toEqual([0, []])
    const tree: string = (yield* loggedOf(change.out)).to
    const timed = yield* checkTimingOut(layout)
    expect(timed.tree).toBe(tree)
    expect(yield* nextVerdict(layout, lines.close)).toEqual(
      refused("CheckRequired"),
    )
    expect(yield* nextVerdict(layout, lines.check)).toEqual(allowed)
    const text = yield* requiredBy(layout, closeWords, tree)
    expect(text).not.toContain("WrongState")
    expect(text).not.toContain("GateReviewOwed")
    return tree
  })

/** The close, which must exit 0: its one document, parsed. */
const closedDocument = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* cli(layout, closeWords)
    expect([run.status, run.err]).toEqual([0, []])
    expect(run.out).toHaveLength(1)
    const document: unknown = JSON.parse(run.out.join("\n"))
    return document
  })

const closesAfterLaterCheck = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const tree = yield* timedOutAtClose(layout)
      const later = yield* checkPassing(layout)
      expect(later.tree).toBe(tree)
      expect(yield* nextVerdict(layout, lines.close)).toEqual(allowed)
      expect(yield* nextVerdict(layout, lines.check)).toEqual(
        refused("AlreadyChecked"),
      )
      expect(yield* closedDocument(layout)).toMatchObject({
        _tag: "SessionClosed",
        check: { opId: later.opId, tree, outcome: { _tag: "Passed" } },
      })
    }),
  )

const closesAfterWaiver = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const tree = yield* timedOutAtClose(layout)
      const note = "the verify run is too slow"
      yield* succeeded(
        layout,
        ["check", "waive", "--note", note],
        withNode(layout),
      )
      const waivers = Arr.filter(
        yield* loggedEvents(layout),
        Schema.is(CheckWaived),
      )
      const waiver = yield* Effect.fromOption(Arr.last(waivers))
      expect(waiver.tree).toBe(tree)
      expect(yield* nextVerdict(layout, lines.close)).toEqual(allowed)
      expect(yield* closedDocument(layout)).toMatchObject({
        _tag: "SessionClosed",
        check: { opId: waiver.opId, tree, note },
      })
    }),
  )

// The check's holder runs on the real clock, so these are live.
describe("close --finished after a timed-out check, through the CLI", () => {
  it.live(
    "refuses an eligible close until a later check, which close names",
    closesAfterLaterCheck,
    endToEndMillis,
  )
  it.live(
    "refuses an eligible close until a waiver, which close names",
    closesAfterWaiver,
    endToEndMillis,
  )
})
