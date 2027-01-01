// What the tests of `tools/coordinator/evidence.py` (dogfood-58 ruling 7)
// give it: outputs in the forms that ci-check.sh and ci_mutants.py print,
// the JSON that `tl status` and `tl next --json` print, with the tagged
// options with and without `_id`, and an evidence file. The script runs
// against the stand-in `tl` (stand-ins/tl.py), which records every call.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { runScript, type Scratch, writeJson } from "./stand-ins.ts"

/** The session's current tree. */
export const current = "a".repeat(40)

/** Another tree. */
export const other = "b".repeat(40)

/** The commit each script names. */
const commit = "c".repeat(40)

/** A run's URL, as the scripts print it. */
export const runUrl =
  "https://github.com/Ethan826/tarlatan/actions/runs/53055361364"

/** The `tree` line of ci-check.sh. */
export const checkTree = (tree: string, workflow = "check-parallel.yml") =>
  `tree ${tree} commit ${commit} branch ci/t1 workflow ${workflow}`

/** The `tree` line of ci_mutants.py. */
export const mutantTree = (tree: string) =>
  `tree ${tree} commit ${commit} branch ci/m1`

/** The `run` line of either script. */
export const runLine = (url: string = runUrl) => `run ${url}`

/** A `RESULT` line of a finished run. */
export const result = (conclusion: string) => `RESULT completed ${conclusion}`

/** The line of a successful run. */
export const success = result("success")

/**
 * The control's line, as runner.py prints it: three spaces after `ok`.
 */
export const control = "MUTANT ok   control SURVIVED"

/** A fault's line, as runner.py prints it: the test file without folder. */
export const killed = "MUTANT ok   m1 KILLED a.test.ts"

/** Lines as a file's text, each ended by a line feed. */
export const fileOf = (lines: ReadonlyArray<string>) =>
  lines.map((line) => `${line}\n`).join("")

/** An output of ci-check.sh about `tree` that ended with `conclusion`. */
export const checkRun = (tree: string, conclusion: string) =>
  fileOf([
    checkTree(tree),
    runLine(),
    "stopped duplicate run 53055361365",
    result(conclusion),
  ])

/** An output of ci_mutants.py about `tree` with the control and a fault. */
export const mutantRun = (tree: string, conclusion = "success") =>
  fileOf([mutantTree(tree), runLine(), control, killed, result(conclusion)])

/** ASCII `text` with the byte 0xff in place of each `~`. */
export const withByte = (text: string): Uint8Array =>
  Uint8Array.from(Array.from(text, (char) => byteOf(char)))

/** One character's byte; `~` stands for a byte that is not UTF-8. */
const byteOf = (char: string) => (char === "~" ? 0xff : char.charCodeAt(0))

/** A tagged option as `tl` prints it, with the key `_id` or without. */
export const option = (value: string | undefined, withId = false) => ({
  ...(withId ? { _id: "Option" } : {}),
  ...(value === undefined ? { _tag: "None" } : { _tag: "Some", value }),
})

/** What `tl status` prints for an open session with `currentTree`. */
export const statusJson = (currentTree: unknown) =>
  JSON.stringify({
    report: {
      state: { _tag: "AwaitingHandoff", session: { currentTree } },
    },
  })

/** What `tl next --json` prints with `gateOwed`. */
export const nextJson = (gateOwed: unknown) =>
  JSON.stringify({ _tag: "NextSummary", gateOwed, lines: [] })

/** One answer of the stand-in `tl`. */
export interface Answer {
  readonly stdout?: string
  readonly stderr?: string
  readonly exit?: number
  readonly tree?: string
}

/** The stand-in's answers, by the call's first argument. */
export type Answers = Readonly<Record<string, Answer>>

/**
 * Answers for an open session on the current tree, with the gate review
 * owed to Codex when `gate`: a waiver of the current tree, and a review and
 * a close that exit 0.
 */
