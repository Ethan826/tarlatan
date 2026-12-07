// The briefs' changes and the trees that hold them (finding F3 of review
// mxdipt2p-ex8mkr; findings F1 and F2 of review mxdjoba3-z7tiuj; dogfood-25
// owner rulings 5 and 7). Every change logged is listed as history, each
// saying what is known of it: whether the corrected tree holds it, or for a
// review, whether the reviewed tree or the start of the agent's last step
// holds it. Of a change neither holds a brief says only that it is on no
// chain of logged changes to that tree, never that something undid it.
// The corrector is told to keep the changes its tree holds. After a
// back-up to the review the corrected tree holds none: the opening is
// today's, and no change is said to be held or to be kept.
import { describe, expect, it } from "@effect/vitest"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { correctBrief, reviewBrief } from "../../src/format/brief.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

/** Change `k`, which added `added.txt`, logged by the owner. */
const change = (k: number) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-c${String(k)}`),
    by: ChangeAuthors.Owner,
    note: `Hand edit ${String(k)}.`,
    from: reviewed,
    to: tree,
    paths: [{ path: "added.txt", status: PathChangeStatuses.Added }],
    patchFile: `/state/s-1.op-c${String(k)}.change.patch`,
    patchDigest: hash,
  })

/** Changes 1 and 2, with empty patches. */
const twoChanges = [
  { change: change(1), patch: new Uint8Array() },
  { change: change(2), patch: new Uint8Array() },
]

/** The correction brief for snapshot `at`, given `inTree`. */
const briefAt = (at: Revision, inTree: ReadonlyArray<OpId>) =>
  correctBrief({
    task: "Add a greeting.\n",
    rulings: [],
    findingsFile: "Wrong name.\n",
    priorHandoff: "Done.\n",
    tree: at,
    reviewedTree: reviewed,
    checkCommands: [],
    loggedChanges: { changes: twoChanges, utf8: strictUtf8, inTree },
  })

/** The section's introduction for snapshot `at`. */
const introduction = (at: Revision) =>
  "## Changes logged since the review\n\n" +
  "The owner or the coordinator made these edits after the review and\n" +
  "logged them with `tl change`, in this order. Each says whether tree\n" +
  `${at} holds it: whether it is the tree the change produced, or a chain\n` +
  "of logged changes from the reviewed tree through the change reaches\n" +
  "it. Keep the changes it holds: do not undo them."

/** Change `k`'s entry, with what the brief says of it. */
const entry = (k: number, remark: string) =>
  `Change op-c${String(k)}, logged by owner: "Hand edit ${String(k)}."\n\n` +
  `${remark}\n\n` +
  'Paths:\n- Added "added.txt"'

const held = "This tree holds this change. Keep it."

const notHeld =
  "This change is on no chain of logged changes from the reviewed tree\n" +
  "to this tree."

/** Words a brief must not use of a change that is not held (F2). */
const undoneWords = ["undid", "bring it back", "bring them back"]

describe("the correction brief's changes and the tree (F3, F2)", () => {
  it("after a back-up to the review: history, none kept", () => {
    const brief = briefAt(reviewed, [])
    expect(brief).toContain(
      `You correct tree ${reviewed}. The working directory holds that tree,` +
        " and\nthe owner's findings below were made against it.\n\n",
    )
    expect(brief).toContain(
      `${introduction(reviewed)}\n\n` +
        `${entry(1, notHeld)}\n\n${entry(2, notHeld)}\n\n` +
        "## Handoff from the previous step",
    )
    expect(brief).not.toContain(held)
    expect(brief).not.toContain("also holds")
    for (const word of undoneWords) expect(brief).not.toContain(word)
  })

  it("holding every change: today's opening, each kept", () => {
    const brief = briefAt(tree, [OpId.make("op-c1"), OpId.make("op-c2")])
    expect(brief).toContain(
      `${reviewed}; tree ${tree} also holds the changes logged since the\n` +
        'review, listed below under "Changes logged since the review".',
    )
    expect(brief).toContain(
      `${introduction(tree)}\n\n${entry(1, held)}\n\n${entry(2, held)}\n\n`,
    )
    expect(brief).not.toContain(notHeld)
  })

  it("holding some, as a revert back to the reviewed tree: names those", () => {
    const brief = briefAt(reviewed, [OpId.make("op-c2")])
    expect(brief).toContain(
      `You correct tree ${reviewed}. The working directory holds that` +
        " tree.\nThe owner's findings below were made against the reviewed" +
        ` tree\n${reviewed}; tree ${reviewed} also holds the changes marked` +
        ' as held under\n"Changes logged since the review" below.\n\n',
    )
    expect(brief).toContain(
      `${introduction(reviewed)}\n\n` +
        `${entry(1, notHeld)}\n\n${entry(2, held)}\n\n`,
    )
    for (const word of [...undoneWords, "not the others"])
      expect(brief).not.toContain(word)
  })
})

/** The review brief's section introduction. */
const reviewIntroduction =
  "## Logged changes since the last review\n\n" +
  "The owner or the coordinator made these edits between steps and logged\n" +
  "them with `tl change`, in this order. They are not the agent's work.\n" +
  "Each says which tree holds it: this tree, or the tree the agent's last\n" +
  "step started from. A tree holds a change when it is the tree the change\n" +
  "produced, or a chain of logged changes through the change reaches it."

const reviewHeld = "This tree holds this change."

const startHeld =
  "The tree the agent's last step started from holds this change; this\n" +
  "tree is on no chain of logged changes through it."

const reviewNotHeld =
  "This change is on no chain of logged changes to this tree or to the\n" +
  "tree the agent's last step started from."

/** The review brief with changes 1 to 3 and what holds each. */
const reviewWith = (
  inTree: ReadonlyArray<OpId>,
  inStart: ReadonlyArray<OpId>,
) =>
  reviewBrief({
    ...reviewInput,
    loggedChanges: {
      changes: [...twoChanges, { change: change(3), patch: new Uint8Array() }],
      utf8: strictUtf8,
      inTree,
      inStart,
    },
  })

describe("the review brief's changes and the trees (F1)", () => {
  it("says of each change which tree holds it, or neither", () => {
    const brief = reviewWith([OpId.make("op-c1")], [OpId.make("op-c2")])
    expect(brief).toContain(
      `${reviewIntroduction}\n\n${entry(1, reviewHeld)}\n\n` +
        `${entry(2, startHeld)}\n\n${entry(3, reviewNotHeld)}\n\n` +
        "## Handoff from the previous step",
    )
    expect(brief).not.toContain("the rest of the diff")
    for (const word of undoneWords) expect(brief).not.toContain(word)
  })

  it("after a back-up to the review claims no change is in the tree", () => {
    const brief = reviewWith([], [])
    expect(brief).toContain(
      `${entry(1, reviewNotHeld)}\n\n${entry(2, reviewNotHeld)}\n\n` +
        entry(3, reviewNotHeld),
    )
    expect(brief).not.toContain(reviewHeld)
    expect(brief).not.toContain(startHeld)
  })
})
