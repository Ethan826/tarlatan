// The evidence that `evidence.py review` refuses before the gate review, and
// `close` before the close (dogfood-58 ruling 7, facts 3, 4 and 6), and
// the evidence that both accept. Each case names words that the refusal must
// have; they need not cover every failure that the refusal lists.
import {
  checkRun,
  checkTree,
  control,
  current,
  entry,
  fileOf,
  goodEvidence,
  goodOutputs,
  killed,
  mutantRun,
  mutantTree,
  other,
  type Outputs,
  result,
  runLine,
  success,
} from "./evidence-fixtures.ts"

/** Evidence and its outputs. */
export interface Evidence {
  readonly name: string
  readonly evidence: unknown
  readonly outputs: Outputs
}

/** Evidence that is refused, and the words of each of its failures. */
export interface Refused extends Evidence {
  readonly says: ReadonlyArray<string>
}

/** The good evidence with the outputs in `outputs` replaced. */
const replaced = (
  name: string,
  outputs: Outputs,
  says: ReadonlyArray<string>,
): Refused => ({
  name,
  evidence: goodEvidence,
  outputs: { ...goodOutputs, ...outputs },
  says,
})

/** The good evidence with its mutant output replaced by `lines`. */
const mutantLines = (name: string, lines: ReadonlyArray<string>, says = "") =>
  replaced(name, { "m1.out": fileOf(lines) }, [`required m1: ${says}`])

/** The lines of a good mutant run, before its `RESULT` line. */
const mutantHead = [mutantTree(current), runLine(), control]

/** Two entries that fail, beside a failed check. */
const threeFailures: Refused = {
  name: "a failed check and two bad entries",
  evidence: {
    check: "check.out",
    required: [
      entry("m1", "m1.out", [success]),
      entry("m2", "m2.out", [success]),
      entry("m3", "m3.out", [success]),
    ],
  },
  outputs: {
    "check.out": checkRun(current, "failure"),
    "m1.out": mutantRun(other),
    "m2.out": mutantRun(current),
    "m3.out": mutantRun(current, "failure"),
  },
  says: [
    "check: the full checks did not pass",
    "required m1: about tree",
    "required m3: the line",
  ],
}

/**
 * One mutant output whose three lines all fail, and that lacks a required
 * line: the message names each of the four failures.
 */
const fourFailures: Refused = replaced(
  "one output with three bad lines and a required line missing",
  {
    "m1.out": fileOf([runLine(), runLine(), control, "RESULT in_progress "]),
  },
  [
    "required m1: 0 lines start with b'tree '",
    "required m1: 2 lines start with b'run '",
    "required m1: the line b'RESULT in_progress ' has the wrong form",
    `required m1: the line b'${killed}' is there 0 times`,
  ],
)

/** The evidence refused when it is owed, in every way of fact 3. */
export const gateRefusals: ReadonlyArray<Refused> = [
  replaced(
    "a check of another tree",
    { "check.out": checkRun(other, "success") },
    ["check: about tree"],
  ),
  replaced("a mutant run of another tree", { "m1.out": mutantRun(other) }, [
    "required m1: about tree",
  ]),
  replaced("a failed check", { "check.out": checkRun(current, "failure") }, [
    "check: the full checks did not pass",
  ]),
  replaced(
    "a check with a failed and a passed RESULT line",
    {
      "check.out": fileOf([
        checkTree(current),
        runLine(),
        result("failure"),
        success,
      ]),
    },
    ["check: 2 lines"],
  ),
  replaced(
    "a successful mutant run in check",
    { "check.out": mutantRun(current) },
    ["check: the line"],
  ),
  mutantLines(
    "an output of ci-check.sh in required",
    [checkTree(current), runLine(), control, killed, success],
    "the line",
  ),
  {
    name: "a missing output in required",
    evidence: goodEvidence,
    outputs: { "check.out": checkRun(current, "success") },
    says: ["required m1:", "cannot be read"],
  },
  mutantLines(
    "an entry with RESULT in_progress",
    [...mutantHead, killed, "RESULT in_progress "],
    "the line",
  ),
  mutantLines(
    "an entry with two tree lines",
    [...mutantHead, killed, mutantTree(current), success],
    "2 lines",
  ),
  threeFailures,
  fourFailures,
]

/** The evidence refused when a line is not there exactly once (fact 4). */
export const lineRefusals: ReadonlyArray<Refused> = [
  mutantLines("a line that is missing", [...mutantHead, success], "the line"),
  mutantLines(
    "a line that is there twice",
    [...mutantHead, killed, killed, success],
    "the line",
  ),
  mutantLines(
    "a line that is only part of a longer line",
    [...mutantHead, `${killed} test/b.test.ts`, success],
    "the line",
  ),
  mutantLines(
    "a line that differs in one byte",
    [...mutantHead, killed.replace("KILLED", "KILLEd"), success],
    "the line",
  ),
]

/** The good evidence, and two more that hold (fact 3). */
export const goodCases: ReadonlyArray<Evidence> = [
  {
    name: "a check and a mutant run",
    evidence: goodEvidence,
    outputs: goodOutputs,
  },
  {
    name: "a check and no required entry",
    evidence: { check: "check.out", required: [] },
    outputs: { "check.out": checkRun(current, "success") },
  },
  {
    name: "an entry that requires a failed run",
    evidence: {
      check: "check.out",
      required: [entry("m1", "m1.out", [result("failure"), control])],
    },
    outputs: { ...goodOutputs, "m1.out": mutantRun(current, "failure") },
  },
]
