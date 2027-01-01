// How the tests of the mutant scripts (dogfood-57 ruling 7, facts 8 to 10)
// and of evidence.py (dogfood-58 ruling 7) run them: in a temporary
// directory, with stand-ins for `bun`, `git`, `gh` and `tl`
// (stand-ins/*.py) first on PATH, each a shell wrapper that starts the
// stand-in with python3. The stand-ins give prepared answers and record each
// call in the directory's `state`, so a test reads what the script asked
// for. Nothing uses the network or starts a hosted run; the scripts start
// with python3, as test/lint/lost-comments.test.ts starts its own.
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { Effect, Option, Schema } from "effect"

// vitest runs from the repository root; no @types/node is installed.
declare const process: {
  cwd: () => string
  env: Readonly<Record<string, string | undefined>>
}

/** The repository root, where vitest runs. */
const root = process.cwd()

/** The mode of an executable wrapper. */
const executable = 0o755

/** The stand-ins, by the command each answers for. */
const standIns = ["bun", "git", "gh", "tl"]

/** Each script starts one python3 and a few stand-ins on small files. */
export const scriptMillis = 30_000

/**
 * The most bytes of a script's output that {@link runScript} collects.
 * Node's default is 1 MiB, and a script that prints more is killed.
 */
const outputBytes = 16 * 1024 * 1024

/** A temporary directory with the stand-ins and an empty state. */
export interface Scratch {
  readonly dir: string
  readonly state: string
}

/** Runs `use` in a fresh temporary directory, removed afterwards. */
export const withScratch = (use: (scratch: Scratch) => void) =>
  Effect.acquireUseRelease(Effect.sync(scratchMade), usedBy(use), removed)

/** `use` run on the temporary directory, as an effect. */
const usedBy =
  (use: (scratch: Scratch) => void) =>
  (scratch: Scratch): Effect.Effect<void> =>
    Effect.sync(() => {
      use(scratch)
    })

/** The temporary directory removed, as an effect. */
const removed = (scratch: Scratch): Effect.Effect<void> =>
  Effect.sync(() => {
    scratchRemoved(scratch)
  })

/** A fresh temporary directory with the stand-ins' wrappers. */
const scratchMade = (): Scratch => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-mutants-`)
  mkdirSync(`${dir}/bin`)
  mkdirSync(`${dir}/state`)
  for (const name of standIns) wrapperIn(dir, name)
  return { dir, state: `${dir}/state` }
}

/** Removes the temporary directory. */
const scratchRemoved = (scratch: Scratch): void => {
  rmSync(scratch.dir, { recursive: true, force: true })
}

/** Writes the wrapper that starts stand-in `name`. */
const wrapperIn = (dir: string, name: string) => {
  const path = `${dir}/bin/${name}`
  const script = `${root}/test/tools/stand-ins/${name}.py`
  writeFileSync(path, `#!/bin/sh\nexec python3 '${script}' "$@"\n`)
  chmodSync(path, executable)
}

/** What a script run left: its exit status and its output. */
export interface ScriptRun {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
}

/**
 * `tools/coordinator/<script>` started with python3 and `args`, the
 * stand-ins first on PATH, and `env` added to the environment.
 */
export const runScript = (
  scratch: Scratch,
  script: string,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string>>,
): ScriptRun => {
  const run = spawnSync(
    "python3",
    [`${root}/tools/coordinator/${script}`, ...args],
    {
      cwd: root,
      encoding: "utf8",
      timeout: scriptMillis,
      maxBuffer: outputBytes,
      env: {
        ...inherited(),
        PATH: `${scratch.dir}/bin:${process.env.PATH ?? ""}`,
        STAND_IN_STATE: scratch.state,
        ...env,
      },
    },
  )
  return { status: run.status, stdout: run.stdout, stderr: run.stderr }
}

/** The test's own environment, its unset names left out. */
const inherited = (): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(process.env).flatMap(setEntry))

/** An environment entry, when its name is set. */
const setEntry = ([name, value]: readonly [string, string | undefined]) =>
  value === undefined ? [] : [[name, value] as const]

/** Writes `value` as JSON to `path`. */
export const writeJson = (path: string, value: unknown) => {
  writeFileSync(path, JSON.stringify(value))
}

/** One call a stand-in recorded as a JSON line: its arguments. */
const CallLine = Schema.fromJsonString(Schema.Array(Schema.String))

/**
 * The first argument of each call recorded in `path`, the command; none
 * when no call was recorded, and an empty one for a line that is no call.
 */
export const commandsIn = (path: string): ReadonlyArray<string> =>
  linesOf(path).map(commandOf)

/** The command of one recorded call. */
const commandOf = (line: string): string =>
  Option.getOrElse(Option.flatMap(decodedCall(line), firstOf), () => "")

/** A recorded call's arguments, when the line is one. */
const decodedCall = Schema.decodeUnknownOption(CallLine)

/** The first of `args`, if any. */
const firstOf = (args: ReadonlyArray<string>): Option.Option<string> =>
  Option.fromUndefinedOr(args[0])

/** The lines of `path` that hold text; none when it is absent. */
const linesOf = (path: string): ReadonlyArray<string> => {
  if (!existsSync(path)) return []
  const lines = readFileSync(path, "utf8").split("\n")
  return lines.filter((line) => line.length > 0)
}

/** One call of the stand-in `bun`: its arguments and the files it saw. */
const BunCall = Schema.fromJsonString(
  Schema.Struct({
    args: Schema.Array(Schema.String),
    files: Schema.Record(Schema.String, Schema.String),
  }),
)

/**
 * The files each call of the stand-in `bun` found, by path, as
 * hexadecimal, in the order of the calls; an unreadable record is empty.
 */
export const filesSeen = (state: string) => {
  const callsDir = `${state}/calls`
  const names = readdirSync(callsDir).sort()
  const texts = names.map((name) => readFileSync(`${callsDir}/${name}`, "utf8"))
  return texts.map(filesOfCall)
}

/** The files one recorded call found. */
const filesOfCall = (text: string): Readonly<Record<string, string>> =>
  Option.match(Schema.decodeUnknownOption(BunCall)(text), {
    onNone: () => ({}),
    onSome: (call) => call.files,
  })

/**
 * The hexadecimal of ASCII `text`'s bytes, as the stand-in records them;
 * every subject the tests write is ASCII, CR and LF included.
 */
export const hexOf = (text: string): string =>
  Array.from(text, (char) => byteHex(char.charCodeAt(0))).join("")

/** The hexadecimal of the bytes of the file at `path`. */
export const fileHex = (path: string): string =>
  Array.from(readFileSync(path), byteHex).join("")

/** One byte as two hexadecimal digits. */
const byteHex = (byte: number): string => byte.toString(16).padStart(2, "0")
