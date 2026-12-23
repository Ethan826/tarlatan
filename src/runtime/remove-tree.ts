// Removing a launch's temporary directory once the step has settled
// (design 2026-11-30-agent-run-tests-design.md, "Removing the temporary
// directory", A8; dogfood-11 ruling 8; owner, 2026-11-30). An escaped
// process may still write there and swap a directory for a link
// mid-removal (the `remove_dir_all` race, CVE-2022-21658). macOS
// `/bin/rm -rf` follows such a link (reproduced by the task reviewer and
// the coordinator), so it is not used. Python's `shutil.rmtree` removes
// with directory-relative, no-follow calls where the platform allows, and
// says so in `shutil.rmtree.avoids_symlink_attacks`; the program below
// removes only when that is true, and otherwise removes nothing and exits
// with its own code. The caller has already renamed the directory out of
// the sandbox's reach.
//
// The interpreter runs isolated (`-I`: no `PYTHON*` variable, no user site
// directory, no current directory on its path), from `/`, with an empty
// environment, and is never signaled, by tarlatan or by its runtime
// (correction 4, finding F2). It is started with `spawn`, not `execFile`:
// `execFile` keeps an output limit even with no timeout and no kill
// signal, and sends SIGTERM to a child that passes it. Here stdout and
// stderr are piped and drained to their end with no limit; only the first
// {@link diagnosticLimitBytes} bytes of stderr are kept, for the warning
// line, and the rest are read and dropped. The outcome is read once the
// interpreter has exited and both pipes have closed. The child is the
// leader of its own session and process group (`detached`, the form this
// project declares for a piped child), so a terminal's interrupt sent to
// tarlatan's group does not cut a removal short either; the declared
// child type has no `kill`. This is one of the process gate's modules,
// for this one program (test/runtime/git-process-gate.test.ts).
import { Effect, MutableRef, Option, Schema, String as Str } from "effect"
import { type ChildProcess, spawn } from "node:child_process"
import { TextDecoder } from "node:util"

/** The tree was removed. */
export class TreeRemoved extends Schema.TaggedClass<TreeRemoved>()(
  "TreeRemoved",
  {},
) {}

/**
 * The removal did not finish: the interpreter could not start, or `rmtree`
 * failed, for `reason`.
 */
export class TreeRemovalFailed extends Schema.TaggedClass<TreeRemovalFailed>()(
  "TreeRemovalFailed",
  {
    reason: Schema.String,
  },
) {}

/** How one removal ended. */
export type TreeRemoval = TreeRemoved | TreeRemovalSkipped | TreeRemovalFailed

/**
 * Removes the directory tree at an absolute path; never fails, the outcome says
 * how it ended.
 */
export type RemoveTree = (path: string) => Effect.Effect<TreeRemoval>

const treeRemovalSkippedClass = Schema.TaggedClass<TreeRemovalSkipped>()

/**
 * Nothing was removed: the interpreter's `rmtree` does not avoid symlink
 * attacks.
 */
export class TreeRemovalSkipped extends treeRemovalSkippedClass(
  "TreeRemovalSkipped",
  {},
) {}

/** The interpreter production removes with: macOS's own Python 3. */
export const systemPython = "/usr/bin/python3"

/**
 * The exit code the program ends with when it removed nothing for want of the
 * guarantee.
 */
export const removalSkippedExit = 3

/**
 * The most bytes of the interpreter's stderr kept for the warning line,
 * from its start (correction 4, finding F2): the rest is read and dropped,
 * never a reason to stop the interpreter.
 */
export const diagnosticLimitBytes = 4096

/**
 * The program the interpreter runs, with the path as its one argument:
 * exit 3 and remove nothing unless `shutil.rmtree.avoids_symlink_attacks`
 * is true; otherwise remove the tree with `shutil.rmtree`, which refuses a
 * link at the top and never follows one below it.
 */
export const removalProgram = Str.ReducerConcat.combineAll([
  "import shutil, sys\n",
  "if not shutil.rmtree.avoids_symlink_attacks:\n",
  `    sys.exit(${String(removalSkippedExit)})\n`,
  "shutil.rmtree(sys.argv[1])\n",
])

/** The directory the interpreter runs in, which it never reads. */
const rootDirectory = "/"

