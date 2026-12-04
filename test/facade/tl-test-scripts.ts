// Test helper for the `tl-test` end-to-end tests (dogfood-10): the pieces
// of the fixtures' test files, small `.mjs` scripts that `node` runs as the
// command, and the heartbeats their processes leave. A process a fixture
// leaves behind appends a timestamp to a heartbeat file every 100 ms and
// ends on its own after `lingerMillis`, so a broken `tl-test` leaves
// nothing running for long. Split from tl-test-harness.ts (review
// finding F11), which re-exports every name here.
import { Duration, Effect } from "effect"
import { existsSync, readFileSync } from "node:fs"

/** How long a process a fixture leaves behind lives at most, in milliseconds.
 * */
export const lingerMillis = 30_000

/** The number of beats in a heartbeat file: one line per beat, 0 when there is
 * no file. */
export const beats = (path: string): number =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line !== "").length
    : 0

/** The beats' timestamps, in milliseconds since the epoch. */
export const beatTimes = (path: string): ReadonlyArray<number> =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map(Number)
    : []

/**
 * The beats in a heartbeat file now and again after `settleMillis`: equal
 * and positive when the process that wrote them is dead.
 */
export const beatsAcross = (path: string, settleMillis = 700) =>
  Effect.gen(function* () {
    const before = beats(path)
    yield* Effect.sleep(Duration.millis(settleMillis))
    return { before, after: beats(path) }
  })

/**
 * The source of a CommonJS script for `node -e` that appends the time to
 * `file` every 100 ms and ends on its own after {@link lingerMillis}.
 */
export const heartbeatSource = (file: string) =>
  `const fs = require("node:fs");` +
  `setInterval(() => fs.appendFileSync(${JSON.stringify(file)}, Date.now() + ` +
  `"\\n"), 100);` +
  `setTimeout(() => process.exit(0), ${String(lingerMillis)});`

/** {@link heartbeatSource} for a process that ignores SIGTERM, so only SIGKILL
 * stops it. */
export const stubbornHeartbeatSource = (file: string) =>
  `process.on("SIGTERM", () => {});${heartbeatSource(file)}`

/**
 * A test file's source: `body` after the imports every fixture script may
 * use, `fs`'s `writeFileSync` and `appendFileSync` and `spawn`.
 */
export const scriptOf = (body: string) =>
  `import { appendFileSync, writeFileSync } from "node:fs";\n` +
  `import { spawn } from "node:child_process";\n` +
  body

/** A statement that writes the marker `file` (a JSON string literal of the
 * path). */
export const mark = (file: string) =>
  `writeFileSync(${JSON.stringify(file)}, String(Date.now()));`

/** A statement that starts a process running `source` in this process's group,
 * stdout inherited. */
const leaveProcess = (source: string) =>
  `spawn(process.execPath, ["-e", ${JSON.stringify(source)}], ` +
  `{ stdio: ["ignore", "inherit", "inherit"] }).unref();`

/** A statement that starts a heartbeat writing to `file` in this process's
 * group, stdout inherited. */
export const leaveHeartbeat = (file: string) =>
  leaveProcess(heartbeatSource(file))

/** {@link leaveHeartbeat} for a heartbeat that ignores SIGTERM. */
export const leaveStubbornHeartbeat = (file: string) =>
  leaveProcess(stubbornHeartbeatSource(file))

/** A statement that keeps the script alive: a timer that ends it after
 * {@link lingerMillis}. */
export const hang =
  `setTimeout(() => process.exit(0), ` + `${String(lingerMillis)});`

/** A statement that beats into `file` from the script itself, every 100 ms. */
export const beatHere = (file: string) =>
  `setInterval(() => appendFileSync(${JSON.stringify(file)}, Date.now() + ` +
  `"\\n"), 100);`

/**
 * Catchable signals a command may send its own group to end the holder
 * (review finding F1 of correction 2), each one whose default action
 * would end or stop a Node process.
 */
export const groupSignals = [
  "SIGHUP",
  "SIGINT",
  "SIGQUIT",
  "SIGUSR1",
  "SIGUSR2",
  "SIGALRM",
  "SIGTERM",
  "SIGTSTP",
  "SIGXCPU",
  "SIGVTALRM",
  "SIGPROF",
]

/** A statement that makes this process ignore each of {@link groupSignals}. */
const ignoreGroupSignals =
  `for (const signal of ` +
  `${JSON.stringify(groupSignals)}) process.on(signal, () => {});`

/** {@link leaveHeartbeat} for a heartbeat that ignores every one of
 * {@link groupSignals}, so only SIGKILL stops it. */
export const leaveDeafHeartbeat = (file: string) =>
  leaveProcess(`${ignoreGroupSignals}${heartbeatSource(file)}`)

/**
 * Statements that ignore {@link groupSignals}, wait for the heartbeat
 * `beat` to have beaten, send each signal to this process's own group,
 * write the marker `sent`, and exit 0 half a second later. As in
 * {@link killOwnGroupByParent}, the group is named by the parent's pid,
 * so only a group the holder leads is signaled; if there is none, the
 * script exits 7.
 */
export const signalOwnGroupByParent = (beat: string, sent: string) =>
  `import { existsSync } from "node:fs";\n` +
  `${ignoreGroupSignals}\n` +
  `const ready = setInterval(() => {\n` +
  `  if (!existsSync(${JSON.stringify(beat)})) return;\n` +
  `  clearInterval(ready);\n` +
  `  try { for (const signal of ${JSON.stringify(groupSignals)}) ` +
  `process.kill(-process.ppid, signal); }\n` +
  `  catch { process.exit(7); }\n` +
  `  ${mark(sent)}\n` +
  `  setTimeout(() => process.exit(0), 500);\n` +
  `}, 50);\n`

/**
 * The fault signal a command sends its own group to kill the holder
 * (R4(c)): SIGFPE, since SIGSEGV can stall in macOS's crash reporter
 * (task step 3), and Node installs handlers of its own for SIGSEGV and,
 * on macOS, SIGBUS (WebAssembly's trap handler), which SIGFPE has none of.
 */
export const faultSignal = "SIGFPE"

/**
 * Statements that ignore {@link faultSignal} in this process, send it to
 * this process's own group, named by the parent's pid as in
 * {@link killOwnGroupByParent} (exit 7 when there is no such group), and
 * exit 0 two seconds later, so the command outlives the holder it killed
 * only briefly and leaves nothing behind.
 */
export const faultOwnGroupByParent =
  `process.on(${JSON.stringify(faultSignal)}, () => {});\n` +
  `try { process.kill(-process.ppid, ${JSON.stringify(faultSignal)}); } ` +
  `catch { process.exit(7); }\n` +
  `setTimeout(() => process.exit(0), 2000);`

/**
 * Statements that kill this process's own group with SIGKILL, isolated
 * from the test harness whatever `tl-test` does (review finding F6): the
 * group is named by the parent's pid, so it is signaled only when the
 * parent, the holder, leads a group of its own. If the holder were not a
 * group leader, no group would have that id, nothing would be signaled,
 * and the script exits 7, which fails the test's assertion instead of
 * reaching the harness's group.
 */
export const killOwnGroupByParent =
  `try { process.kill(-process.ppid, "SIGKILL"); } catch { process.exit(7); ` +
  `}\n` +
  `setInterval(() => {}, 1000);`
