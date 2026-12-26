// The reviewer's findings block (plan "Outcomes and usable attempts",
// decision P8, as dogfood-39 ruling 3 amends it; "Profiles, environment and
// briefs", Findings): the one fenced code block whose info string is `json`
// in the reviewer's final message, a second making the reply malformed,
// decoded as a list of findings, and the owner's draft
// findings.md rendered from that list. Fences follow CommonMark 0.31.2,
// section 4.5 (fenced code blocks): an opening fence is three or more
// backticks or tildes indented at most three spaces; a backtick fence's
// info string holds no backtick; the block closes at a fence of the same
// character at least as long with nothing after it but spaces, or at the
// end of the message. A fence inside another block is that block's text.
import {
  Array,
  HashSet,
  Option,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect"
import {
  findingsFileTitle,
  sectionHeadingPrefix,
} from "../domain/findings-file.ts"
import {
  Findings,
  MalformedFindings,
  NoFindingsBlock,
  qualifiedFindingId,
  type Finding,
} from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { jsonBodies, noBlock } from "./findings-block.ts"
import { escapedBody } from "./findings-file.ts"

/** A pass over the ids: those seen so far and the first repeated one. */
interface IdScan {
  readonly seen: HashSet.HashSet<string>
  readonly repeated: Option.Option<string>
}

/** The draft's text when the reviewer reported nothing. */
const noFindings = "No findings."

/** What separates the draft's paragraphs: one blank line. */
const paragraphBreak = "\n\n"

/** The pass before the first finding: no id seen, none repeated. */
const emptyIdScan: IdScan = { seen: HashSet.empty(), repeated: Option.none() }

/**
 * Decodes the findings block of a reviewer's final message `text`: the one
 * fenced block whose info string, trimmed, is exactly `json`. Fails with
 * {@link NoFindingsBlock} when there is none, and with
 * {@link MalformedFindings} when there are two or more, whatever they hold
 * (the reason `the reply holds <n> json blocks; the brief asks for one`;
 * dogfood-39 ruling 3, superseding plan decision P8's "earlier blocks are
 * not read": a doubled reply suggests a confused reviewer), when the one
 * block's text is not a JSON list of findings, or when two findings share
 * an id (the reason names the first repeated id). A block with another
 * info string, or a fence inside another block, is not counted; a block
 * left open at the end of the message is. An empty list decodes to no
 * findings.
 */
export const decodeFindingsBlock = (
  text: string,
): Result.Result<Findings, NoFindingsBlock | MalformedFindings> =>
  pipe(jsonBodies(text), onlyBody, Result.flatMap(decodeBody))

/**
 * Decodes the findings block of `text` as the decoder read it before
 * dogfood-39 (ruling 3): the last fenced json block, earlier ones not
 * read. Fails with {@link NoFindingsBlock} when there is none, and with
 * {@link MalformedFindings} when that block is not a list of findings or
 * two of them share an id; no earlier block is then tried. Only the
 * finding ledger reads with it, a usable review that recorded no findings
 * (dogfood-53, owner ruling R3); every other reader keeps
 * {@link decodeFindingsBlock}.
 */
export const decodeLastFindingsBlock = (
  text: string,
): Result.Result<Findings, NoFindingsBlock | MalformedFindings> =>
  pipe(
    Result.fromOption(Array.last(jsonBodies(text)), noBlock),
    Result.flatMap(decodeBody),
  )

/**
 * The owner's draft findings.md for `findings`, which review `reviewOpId`
 * recorded: a heading, then for each finding a `## <reviewOpId>:<id>
 * (severity)` heading, the qualified id `overrule` takes (dogfood-14
 * owner ruling 7), a `File:` line when it names a file, and its summary,
 * separated by blank lines and ending in one newline. An empty list
 * renders as "No findings." under the heading. A line of the `File:` line
 * or the summary that begins with `#` after up to three spaces gets a
 * backslash before that `#`, so no body line opens a section of the
 * findings file `correct` reads (dogfood-40a ruling 1).
 */
export const renderFindingsDraft = (
  reviewOpId: OpId,
  findings: Findings,
): string =>
  `${Array.join(draftParagraphs(reviewOpId, findings), paragraphBreak)}\n`

/**
 * The heading line the draft renders for `finding` of review `reviewOpId`:
 * `## <reviewOpId>:<id> (<severity>)`. `correct` compares the findings
 * file's heading lines with it byte for byte and never parses an id or a
 * severity out of one (dogfood-40a ruling 1).
 */
export const findingHeading =
  (reviewOpId: OpId) =>
  (finding: Finding): string =>
    Str.ReducerConcat.combineAll([
      `${sectionHeadingPrefix}${qualifiedFindingId(reviewOpId, finding.id)} `,
      `(${finding.severity})`,
    ])

const decodeFindings = Schema.decodeUnknownResult(
  Schema.fromJsonString(Findings),
)

/**
 * The one json body of a reply: {@link NoFindingsBlock} when there is none,
 * {@link MalformedFindings} naming the count when there are more than one
 * (dogfood-39 ruling 3).
 */
const onlyBody = (
  bodies: ReadonlyArray<string>,
): Result.Result<string, NoFindingsBlock | MalformedFindings> =>
  Array.length(bodies) > 1
    ? Result.fail(tooManyBlocks(Array.length(bodies)))
    : Result.fromOption(Array.head(bodies), noBlock)

/** The failure for a reply holding `count` json blocks, more than one. */
const tooManyBlocks = (count: number) =>
  new MalformedFindings({
    reason: Str.ReducerConcat.combineAll([
      `the reply holds ${String(count)} json blocks; `,
      "the brief asks for one",
    ]),
  })

/** The draft's heading, then the paragraphs of its body. */
const draftParagraphs = (reviewOpId: OpId, findings: Findings) => [
  findingsFileTitle,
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
    findingHeading(reviewOpId)(finding),
    ...Array.map(
      [...Option.toArray(Option.map(finding.file, fileLine)), finding.summary],
      escapedBody,
    ),
  ]

/** The line naming a finding's file, as inline code. */
const fileLine = (file: string) => `File: \`${file}\``
