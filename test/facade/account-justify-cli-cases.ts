// The session of account-justify-cli.test.ts (dogfood-40b2 rulings 1 to
// 3), over a real repository and state directory: an implementer, a
// review its reviewer stopped with two findings, a correction answering
// both, a usable review with one finding, a correction answering it under
// a legacy-named copy, and the owner's overrule of that finding; with the
// justifications and Markdown lines the account must give.
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import {
  ContractCopy,
  CorrectionJustified,
} from "../../src/domain/account-justification.ts"
import { Revision, RulingId } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  attempt,
  closed,
  emptyDigest,
  kept,
  op,
} from "../features/account-fixtures.ts"
import {
  contractCopy,
  digestOf,
  finding,
  section,
} from "../program/account-copy-fixtures.ts"
import { plain, treeOf } from "../program/account-git-fixtures.ts"
import {
  correction,
  overruled,
  review,
  stoppedHandoff,
  stoppedReview,
} from "../program/account-justify-fixtures.ts"
import { git } from "../runtime/git-repo.ts"
import type { AccountState } from "./account-cli-fixtures.ts"
import { openedOver } from "./account-cli-runs.ts"

/** The stopped review's finding on a line of a.txt. */
const onA = finding("F1", "major", "a.txt:4")

/** The stopped review's finding on b.txt. */
const onB = finding("F2", "minor", "b.txt")

/** The second review's finding, on c.txt, which the owner overrules. */
const onC = finding("F1", "major", "c.txt")

/** The stopped review's handoff, reporting both its findings. */
export const handoff = stoppedHandoff([onA, onB])

/** The first correction's copy: both findings of the stopped review. */
export const firstCopy = contractCopy([
  section(op(2), onA),
  section(op(2), onB),
])

/** The second correction's copy: the second review's finding. */
export const secondCopy = contractCopy([section(op(4), onC)])

/** Where the first copy is kept: the current name. */
export const firstName = `s-acct.op-2.${digestOf(firstCopy)}.findings.md`

/** Where the second copy is kept: a legacy name. */
export const secondName = "s-acct.round2-findings.md"

/** The overrule's ruling. */
export const ruling = "c.txt is the owner's call"

/** The id of an absent side. */
const zeros = "0".repeat(40)

/** The session's trees. */
export interface Made {
  readonly open: Revision
  readonly implemented: Revision
  readonly first: Revision
  readonly second: Revision
}

/** The session's trees, made in the state's repository. */
export const treesIn = (repo: string) =>
  Effect.gen(function* () {
    const wip = { "wip.txt": plain("w") }
    const once = { ...wip, "a.txt": plain("a1"), "b.txt": plain("b1") }
    const open = yield* treeOf(repo, wip)
    const implemented = yield* treeOf(repo, { ...wip, "a.txt": plain("a") })
    const first = yield* treeOf(repo, once)
    const second = yield* treeOf(repo, { ...once, "c.txt": plain("c") })
    const made: Made = {
      open: Revision.make(open),
      implemented: Revision.make(implemented),
      first: Revision.make(first),
      second: Revision.make(second),
    }
    return made
  })

/**
 * The session: the implementer (1-6), the stopped review (7-11), the
 * first correction (12-16), a usable review (17-21), the second
 * correction (22-26), the overrule (27-28), its close (29).
 */
export const sessionOver = (state: AccountState, made: Made) => [
  openedOver(state),
  kept(new KeptAtOpen(), made.open, emptyDigest),
  ...attempt(1, Roles.Implementer, made.open, made.implemented),
  ...stoppedReview(
    2,
    made.implemented,
    made.implemented,
    handoff,
    state.stateDir,
  ),
  ...correction(3, 2, made.implemented, made.first, 1, firstCopy),
  ...review(4, made.first, made.first, [onC]),
  ...correction(5, 4, made.first, made.second, 2, secondCopy),
  ...overruled(4, "F1", 1, ruling),
  closed(),
]

/** A finding as shown, on `path`, answered by round `round`. */
const answered = (
  qualifiedId: string,
  severity: string,
  path: string,
  round: number,
) => ({
  qualifiedId,
  severity,
  path: Option.some(path),
  edited: Option.none(),
  answeredBy: Option.some(round),
  overruled: Option.none(),
  namedBy: [],
})

/** The two corrections' justifications, their copies in `stateDir`. */
export const expectedIn = (stateDir: string) => [
  new CorrectionJustified({
    round: 1,
    reviewOpId: Option.some(op(2)),
    copy: new ContractCopy({
      path: `${stateDir}/${firstName}`,
      answered: [
        answered("op-2:F1", "major", "a.txt", 1),
        answered("op-2:F2", "minor", "b.txt", 1),
      ],
      leftOut: [],
      notes: Option.none(),
    }),
    paths: [
      { path: "a.txt", findings: ["op-2:F1"] },
      { path: "b.txt", findings: ["op-2:F2"] },
    ],
  }),
  new CorrectionJustified({
    round: 2,
    reviewOpId: Option.some(op(4)),
    copy: new ContractCopy({
      path: `${stateDir}/${secondName}`,
      answered: [
        {
          ...answered("op-4:F1", "major", "c.txt", 2),
          overruled: Option.some({
            rulingId: RulingId.make("R1"),
            ruling,
            note: "note on F1",
          }),
        },
      ],
      leftOut: [],
      notes: Option.none(),
    }),
    paths: [{ path: "c.txt", findings: ["op-4:F1"] }],
  }),
]

/** Writes each of `files` into the state directory. */
export const written = (
  state: AccountState,
  files: Record<string, Uint8Array>,
) =>
  Effect.sync(() => {
    for (const [name, bytes] of Object.entries(files))
      writeFileSync(`${state.stateDir}/${name}`, bytes)
  })

/** The object id at `path` in `tree`. */
const idAt = (repo: string, tree: Revision, path: string) =>
  git(repo, "rev-parse", `${tree}:${path}`)

/** The Markdown lines of the findings and of the paths they name. */
export const linesOf = (repo: string, made: Made) =>
  Effect.gen(function* () {
    const a = yield* idAt(repo, made.implemented, "a.txt")
    const a1 = yield* idAt(repo, made.first, "a.txt")
    const b1 = yield* idAt(repo, made.first, "b.txt")
    const c = yield* idAt(repo, made.second, "c.txt")
    const [first, second] = ["- row 3, correction 1:", "- row 4, correction 2:"]
    const settled = "not overruled; no settlement recorded"
    return [
      `${first} finding op-2:F1 (major), path \`a.txt\`: answered by ` +
        `correction 1; ${settled}`,
      `${first} finding op-2:F2 (minor), path \`b.txt\`: answered by ` +
        `correction 1; ${settled}`,
      `${second} finding op-4:F1 (major), path \`c.txt\`: answered by ` +
        `correction 2; overruled, ruling R1: ${ruling}; note: note on F1`,
      `${first} modified 100644 ${a} to 100644 ${a1}; answers op-2:F1`,
      `${first} added 000000 ${zeros} to 100644 ${b1}; answers op-2:F2`,
      `${second} added 000000 ${zeros} to 100644 ${c}; answers op-4:F1`,
    ]
  })
