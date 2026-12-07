// The text each client receives (plan "Profiles, environment and
// briefs"): implement takes the task file; review takes the task, the
// tree id, the base revision, the changed paths, the last handoff, the
// coverage statement, and asks for a fenced JSON findings block; correct
// takes the task, the owner's findings file, the prior handoff and the
// tree id. Implement and correct also take the configured check commands,
// named in one line when there are any (dogfood-3b). Every brief lists
// the session's owner rulings right after the task (v0.2.0, "Briefs"),
// so the brief's recorded hash covers them. Program reads the
// recorded files and passes their contents;
// these functions do no I/O and write nothing into a brief that was not
// passed in, apart from their own fixed wording. Every brief says the
// agent works in a fresh session, since each step starts a new client
// with no earlier transcript (design: context is renewed every step).
// Implement and correct end with a "Denials" section and the review brief
// has "If something is denied" just before "Your reply" (design ruling 7;
// dogfood-18 owner ruling 6); both texts come from denials.ts.
import { Array, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import { Roles, type Role } from "../domain/roles.ts"
import type { Ruling } from "../domain/rulings.ts"
import { denialsRule, stopRule } from "./denials.ts"
import type { ChangedPath } from "./name-status.ts"
import { type TestBrief, testClaimsUnverified } from "./test-brief.ts"
import { paragraphBreak, brief, section, fileText } from "./brief-layout.ts"
import { changeLines, type SinceLast, sinceLastSection } from "./brief-since.ts"
import {
  implementInstruction,
  correctInstruction,
  findingsRequest,
  whatToDoWithTests,
} from "./brief-instructions.ts"
import { rulingsSettle, rulingsSection } from "./brief-rulings.ts"

/**
 * The snapshot coverage statement (plan "Snapshot identity and raw
 * checks", Coverage) that `status` and every review brief state: what a
 * snapshot tree holds, and what it leaves out.
 */
export const snapshotCoverage =
  "The tree covers tracked files and untracked files that git does not\n" +
  "ignore. It does not cover ignored files, empty directories, anything\n" +
  "outside the working directory, or the git directory."

/**
 * The statement that the agent has no earlier transcript; the task-review brief
 * states it too.
 */
export const freshSession =
  "You work in a fresh session: you have no transcript of any earlier\n" +
  "session, and everything you need is in this brief."

/** The line before a non-empty list of changed paths. */
const changesIntroduction =
  "From `git diff-tree -r --name-status` between the base revision and the\n" +
  "tree, each path as a JSON string:"

/** What the review brief says when the diff lists nothing. */
const noChanges = "No path changed between the base revision and the tree."

/**
 * How the Claude reviewer searches (dogfood-23 owner ruling 8): the pinned
 * client has no Grep or Glob tool, and its profile allows `rg` through Bash.
 */
const rgRule =
  "Search the tree with `rg` through Bash. Read files with the Read tool\n" +
  "or `cat`; nothing in this session may write."

/**
 * The implementer's brief: the task file's contents, the session's owner
 * `rulings`, and the instruction, which ends with the check commands
 * line when `checkCommands`, the configured check commands, is non-empty,
 * and then with the test commands' paragraphs when `tests` is given
 * (dogfood-11 ruling 10); then the "Denials" section (dogfood-18 owner
 * ruling 6). Without `tests` the brief is v0.2.1's with that section.
 */
export const implementBrief = (input: {
  readonly task: string
  readonly rulings: ReadonlyArray<Ruling>
  readonly checkCommands: ReadonlyArray<string>
  readonly tests?: TestBrief
}): string =>
  brief([
    opening(Roles.Implementer),
    section("Task", fileText(input.task)),
    rulingsSection(input.rulings),
    section(
      "What to do",
      whatToDoWithTests(implementInstruction, input.checkCommands, input.tests),
    ),
    section("Denials", denialsRule),
  ])

/**
 * The reviewer's brief for snapshot `tree`: the tree and `baseRevision`,
 * the `coverage` statement ({@link snapshotCoverage}), the task, the
 * `changedPaths` decoded from `git diff-tree -r --name-status -z`, each
 * path quoted as a JSON string so a newline cannot pass for a new entry,
 * and the last handoff. After the task come the session's owner
 * `rulings` and the rule that a ruling settles its point. It ends with
 * the request for findings. When `testClaims` is true, because the
 * reviewed attempt's kept launch file exists, the handoff is followed by
 * the sentence that every test statement in it is the agent's unverified
 * claim (A13; dogfood-11 ruling 10). The stop rule, "If something is
 * denied", comes just before the request (dogfood-18 owner ruling 6).
 * With `sinceLast`, a scoped review's section "Since the last review"
 * follows the changed paths, which stay as context, and the opening names
 * the since-last scope (dogfood-23 owner ruling 11, review F1); with
 * `searchWithRg`, the Claude reviewer's "Searching" comes before the stop
 * rule (owner ruling 8). Without either the brief is as before.
 */
export const reviewBrief = (input: {
  readonly task: string
  readonly rulings: ReadonlyArray<Ruling>
  readonly tree: Revision
  readonly baseRevision: Revision
  readonly changedPaths: ReadonlyArray<ChangedPath>
  readonly lastHandoff: string
  readonly coverage: string
  readonly testClaims?: boolean
  readonly sinceLast?: SinceLast
  readonly searchWithRg?: boolean
}): string =>
  brief([
    opening(Roles.Reviewer),
    scopeOf(input.tree, input.baseRevision, input.sinceLast),
    section("Coverage", input.coverage),
    section("Task", fileText(input.task)),
    `${rulingsSection(input.rulings)}${paragraphBreak}${rulingsSettle}`,
    section("Changed paths", changesText(input.changedPaths)),
    ...Option.toArray(
      Option.map(Option.fromNullishOr(input.sinceLast), sinceLastSection),
    ),
    section(
      "Handoff from the previous step",
      handoffBody(input.lastHandoff, input.testClaims),
    ),
    ...(input.searchWithRg === true ? [section("Searching", rgRule)] : []),
    section("If something is denied", stopRule),
    section("Your reply", findingsRequest),
  ])

/**
 * The corrector's brief for snapshot `tree`: the task, the session's
 * owner `rulings`, the owner's findings file (the only findings a
 * corrector sees) and the prior handoff, then the instruction, which
 * ends with the check commands line when `checkCommands` is non-empty
 * and with the test commands' paragraphs when `tests` is given, then the
 * "Denials" section, as in {@link implementBrief}.
 */
export const correctBrief = (input: {
  readonly task: string
  readonly rulings: ReadonlyArray<Ruling>
  readonly findingsFile: string
  readonly priorHandoff: string
  readonly tree: Revision
  readonly checkCommands: ReadonlyArray<string>
  readonly tests?: TestBrief
}): string =>
  brief([
    opening(Roles.Corrector),
    correctScope(input.tree),
    section("Task", fileText(input.task)),
    rulingsSection(input.rulings),
    section("Findings to address", fileText(input.findingsFile)),
    section("Handoff from the previous step", fileText(input.priorHandoff)),
    section(
      "What to do",
      whatToDoWithTests(correctInstruction, input.checkCommands, input.tests),
    ),
    section("Denials", denialsRule),
  ])

/**
 * The body of "Handoff from the previous step": the handoff, then, when
 * `testClaims` is true, a blank line and the sentence that every test
 * statement in it is an unverified claim (A13). Otherwise the handoff
 * alone, byte for byte.
 */
const handoffBody = (handoff: string, testClaims: boolean | undefined) =>
  testClaims === true
    ? `${fileText(handoff)}${paragraphBreak}${testClaimsUnverified}`
    : fileText(handoff)

/** The first paragraph: the role, and that the session is fresh. */
const opening = (role: Role) =>
  `You are the ${role} for one task in this repository.\n${freshSession}`

/** What the reviewer reviews, against what, and that it changes nothing. */
const reviewScope = (tree: Revision, base: Revision) =>
  `You review tree ${tree}, a snapshot of the working directory, against\n` +
  `base revision ${base}. The working directory holds that tree. Do not\n` +
  "change anything in it."

/** The review's opening: the whole tree's, or the since-last scope's. */
const scopeOf = (
  tree: Revision,
  base: Revision,
  sinceLast: SinceLast | undefined,
) =>
  Option.match(Option.fromNullishOr(sinceLast), {
    onNone: () => reviewScope(tree, base),
    onSome: (since) => sinceLastScope(tree, since.sinceTree, base),
  })

/**
 * A scoped review's opening (dogfood-23 review finding F1): the review
 * covers the changes since the last review's tree `sinceTree`, and the
 * paths changed against the session's `base` stay only as context, so the
 * brief names one baseline. It names the tree the working directory holds,
 * `tree`, outright, so that it cannot be read as `sinceTree` (correction
 * finding F1).
 */
const sinceLastScope = (tree: Revision, sinceTree: Revision, base: Revision) =>
  `You review tree ${tree}, a snapshot of the working directory, for the\n` +
  `changes since the last review, which was given tree ${sinceTree}.\n` +
  `The working directory holds tree ${tree}, not the last review's.\n` +
  "Do not change anything in it.\n" +
  '"Since the last review" below lists those changes and the findings in\n' +
  `play. The changed paths against base revision ${base} are context:\n` +
  "they show what the session as a whole has changed."

/** What the corrector corrects. */
const correctScope = (tree: Revision) =>
  `You correct tree ${tree}. The working directory holds that tree, and\n` +
  "the owner's findings below were made against it."

/** The changed paths, one per line, or the statement that there are none. */
const changesText = (changes: ReadonlyArray<ChangedPath>) =>
  Array.isReadonlyArrayNonEmpty(changes)
    ? `${changesIntroduction}${paragraphBreak}${changeLines(changes)}`
    : noChanges
