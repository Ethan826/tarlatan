// Fixtures of the dogfood-37 Format tests: two earlier changes, one with a
// note and a path that need the existing quoting, their expected entries
// and introductions, a window change with a one-line UTF-8 patch, and the
// review and correction briefs built with or without each.
import { Option } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  type PathChange,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import type { EarlierChange } from "../../src/domain/earlier-changes.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Exited } from "../../src/domain/check-endings.ts"
import { correctBrief, reviewBrief } from "../../src/format/brief.ts"
import type { ChecksOnTree } from "../../src/format/brief-checks.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { entryOf, standing, withOutput } from "./brief-checks-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

const agents: PathChange = {
  path: "AGENTS.md",
  status: PathChangeStatuses.Modified,
}

/** A path that needs the existing quoting. */
const quotedPath: PathChange = {
  path: 'docs/a "b".md',
  status: PathChangeStatuses.Added,
}

const oldNotes: PathChange = {
  path: "old.md",
  status: PathChangeStatuses.Deleted,
}

/** A change logged before the window, writing two paths. */
const quotedChange = new ChangeRecorded({
  sessionId,
  opId: OpId.make("op-e1"),
  by: ChangeAuthors.Coordinator,
  note: 'Added the "rules" paragraph \\ by hand.',
  from: reviewed,
  to: tree,
  paths: [agents, quotedPath],
  patchFile: "/state/s-1.op-e1.change.patch",
  patchDigest: hash,
})

/** A second earlier change, which deleted one path. */
const deletingChange = new ChangeRecorded({
  sessionId,
  opId: OpId.make("op-e2"),
  by: ChangeAuthors.Owner,
  note: "Removed the old notes.",
  from: tree,
  to: reviewed,
  paths: [oldNotes],
  patchFile: "/state/s-1.op-e2.change.patch",
  patchDigest: hash,
})

/** The two changes compared: the first differs at its second path. */
export const earlier: ReadonlyArray<EarlierChange> = [
  {
    change: quotedChange,
    paths: [
      { changed: agents, treeHasIt: true },
      { changed: quotedPath, treeHasIt: false },
    ],
  },
  {
    change: deletingChange,
    paths: [{ changed: oldNotes, treeHasIt: true }],
  },
]

/** The two entries, as the section shows them. */
const entries =
  "Change op-e1, logged by coordinator: " +
  '"Added the \\"rules\\" paragraph \\\\ by hand."\n\n' +
  "Paths:\n" +
  '- Modified "AGENTS.md": this tree has what the change wrote\n' +
  '- Added "docs/a \\"b\\".md": this tree differs from what the change' +
  " wrote\n\n" +
  "Patch in the session record: `/state/s-1.op-e1.change.patch`\n\n" +
  'Change op-e2, logged by owner: "Removed the old notes."\n\n' +
  "Paths:\n" +
  '- Deleted "old.md": this tree has what the change wrote\n\n' +
  "Patch in the session record: `/state/s-1.op-e2.change.patch`"

/** The section's heading and introduction after the words saying when. */
const introduction = (when: string) =>
  "## Changes logged earlier in this session\n\n" +
  `The owner or the coordinator made these edits ${when}\n` +
  "and logged them with `tl change`, in this order. They are not the\n" +
  "agent's work. For each path a change wrote, the line says whether this\n" +
  "tree has at that path what the change wrote there; nothing else is\n" +
  "compared."

/** The review brief's section, exactly. */
export const reviewSection =
  introduction("before the last review") + "\n\n" + entries

/** The correction brief's section, exactly. */
export const correctionSection =
  introduction("before the review") + "\n\n" + entries

/** A window change with a one-line UTF-8 patch, shown inline. */
export const windowChange = new ChangeRecorded({
  sessionId,
  opId: OpId.make("op-w1"),
  by: ChangeAuthors.Owner,
  note: "Window edit.",
  from: reviewed,
  to: tree,
  paths: [{ path: "w.txt", status: PathChangeStatuses.Added }],
  patchFile: "/state/s-1.op-w1.change.patch",
  patchDigest: hash,
})

/** A one-line UTF-8 patch. */
const oneLinePatch = new TextEncoder().encode("+ naïve\n")

/** No `earlierChanges` field at all, as every caller before dogfood-37. */
export const absent = Option.none<ReadonlyArray<EarlierChange>>()

/** The `earlierChanges` field when `given` holds one, else none. */
const earlierField = (given: Option.Option<ReadonlyArray<EarlierChange>>) =>
  Option.match(given, {
    onNone: () => ({}),
    onSome: (earlierChanges) => ({ earlierChanges }),
  })

/** The window's changes: the window change, or none. */
const windowOf = (withWindow: boolean) =>
  withWindow ? [{ change: windowChange, patch: oneLinePatch }] : []

/** A check standing on the tree: one passing command with its output. */
export const standingCheck: Option.Option<ChecksOnTree> = standing([
  withOutput(
    entryOf(0, "docs", ["bun", "run", "docs"], new Exited({ code: 0 })),
    "built\n",
  ),
])

/**
 * The review brief, with the window change when `withWindow` and the
 * `checks` standing on its tree (none by default).
 */
export const reviewWith = (
  withWindow: boolean,
  given: Option.Option<ReadonlyArray<EarlierChange>> = Option.some(earlier),
  checks: Option.Option<ChecksOnTree> = Option.none(),
) =>
  reviewBrief({
    ...reviewInput,
    checks,
    loggedChanges: {
      changes: windowOf(withWindow),
      utf8: strictUtf8,
      inTree: [windowChange.opId],
      inStart: [],
    },
    ...earlierField(given),
  })

/** The correction brief, with the window change when `withWindow`. */
export const correctionWith = (
  withWindow: boolean,
  given: Option.Option<ReadonlyArray<EarlierChange>> = Option.some(earlier),
) =>
  correctBrief({
    task: "Add a greeting.\n",
    rulings: [],
    findingsFile: "Wrong name.\n",
    priorHandoff: "Done.\n",
    tree,
    reviewedTree: reviewed,
    checkCommands: [],
    loggedChanges: {
      changes: windowOf(withWindow),
      utf8: strictUtf8,
      inTree: [windowChange.opId],
    },
    ...earlierField(given),
  })
