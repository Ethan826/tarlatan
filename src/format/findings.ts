// The reviewer's findings block (plan "Outcomes and usable attempts",
// decision P8; "Profiles, environment and briefs", Findings): the last
// fenced code block whose info string is `json` in the reviewer's final
// message, decoded as a list of findings, and the owner's draft
// findings.md rendered from that list. Fences follow CommonMark 0.31.2,
// section 4.5 (fenced code blocks): an opening fence is three or more
// backticks or tildes indented at most three spaces; a backtick fence's
// info string holds no backtick; the block closes at a fence of the same
// character at least as long with nothing after it but spaces, or at the
// end of the message. A fence inside another block is that block's text.
import { Array, HashSet, Option, Result, Schema, pipe } from "effect"
import {
  Findings,
  MalformedFindings,
  NoFindingsBlock,
  qualifiedFindingId,
  type Finding,
} from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { lastJsonBody, noBlock } from "./findings-block.ts"

/** A pass over the ids: those seen so far and the first repeated one. */
interface IdScan {
  readonly seen: HashSet.HashSet<string>
  readonly repeated: Option.Option<string>
}

/** The draft's heading. */
const draftHeading = "# Findings"

/** The draft's text when the reviewer reported nothing. */
const noFindings = "No findings."

/** What separates the draft's paragraphs: one blank line. */
const paragraphBreak = "\n\n"

/** The pass before the first finding: no id seen, none repeated. */
const emptyIdScan: IdScan = { seen: HashSet.empty(), repeated: Option.none() }

/**
 * Decodes the findings block of a reviewer's final message `text`: the
 * last fenced block whose info string, trimmed, is exactly `json`. Fails
 * with {@link NoFindingsBlock} when there is none, and with
 * {@link MalformedFindings} when its text is not a JSON list of findings
 * or two findings share an id (the reason names the first repeated id).
 * An empty list decodes to no findings. Earlier blocks are not read, so
 * a malformed draft followed by a valid block decodes.
 */
export const decodeFindingsBlock = (
  text: string,
): Result.Result<Findings, NoFindingsBlock | MalformedFindings> =>
  pipe(
    lastJsonBody(text),
    Result.fromOption(noBlock),
    Result.flatMap(decodeBody),
  )

/**
 * The owner's draft findings.md for `findings`, which review `reviewOpId`
 * recorded: a heading, then for each finding a `## <reviewOpId>:<id>
 * (severity)` heading, the qualified id `overrule` takes (dogfood-14
 * owner ruling 7), a `File:` line when it names a file, and its summary,
 * separated by blank lines and ending in one newline. An empty list
 * renders as "No findings." under the heading.
 */
export const renderFindingsDraft = (
  reviewOpId: OpId,
  findings: Findings,
): string =>
  `${Array.join(draftParagraphs(reviewOpId, findings), paragraphBreak)}\n`

const decodeFindings = Schema.decodeUnknownResult(
  Schema.fromJsonString(Findings),
)

/** The draft's heading, then the paragraphs of its body. */
const draftParagraphs = (reviewOpId: OpId, findings: Findings) => [
  draftHeading,
  ...draftBody(reviewOpId, findings),
]

/**
 * Decodes a block's text, mapping a decode failure to the domain error,
 * and refuses a list in which a finding id repeats (v0.2.0 design,
 * "Commands and events"): later commands name a finding by its id.
 */
const decodeBody = (body: string) =>
  pipe(
    decodeFindings(body),
    Result.mapError(malformed),
    Result.flatMap(distinctIds),
  )

/** The domain error for a block that does not decode. */
const malformed = (error: Schema.SchemaError) =>
  new MalformedFindings({ reason: error.message })

/**
 * The findings when every id is distinct; otherwise the first repeated id as
 * {@link MalformedFindings}.
 */
const distinctIds = (
  findings: Findings,
): Result.Result<Findings, MalformedFindings> =>
  Option.match(repeatedId(findings), {
    onNone: () => Result.succeed(findings),
    onSome: (id) =>
      Result.fail(
        new MalformedFindings({
          reason: `finding id ${id} appears more than once`,
        }),
      ),
  })

/**
 * The id of the first finding whose id an earlier finding already has,
 * found in one pass over the list with a set of the ids seen.
 */
const repeatedId = (findings: Findings): Option.Option<string> =>
  Array.reduce(findings, emptyIdScan, scanId).repeated

/** Adds `finding`'s id to the pass; once an id repeats, the pass is done. */
const scanId = (scan: IdScan, finding: Finding): IdScan =>
  Option.isSome(scan.repeated) ? scan : seeId(scan, finding.id)

/** Records `id` as seen, or as the repeated id when it was seen before. */
const seeId = (scan: IdScan, id: string): IdScan =>
  HashSet.has(scan.seen, id)
    ? { ...scan, repeated: Option.some(id) }
    : { ...scan, seen: HashSet.add(scan.seen, id) }

/** The draft's paragraphs after the heading. */
const draftBody = (
  reviewOpId: OpId,
  findings: Findings,
): ReadonlyArray<string> =>
  Array.isReadonlyArrayNonEmpty(findings)
    ? Array.flatMap(findings, findingParagraphs(reviewOpId))
    : [noFindings]

/**
 * One finding's heading with its qualified id, its file line when it has a
 * file, its summary.
 */
const findingParagraphs =
  (reviewOpId: OpId) =>
  (finding: Finding): ReadonlyArray<string> => [
    `## ${qualifiedFindingId(reviewOpId, finding.id)} (${finding.severity})`,
    ...Option.toArray(Option.map(finding.file, fileLine)),
    finding.summary,
  ]

/** The line naming a finding's file, as inline code. */
const fileLine = (file: string) => `File: \`${file}\``
