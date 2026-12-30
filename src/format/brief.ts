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
import { Array as Arr, Option, String } from "effect"
import type { Revision } from "../domain/ids.ts"
import { Roles, type Role } from "../domain/roles.ts"
import type { Ruling } from "../domain/rulings.ts"
import { reviewDenials } from "./denials.ts"
import type { Client } from "../domain/clients.ts"
import { editorTexts } from "./editor-texts.ts"
import { deletionsSection } from "./brief-deletions.ts"
import type { ChangedPath } from "./name-status.ts"
import type { TestBrief } from "./test-brief.ts"
import { paragraphBreak, brief, section, fileText } from "./brief-layout.ts"
import { type SinceLast, sinceLastSections } from "./brief-since.ts"
import { changesText, handoffBody } from "./brief-review-parts.ts"
import { findingsSection } from "./brief-stopped.ts"
import { correctionScope, scopeOf } from "./brief-openings.ts"
import {
  implementInstruction,
  implementProgress,
  correctInstruction,
  correctProgress,
  findingsRequest,
  rgRule,
} from "./brief-instructions.ts"
import {
  changesOf,
  correctionChangesSection,
  type CorrectionChanges,
  reviewChangesSection,
  type ReviewChanges,
} from "./brief-changes.ts"
import type { EarlierChange } from "../domain/earlier-changes.ts"
import {
  correctionEarlierSection,
  reviewEarlierSection,
} from "./brief-earlier.ts"
import { rulingsSettle, rulingsSection } from "./brief-rulings.ts"
import { type ChecksOnTree, checksSection } from "./brief-checks.ts"

/**
 * The snapshot coverage statement (plan "Snapshot identity and raw
 * checks", Coverage) that `status` and every review brief state: what a
 * snapshot tree holds, and what it leaves out.
 */
export const snapshotCoverage = String.ReducerConcat.combineAll([
  "The tree covers tracked files and untracked files that git does not\n",
  "ignore. It does not cover ignored files, empty directories, anything\n",
  "outside the working directory, or the git directory.",
])

/**
 * The statement that the agent has no earlier transcript; the task-review brief
 * states it too.
 */
export const freshSession = String.ReducerConcat.combineAll([
  "You work in a fresh session: you have no transcript of any earlier\n",
  "session, and everything you need is in this brief.",
])

/**
 * The implementer's brief: first "Progress", the checklist request
 * (dogfood-26 ruling 10), then the task file's contents, the session's
 * owner `rulings`, and the instruction, which ends with the check commands
 * line when `checkCommands`, the configured check commands, is non-empty,
 * and then with the test commands' paragraphs when `tests` is given
 * (dogfood-11 ruling 10); then "Searching" (dogfood-25 owner ruling 10)
 * and the "Denials" section (dogfood-18 owner ruling 6). With `client`
 * Codex those three sections are Codex's (editor-texts.ts); with none or
 * Claude, they are Claude's. "Progress" is the same for either client.
 */
export const implementBrief = (input: {
  readonly task: string
  readonly rulings: ReadonlyArray<Ruling>
  readonly checkCommands: ReadonlyArray<string>
  readonly tests?: TestBrief
  readonly client?: Client
}): string => {
  const texts = editorTexts(input.client, input.tests)
  return brief([
    opening(Roles.Implementer),
    section("Progress", implementProgress),
    section("Task", fileText(input.task)),
    rulingsSection(input.rulings),
    section(
      "What to do",
      texts.whatToDo(implementInstruction, input.checkCommands, input.tests),
    ),
    section("Searching", texts.search),
    section("Denials", texts.denials),
  ])
}

/** What {@link reviewBrief} is built from; see its comment. */
export interface ReviewBriefInput {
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
  readonly loggedChanges?: ReviewChanges
  readonly earlierChanges?: ReadonlyArray<EarlierChange>
  readonly deletedPaths?: ReadonlyArray<string>
  readonly checks?: Option.Option<ChecksOnTree>
  readonly client?: Client
}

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
 * claim (A13; dogfood-11 ruling 10). The reviewer's denial rule, "If
 * something is denied", comes just before the request (dogfood-18 owner
 * ruling 6); since dogfood-26 (ruling 11) it routes a denied read, stops
 * on a denied effect and asks a stopped reviewer for the
 * `Review incomplete:` marker.
 * With `sinceLast`, a scoped review's section "Since the last review"
 * follows the changed paths, which stay as context, and the opening names
 * the since-last scope (dogfood-23 owner ruling 11, review F1); with
 * `searchWithRg`, the Claude reviewer's "Searching" comes before the
 * denial rule (owner ruling 8). Without either the brief is as before. The
 * `loggedChanges` since the last review, or since the open for a first
 * review, come after the paths (dogfood-25 owner ruling 5), each saying
 * whether `tree` or the reviewed edit's start holds it (finding F1 of
 * review mxdjoba3-z7tiuj); none, no section. The `deletedPaths` of the
 * reviewed edit follow the changed paths (Codex editing, D3); none or
 * empty, no section. The `checks` standing on `tree` come after the logged
 * changes, "Checks on this tree" (brief-checks.ts; dogfood-27 ruling 5);
 * none, no section. "If something is denied" is `reviewDenials(client)`:
 * Codex's names `$TMPDIR` (dogfood-33 ruling 5), Claude's is as before.
 * The `earlierChanges`, logged before the last review, follow the logged
 * changes (brief-earlier.ts; dogfood-37 ruling 4); none, no section.
 */
