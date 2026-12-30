// What `tl change --settles` refuses (dogfood-56 rulings 3 and 7, facts 3
// and 4). Step 2, from the ledger: an overrule elsewhere's refusals, then
// a finding that names no file, then an id the ledger lists twice, each
// finding in the order given, one refusal, the first of the first finding
// refused. Step 4, from the change: no changed path is or lies under the
// path the finding names, then the change's `to` is the tree the raising
// review was handed, skipped when the log does not have that tree. A path
// matches as itself, with its line number removed by the ledger, or under
// a directory; a deletion and a change of mode count; `src/a.ts` does not
// match `src/a.tsx`. Counterexamples: two checks in the wrong order; a
// match by plain prefix; the other finding recorded alone.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import { HandoffApproved } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  LedgerFinding,
  LedgerOpen,
  LedgerOverruled,
  LedgerUnreadable,
} from "../../src/domain/account-ledger.ts"
import {
  type PathChange,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { OpId, RulingId } from "../../src/domain/ids.ts"
import { namedPath } from "../../src/features/account-finding-shown.ts"
import { spansOf } from "../../src/features/account-session.ts"
import {
  ChangeMissesFinding,
  ChangeRestoresRaised,
  FindingListedTwice,
  FindingNamesNoFile,
  FindingNotListed,
  FindingOverruledAlready,
  FindingsUnreadable,
} from "../../src/features/command-rules.ts"
import {
  settleChangeRefusals,
  type SettleLedger,
  settleLedgerRefusals,
} from "../../src/features/settle-change.ts"
import { logOf } from "./account-fixtures.ts"
import { implemented, reviewOn, trees } from "./settlement-cases.ts"

const review = OpId.make("op-2")

/** Finding `id` of review op-2 on `file`, open unless `overruled`. */
const listed = (id: string, file?: string, overruled = false) =>
  new LedgerFinding({
    qualifiedId: `op-2:${id}`,
    reviewOpId: review,
    findingId: id,
    severity: "major",
    path: Option.map(Option.fromUndefinedOr(file), namedPath),
    disposition: overruled
      ? new LedgerOverruled({
          overrule: { rulingId: RulingId.make("R1"), ruling: "r", note: "n" },
        })
      : new LedgerOpen(),
  })

/** A ledger of `entries`, with no summaries read. */
const ledgerOf = (...entries: SettleLedger["entries"]): SettleLedger => ({
  entries,
  findings: [],
})

/** The finding `id` of op-2, as `--settles` names it. */
const named = (id: string) => ({ reviewOpId: review, findingId: id })

/** The one session's span of `events`. */
const spanOf = (events: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(Arr.head(spansOf(logOf(events))), () =>
    expect.unreachable("the log opens a session"),
  )

/** Review 2 handed E1, as the log has it. */
const span = spanOf([...implemented, ...reviewOn(2, 1, trees.e1)])

/** Review 2 with no tree in the log: its approval left out. */
const noTreeSpan = spanOf([
  ...implemented,
  ...reviewOn(2, 1, trees.e1).filter(
    (event) => !Schema.is(HandoffApproved)(event),
  ),
])

/** A change to `to` with `paths`, each modified unless given a status. */
const changeOf = (paths: ReadonlyArray<PathChange>, to = trees.b) => ({
  paths,
  to,
})

/** A modified path. */
const modified = (path: string): PathChange => ({
  path,
  status: PathChangeStatuses.Modified,
})

describe("step 2: the findings named (fact 3)", () => {
  it("refuses each case alone, in the overrule elsewhere's order first", () => {
    const unreadable = new LedgerUnreadable({
      reviewOpId: review,
      reason: "gone",
    })
    expect(settleLedgerRefusals(ledgerOf(unreadable), [named("F1")])).toEqual([
      new FindingsUnreadable({
        reviewOpId: review,
        findingId: "F1",
        reason: "gone",
      }),
    ])
    expect(settleLedgerRefusals(ledgerOf(), [named("F1")])).toEqual([
      new FindingNotListed({ reviewOpId: review, findingId: "F1" }),
    ])
    expect(
      settleLedgerRefusals(ledgerOf(listed("F1", undefined, true)), [
        named("F1"),
      ]),
    ).toEqual([new FindingOverruledAlready({ findingId: "F1" })])
    expect(settleLedgerRefusals(ledgerOf(listed("F1")), [named("F1")])).toEqual(
      [new FindingNamesNoFile({ reviewOpId: review, findingId: "F1" })],
    )
    expect(
      settleLedgerRefusals(
        ledgerOf(listed("F1", "a.ts"), listed("F1", "b.ts")),
        [named("F1")],
      ),
    ).toEqual([new FindingListedTwice({ reviewOpId: review, findingId: "F1" })])
  })

  it("puts no file before listed twice, and the first finding first", () => {
    expect(
      settleLedgerRefusals(ledgerOf(listed("F1"), listed("F1", "b.ts")), [
        named("F1"),
      ]),
    ).toEqual([new FindingNamesNoFile({ reviewOpId: review, findingId: "F1" })])
    const twoRefused = ledgerOf(listed("F1"), listed("F2", "a.ts", true))
    expect(
      settleLedgerRefusals(twoRefused, [named("F2"), named("F1")]),
    ).toEqual([new FindingOverruledAlready({ findingId: "F2" })])
    expect(
      settleLedgerRefusals(ledgerOf(listed("F1", "a.ts"), listed("F2")), [
        named("F1"),
        named("F2"),
      ]),
    ).toEqual([new FindingNamesNoFile({ reviewOpId: review, findingId: "F2" })])
  })
})

describe("step 4: the change against each finding (facts 3 and 4)", () => {
  const judged = (file: string, change: ReturnType<typeof changeOf>) =>
    settleChangeRefusals(
      ledgerOf(listed("F1", file)),
      span,
      [named("F1")],
      change,
    )

  it("accepts the file, a line number, a directory, a deletion, a mode", () => {
    expect(judged("src/a.ts", changeOf([modified("src/a.ts")]))).toEqual([])
    expect(judged("src/a.ts:12", changeOf([modified("src/a.ts")]))).toEqual([])
    expect(judged("src", changeOf([modified("src/a.ts")]))).toEqual([])
    expect(judged("src/", changeOf([modified("src/a.ts")]))).toEqual([])
    const deleted = { path: "src/a.ts", status: PathChangeStatuses.Deleted }
    expect(judged("src/a.ts", changeOf([deleted]))).toEqual([])
    const mode = { path: "src/a.ts", status: PathChangeStatuses.ModeChanged }
    expect(judged("src/a.ts", changeOf([mode]))).toEqual([])
  })

  it("refuses a change of no path the finding names, not by prefix", () => {
    expect(judged("src/a.ts", changeOf([modified("src/a.tsx")]))).toEqual([
      new ChangeMissesFinding({
        reviewOpId: review,
        findingId: "F1",
        path: "src/a.ts",
      }),
    ])
    expect(judged("src", changeOf([modified("srcs/a.ts")]))).toEqual([
      new ChangeMissesFinding({
        reviewOpId: review,
        findingId: "F1",
        path: "src",
      }),
    ])
  })

  it("refuses a return to the raised tree after the path, if known", () => {
    const back = changeOf([modified("src/a.ts")], trees.e1)
    expect(judged("src/a.ts", back)).toEqual([
      new ChangeRestoresRaised({
        reviewOpId: review,
        findingId: "F1",
        tree: trees.e1,
      }),
    ])
    expect(judged("lib/b.ts", back)).toEqual([
      new ChangeMissesFinding({
        reviewOpId: review,
        findingId: "F1",
        path: "lib/b.ts",
      }),
    ])
    expect(
      settleChangeRefusals(
        ledgerOf(listed("F1", "src/a.ts")),
        noTreeSpan,
        [named("F1")],
        back,
      ),
    ).toEqual([])
  })
})
