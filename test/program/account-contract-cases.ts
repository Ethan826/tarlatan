// The session of account-contract-copy.test.ts (dogfood-40b2 rulings 2
// and 3): an implementer, a review with four findings (on a line of a
// file, on a directory, on no file, on a file the copy leaves out), a
// correction given a contract copy that edits one finding's `File:` line
// and drops another's, a logged change whose note names one finding and an
// id that holds another's, and an overrule; with the justification and
// the Markdown lines it must give.
import { Effect, Option } from "effect"
import {
  ContractCopy,
  CorrectionJustified,
  FileLineEdited,
  FileLineMissing,
  type ShownFinding,
} from "../../src/domain/account-justification.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  atOpen,
  attempt,
  base,
  closed,
  op,
  opened,
  treeOf,
} from "../features/account-fixtures.ts"
import {
  contractCopy,
  digestOf,
  finding,
  section,
} from "./account-copy-fixtures.ts"
import { blob, file } from "./account-fake-git.ts"
import {
  correction,
  notedChange,
  overruled,
  review,
} from "./account-justify-fixtures.ts"
import { justifiedOver, type Trees } from "./account-justify-run.ts"
import { inState } from "./account-state-files.ts"

/** The session's trees. */
const tree = {
  open: treeOf("1"),
  implemented: treeOf("7"),
  corrected: treeOf("8"),
  changed: treeOf("9"),
}

/** The corrected tree: a.txt, b.txt and dirt.txt edited, dir/x.txt added. */
const correctedFiles = {
  "a.txt": file("3"),
  "b.txt": file("c"),
  "dir/x.txt": file("e"),
  "dirt.txt": file("f"),
  "wip.txt": file("1"),
}

/** The made-up repository of the session. */
const madeUp: Trees = {
  [base]: { "a.txt": file("a") },
  [tree.open]: { "a.txt": file("a"), "wip.txt": file("1") },
  [tree.implemented]: {
    "a.txt": file("2"),
    "b.txt": file("b"),
    "dirt.txt": file("d"),
    "wip.txt": file("1"),
  },
  [tree.corrected]: correctedFiles,
  [tree.changed]: { ...correctedFiles, "b.txt": file("4") },
}

/** A finding on a line of a.txt. */
const f1 = finding("F1", "major", "a.txt:3")

/** A finding on the directory dir. */
const f2 = finding("F2", "minor", "dir")

/** A finding naming no file. */
const f3 = finding("F3", "minor")

/** A finding on b.txt, which the copy leaves out. */
const f4 = finding("F4", "major", "b.txt")

/** The owner's notes, kept verbatim. */
export const notes = "Fix F1 and F2.\n\nDo not touch `wip.txt`."

/** The copy: F1 with its line edited, F2 with none, F3; F4 left out. */
export const copy = contractCopy(
  [
    section(op(2), f1, "File: `b.txt`"),
    section(op(2), f2, null),
    section(op(2), f3),
  ],
  notes,
)

/** Where the copy is kept: the current name. */
export const copyName = `s-acct.op-2.${digestOf(copy)}.findings.md`

/** The task's recorded digest. */
export const taskDigest = "d".repeat(64)

/**
 * The note of the logged change: F2, and an id holding F4's. Changed for
 * owner ruling R8: "op-2:F2;" named F2 when punctuation was stripped, and
 * names nothing now, so F2 stands as a whole token.
 */
export const changeNote = "After op-2:F2 and op-2:F40."

/**
 * The session, `given` the correction's copy: the implementer (1-6), the
 * review (7-11), the correction (12-16), a change naming F2 (17-18), the
 * overrule of F3 (19-20).
 */