export const answers = (gate: boolean): Answers => ({
  status: { stdout: statusJson(option(current)) },
  next: { stdout: nextJson(option(gate ? Clients.Codex : undefined)) },
  check: { tree: current },
})

/** An entry of `required`. */
export const entry = (
  name: string,
  output: string,
  lines: ReadonlyArray<string>,
) => ({ name, output, lines })

/** Evidence with the full checks in `check.out` and one mutant run. */
export const goodEvidence = {
  check: "check.out",
  required: [entry("m1", "m1.out", [success, control, killed])],
}

/** The outputs of {@link goodEvidence}, both about the current tree. */
export const goodOutputs: Outputs = {
  "check.out": checkRun(current, "success"),
  "m1.out": mutantRun(current),
}

/** Output files by their name in the scratch directory. */
export type Outputs = Readonly<Record<string, string | Uint8Array>>

/**
 * One run of evidence.py: the evidence file as JSON, or as `rawEvidence`'s
 * text when that is given, its outputs, the stand-in's answers, and names
 * added to the script's environment.
 * `path` is the evidence file's path from the scratch directory as the
 * script is given it, `evidence.json` when it is left out.
 */
export interface Setup {
  readonly evidence: unknown
  readonly rawEvidence?: string
  readonly outputs: Outputs
  readonly tl: Answers
  readonly path?: string
  readonly env?: Readonly<Record<string, string>>
}

/** The commands of `tl` that write. */
const writing = ["check", "review", "session"]

/**
 * evidence.py's `command` over `setup` in `scratch`: its run, every call
 * of the stand-in `tl` so far, and those of them that write.
 */
export const evidenceRun = (
  scratch: Scratch,
  command: string,
  setup: Setup,
) => {
  for (const [name, data] of Object.entries(setup.outputs))
    writeFileSync(`${scratch.dir}/${name}`, data)
  evidenceWritten(`${scratch.dir}/evidence.json`, setup)
  writeJson(`${scratch.state}/tl.json`, setup.tl)
  const run = runScript(
    scratch,
    "evidence.py",
    [
      command,
      "--tl",
      `${scratch.dir}/bin/tl`,
      `${scratch.dir}/${setup.path ?? "evidence.json"}`,
    ],
    setup.env ?? {},
  )
  const calls = callsIn(`${scratch.state}/tl-calls.jsonl`)
  return { run, calls, writes: calls.filter(isWrite) }
}

/** Writes the evidence file, raw or as JSON. */
const evidenceWritten = (path: string, setup: Setup) => {
  if (setup.rawEvidence === undefined) writeJson(path, setup.evidence)
  else writeFileSync(path, setup.rawEvidence)
}

/** Whether a call writes to the log. */
const isWrite = (call: ReadonlyArray<string>) => writing.includes(call[0] ?? "")

/** One recorded call: its arguments. */
const CallLine = Schema.fromJsonString(Schema.Array(Schema.String))

/** The recorded calls in `path`; an unreadable line is an empty call. */
const callsIn = (path: string): ReadonlyArray<ReadonlyArray<string>> =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map(callOf)
    : []

/** One recorded call's arguments; none for a line that is no call. */
const callOf = (line: string): ReadonlyArray<string> =>
  Option.getOrElse(Schema.decodeUnknownOption(CallLine)(line), () => [])

/** The call `check waive --note <note>`. */
export const waive = (note: string) => ["check", "waive", "--note", note]

/** The note of a run that passed. */
export const passedNote = (tree: string, url: string = runUrl) =>
  `GitHub's full checks passed on tree ${tree}: ${url}`

/** The note of a finished run that did not pass. */
export const failedNote = (tree: string, line: string, url = runUrl) =>
  `GitHub's full checks did not pass on tree ${tree} (${line}): ${url}`

/** The call of the review that the script launches. */
export const reviewCall = ["review", "--waive", "--attest"]

/** The call of the close that the script launches. */
export const closeCall = ["session", "close", "--finished", "--attest"]