export const reviewBrief = (input: ReviewBriefInput): string =>
  brief([
    opening(Roles.Reviewer),
    scopeOf(input.tree, input.baseRevision, input.sinceLast),
    section("Coverage", input.coverage),
    section("Task", fileText(input.task)),
    `${rulingsSection(input.rulings)}${paragraphBreak}${rulingsSettle}`,
    section("Changed paths", changesText(input.changedPaths)),
    ...deletionsSection(
      Option.getOrElse(Option.fromNullishOr(input.deletedPaths), () =>
        Arr.empty(),
      ),
    ),
    ...sinceLastSections(input.sinceLast),
    ...reviewChangesSection(changesOf(input.loggedChanges)),
    ...reviewEarlierSection(input.earlierChanges, input.loggedChanges),
    ...checksSection(Option.flatten(Option.fromNullishOr(input.checks))),
    section(
      "Handoff from the previous step",
      handoffBody(input.lastHandoff, input.testClaims),
    ),
    ...(input.searchWithRg === true
      ? [section("Searching", rgRule)]
      : Arr.empty()),
    section("If something is denied", reviewDenials(input.client)),
    section("Your reply", findingsRequest),
  ])

/** What {@link correctBrief} is built from; see its comment. */
export interface CorrectBriefInput {
  readonly task: string
  readonly rulings: ReadonlyArray<Ruling>
  readonly findingsFile: string
  readonly stoppedReason?: string
  readonly priorHandoff: string
  readonly tree: Revision
  readonly reviewedTree?: Revision
  readonly loggedChanges?: CorrectionChanges
  readonly earlierChanges?: ReadonlyArray<EarlierChange>
  readonly checkCommands: ReadonlyArray<string>
  readonly tests?: TestBrief
  readonly client?: Client
}

/**
 * The corrector's brief for snapshot `tree`: after its opening,
 * "Progress", the checklist request over the findings (dogfood-26 ruling
 * 10), then the task, the session's owner `rulings`, the owner's findings
 * file (the only findings a corrector sees), the `loggedChanges` since
 * the review, if any (dogfood-25 owner ruling 5), and the prior handoff,
 * then the instruction, which ends with the check commands line when
 * `checkCommands` is non-empty and with the test commands' paragraphs
 * when `tests` is given, then "Searching" and "Denials", as in
 * {@link implementBrief}. Each logged change says whether `tree` holds
 * it; when `tree` holds some, the opening says the findings were made
 * against `reviewedTree` and the tree also holds them. `client` chooses
 * the editor's texts as in {@link implementBrief}. With `stoppedReason`,
 * the correction follows a review its reviewer stopped (dogfood-34 ruling
 * 8): "Findings to address" opens with one paragraph saying so, with the
 * reason as `status` shows it (brief-stopped.ts); without it the brief is
 * as before, byte for byte. The `earlierChanges`, logged before the
 * review, follow the logged changes (dogfood-37 ruling 4).
 */
export const correctBrief = (input: CorrectBriefInput): string => {
  const texts = editorTexts(input.client, input.tests)
  return brief([
    opening(Roles.Corrector),
    correctionScope(input.tree, input.reviewedTree, input.loggedChanges),
    section("Progress", correctProgress),
    section("Task", fileText(input.task)),
    rulingsSection(input.rulings),
    findingsSection(input.findingsFile, input.stoppedReason),
    ...correctionChangesSection(input.tree, input.loggedChanges),
    ...correctionEarlierSection(input.earlierChanges, input.loggedChanges),
    section("Handoff from the previous step", fileText(input.priorHandoff)),
    section(
      "What to do",
      texts.whatToDo(correctInstruction, input.checkCommands, input.tests),
    ),
    section("Searching", texts.search),
    section("Denials", texts.denials),
  ])
}

/** The first paragraph: the role, and that the session is fresh. */
const opening = (role: Role) =>
  `You are the ${role} for one task in this repository.\n${freshSession}`