/** The interpreter's pipes: no input, piped stdout and stderr, both drained. */
const removalStdio = ["ignore", "pipe", "pipe"] as const

/** Any run of whitespace, line breaks included. */
const whitespaceRun = /\s+/g

/**
 * Removes trees with `interpreter`: production passes
 * {@link systemPython}; a test passes a stand-in. Runs
 * `<interpreter> -I -c <program> <path>` with an empty environment,
 * drains its output, and reads its exit once it has exited and its pipes
 * have closed: 0 removed, 3 skipped, anything else failed. A start that
 * fails is a failure at once; the `close` that follows it is ignored.
 * Never signals the interpreter and sets no limit that would (correction
 * 4, finding F2).
 */
export const removeTreeWith =
  (interpreter: string): RemoveTree =>
  (path) =>
    Effect.callback<TreeRemoval>((resume) => {
      const diagnostics = MutableRef.make(new Uint8Array(0))
      const child = spawn(interpreter, ["-I", "-c", removalProgram, path], {
        cwd: rootDirectory,
        env: {},
        detached: true,
        stdio: removalStdio,
      })
      drained(child, diagnostics)
      child.on("error", (error) => {
        resume(
          Effect.succeed(
            new TreeRemovalFailed({
              reason: Str.ReducerConcat.combineAll([
                "the interpreter did not start: ",
                oneLine(error.message),
              ]),
            }),
          ),
        )
      })
      child.on("close", (code) => {
        resume(
          Effect.succeed(removalOf(diagnostics, Option.fromNullishOr(code))),
        )
      })
    })

/**
 * Attaches the readers before any output can arrive: stdout is read to
 * its end and dropped, stderr read to its end with its first
 * {@link diagnosticLimitBytes} bytes kept in `diagnostics`.
 */
const drained = (
  child: ChildProcess,
  diagnostics: MutableRef.MutableRef<Uint8Array>,
) => {
  child.stdout.on("data", ignoredChunk)
  child.stderr.on("data", (chunk) => {
    MutableRef.update(diagnostics, keptPrefix(chunk))
  })
}

/** Reads a chunk of stdout and keeps nothing of it. */
const ignoredChunk = (): void => undefined

/**
 * The kept diagnostics with `chunk` appended, cut at
 * {@link diagnosticLimitBytes}.
 */
const keptPrefix =
  (chunk: Uint8Array) =>
  (kept: Uint8Array): Uint8Array =>
    kept.byteLength >= diagnosticLimitBytes
      ? kept
      : joined(kept, chunk.subarray(0, diagnosticLimitBytes - kept.byteLength))

/** Two runs of bytes, one after the other. */
const joined = (first: Uint8Array, second: Uint8Array): Uint8Array => {
  const whole = new Uint8Array(first.byteLength + second.byteLength)
  whole.set(first, 0)
  whole.set(second, first.byteLength)
  return whole
}

/**
 * The outcome of one finished run of the program, from its exit code,
 * none when a signal ended it, and the kept prefix of its stderr.
 */
const removalOf = (
  diagnostics: MutableRef.MutableRef<Uint8Array>,
  code: Option.Option<number>,
): TreeRemoval =>
  Option.match(code, {
    onNone: () =>
      new TreeRemovalFailed({
        reason: `a signal: ${diagnosticsOf(diagnostics)}`,
      }),
    onSome: (exit) =>
      exit === 0
        ? new TreeRemoved()
        : exit === removalSkippedExit
          ? new TreeRemovalSkipped()
          : new TreeRemovalFailed({
              reason: `${String(exit)}: ${diagnosticsOf(diagnostics)}`,
            }),
  })

/**
 * The kept prefix of stderr as text, bytes that are not UTF-8 as U+FFFD, on one
 * line.
 */
const diagnosticsOf = (
  diagnostics: MutableRef.MutableRef<Uint8Array>,
): string =>
  oneLine(
    new TextDecoder("utf-8", { fatal: false, ignoreBOM: true }).decode(
      MutableRef.get(diagnostics),
    ),
  )

/**
 * Text on one line: every run of whitespace (a traceback's line breaks
 * included) made one space, since the warning it becomes is one line
 * (ruling 8; review finding F7).
 */
const oneLine = (text: string): string =>
  Str.trim(Str.replace(whitespaceRun, " ")(text))