const sessionWith = (given: Uint8Array) => [
  opened(),
  atOpen(tree.open),
  ...attempt(1, Roles.Implementer, tree.open, tree.implemented),
  ...review(2, tree.implemented, tree.implemented, [f1, f2, f3, f4]),
  ...correction(3, 2, tree.implemented, tree.corrected, 1, given),
  ...notedChange(4, tree.corrected, tree.changed, changeNote),
  ...overruled(2, "F3", 1, "F3 is out of scope"),
  closed(),
]

/** The account of the session over `given`, kept as `name`. */
export const accountWith = (given: Uint8Array, name: string) =>
  Effect.map(
    justifiedOver(sessionWith(given), madeUp, { [name]: given }),
    (run) => run.built,
  )

/** A finding as shown, by the parts that are not none or empty. */
const shown = (
  qualifiedId: string,
  severity: string,
  parts: Partial<ShownFinding>,
): ShownFinding => ({
  qualifiedId,
  severity,
  path: Option.none(),
  edited: Option.none(),
  answeredBy: Option.none(),
  overruled: Option.none(),
  namedBy: [],
  ...parts,
})

/** The correction's justification from the contract copy. */
export const expectedCorrection = new CorrectionJustified({
  round: 1,
  reviewOpId: Option.some(op(2)),
  copy: new ContractCopy({
    path: inState(copyName),
    answered: [
      shown("op-2:F1", "major", {
        path: Option.some("a.txt"),
        edited: Option.some(new FileLineEdited({ line: "b.txt" })),
        answeredBy: Option.some(1),
      }),
      shown("op-2:F2", "minor", {
        path: Option.some("dir"),
        edited: Option.some(new FileLineMissing()),
        answeredBy: Option.some(1),
        namedBy: [op(4)],
      }),
      shown("op-2:F3", "minor", {
        answeredBy: Option.some(1),
        overruled: Option.some({
          rulingId: RulingId.make("R1"),
          ruling: "F3 is out of scope",
          note: "note on F3",
        }),
      }),
    ],
    leftOut: [shown("op-2:F4", "major", { path: Option.some("b.txt") })],
    notes: Option.some(notes),
  }),
  paths: [
    { path: "a.txt", findings: ["op-2:F1"] },
    { path: "dir/x.txt", findings: ["op-2:F2"] },
  ],
})

/** What the correction's lines begin with. */
export const lead = "- row 3, correction 1:"

/** The lines the Markdown must hold, each whole. */
export const expectedLines = [
  "- row 1, present at open: no justification recorded",
  `- row 2, implementer: task \`/state/task.md\`, digest ${taskDigest}`,
  "- row 2, implementer: prior work present at open: `wip.txt`",
  `${lead} corrects review op-2`,
  `${lead} findings copy \`${inState(copyName)}\``,
  `${lead} finding op-2:F1 (major), path \`a.txt\`, File: line edited ` +
    "to `b.txt`: answered by correction 1; not overruled; no settlement " +
    "recorded",
  `${lead} finding op-2:F2 (minor), path \`dir\`, File: line missing: ` +
    "answered by correction 1; not overruled; no settlement recorded; " +
    "named by logged change op-4",
  `${lead} finding op-2:F3 (minor): answered by correction 1; ` +
    "overruled, ruling R1: F3 is out of scope; note: note on F3",
  `${lead} finding op-2:F4 (major), path \`b.txt\`: left out; not ` +
    "overruled",
  `${lead} owner's notes:`,
  "```\nFix F1 and F2.\n\nDo not touch `wip.txt`.\n```",
  `- row 4, logged change: note: ${changeNote}`,
  "- row 4, logged change: names op-2:F2",
  `${lead} modified 100644 ${blob("2")} to 100644 ${blob("3")}; ` +
    "answers op-2:F1\n",
  `${lead} added 000000 ${"0".repeat(40)} to 100644 ${blob("e")}; ` +
    "answers op-2:F2\n",
  `${lead} modified 100644 ${blob("b")} to 100644 ${blob("c")}\n`,
  `${lead} modified 100644 ${blob("d")} to 100644 ${blob("f")}\n`,
]
