// The holder of a `tl-test` run (design, "The runner, `tl-test`", step 4;
// A1, C14; dogfood-10 ruling 5), run by Node as
// `node test-holder.ts`. `tl-test` starts it as a new session, so its pid
// is the group's id, with an empty environment, stdin from /dev/null, the
// output file as stdout and stderr, and fd 3 to `tl-test`. It ignores
// SIGTERM and every other catchable signal that would end or stop it
// (review finding F1 of correction 2) but the fault signals SIGSEGV,
// SIGBUS, SIGFPE and SIGILL, which keep their default (the owner's ruling
// R4(c)), so the group id stays its pid until SIGKILL or a fault signal,
// the stated blind spots. It reads one
// request from fd 3, starts the command inside its own group (not a new
// one) with the output file as stdout and stderr and stdin from
// /dev/null, and reports over fd 3 exactly one of: started, ended, could
// not start. When fd 3 closes, for any reason, `tl-test`'s death by
// SIGKILL included, it kills its group with SIGKILL. It runs no Effect:
// plain callbacks only, since only the two entries may run one.
import {
  Array as Arr,
  MutableRef,
  Option,
  Predicate,
  Result,
  Schema,
  String as Str,
} from "effect"
import { type GroupChild, spawn } from "node:child_process"
import { constants, openSync } from "node:fs"
import { Socket } from "node:net"
import {
  CommandExited,
  CommandSignaled,
  CommandStarted,
  CommandUnstarted,
  type HolderReport,
  HolderReportJson,
  type HolderRequest,
  HolderRequestJson,
} from "../domain/test-holder.ts"
import { holderIgnoredSignals } from "./test-events.ts"
import { killGroup } from "./test-group.ts"

/** The channel to `tl-test`: the holder's fd 3. */
const channelDescriptor = 3

/** The holder's own stdout, the output file, which the command inherits. */
const outputDescriptor = 1

/** The holder's own stderr, the output file too. */
const errorDescriptor = 2

/**
 * The device the command's fd 3 is opened on, in place of the holder's channel
 * (ruling R5).
 */
const nullDevice = "/dev/null"

/** The holder's exit status if it is still running after killing its group. */
const failedExit = 1

/** The reason reported when a thrown value carries no message. */
const unknownReason = "unknown error"

/** What has arrived of the request so far, before its line break. */
const pending = MutableRef.make(Str.empty)

/** Whether the request has been read, so a second line is ignored. */
const requested = MutableRef.make(false)

/**
 * Ignores a signal: the holder leaves only by SIGKILL, so its pid stays
 * the group's id (ruling 5) and it stays to kill its group when fd 3
 * closes, whatever the command sends its own group (review finding F1 of
 * correction 2).
 */
const ignoreSignal = (): void => undefined

/** Installs {@link ignoreSignal} for one signal. */
const ignore = (signal: HolderIgnoredSignal): void => {
  process.on(signal, ignoreSignal)
}

/**
 * Kills the holder's whole group, the holder included, through the guard (C14).
 */
const killOwnGroup = (): void => {
  killGroup(process.pid, process.pid, "SIGKILL")
  process.exit(failedExit)
}

/**
 * Sends one report to `tl-test` as a line of JSON; a report that cannot be
 * encoded is dropped.
 */
const report = (channel: Socket, sent: HolderReport): void => {
  const line = Schema.encodeResult(HolderReportJson)(sent)
  if (Result.isSuccess(line)) channel.write(`${line.success}\n`)
}

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason

/**
 * The report for the command's end: its exit status, or the signal that ended
 * it.
 */
const endReport = (code: number | null, signal: string | null): HolderReport =>
  Option.match(Option.fromNullishOr(code), {
    onSome: (exited) => new CommandExited({ code: exited }),
    onNone: () =>
      new CommandSignaled({
        signal: Option.getOrElse(Option.fromNullishOr(signal), () => "unknown"),
      }),
  })

/**
 * Starts the command in the holder's own group with the output file as
 * stdout and stderr, and /dev/null as its fd 3. The holder's fd 3, the
 * channel to `tl-test`, is inherited and not close-on-exec, and on Linux
 * Node's `"ignore"` leaves a descriptor above 2 as the child inherited it;
 * so the command's fd 3 is set to /dev/null explicitly, and a command
 * cannot forge or read the holder's reports (the coordinator's ruling R5;
 * review 3, F4). The /dev/null descriptor stays open in the holder, which
 * Node opened close-on-exec. Node's `spawn` throws at once, before any
 * listener could hear it, on such argv as an empty program or a word
 * holding a NUL; that is reported as could not start, as is a /dev/null
 * that cannot be opened (ruling 13, review finding F4).
 */
const startCommand = (channel: Socket, request: HolderRequest): void => {
  const started = Result.flatMap(
    Result.try(() => openSync(nullDevice, constants.O_RDWR)),
    (nullDescriptor) =>
      Result.try(() =>
        spawn(Arr.headNonEmpty(request.argv), Arr.tailNonEmpty(request.argv), {
          cwd: request.cwd,
          env: request.env,
          stdio: ["ignore", outputDescriptor, errorDescriptor, nullDescriptor],
        }),
      ),
  )
  Result.match(started, {
    onFailure: (cause) => {
      report(channel, new CommandUnstarted({ reason: reasonOf(cause) }))
    },
    onSuccess: (command) => {
      watchCommand(channel, command)
    },
  })
}

/** Reports the command's start, its failure to start, and its end. */
const watchCommand = (channel: Socket, command: GroupChild): void => {
  command.on("spawn", () => {
    report(
      channel,
      new CommandStarted({
        pid: Option.getOrElse(Option.fromNullishOr(command.pid), () => 0),
      }),
    )
  })
  command.on("error", (error) => {
    report(channel, new CommandUnstarted({ reason: error.message }))
  })
  command.on("exit", (code, signal) => {
    report(channel, endReport(code, signal))
  })
}

/**
 * Acts on the first complete line from `tl-test`: the request, or a
 * could-not-start report.
 */
const onRequestLine = (channel: Socket, line: string): void => {
  MutableRef.set(requested, true)
  const request = Schema.decodeUnknownResult(HolderRequestJson)(line)
  if (Result.isSuccess(request)) startCommand(channel, request.success)
  else
    report(
      channel,
      new CommandUnstarted({
        reason: "the request from tl-test could not be read",
      }),
    )
}

/** Gathers text from fd 3 until the request's line break. */
const onData =
  (channel: Socket) =>
  (chunk: string): void => {
    if (MutableRef.get(requested)) return
    const parts = Str.split(`${MutableRef.get(pending)}${chunk}`, "\n")
    MutableRef.set(pending, Arr.lastNonEmpty(parts))
    const line = Arr.head(Arr.initNonEmpty(parts))
    if (Option.isSome(line)) onRequestLine(channel, line.value)
  }

// The statements from here run as the module loads, in this order: the
// signals are ignored before the channel opens, so `channel` stays here.
Arr.forEach(holderIgnoredSignals, ignore)
const channel = new Socket({
  fd: channelDescriptor,
  readable: true,
  writable: true,
})
channel.setEncoding("utf8")
channel.on("data", onData(channel))
channel.on("error", killOwnGroup)
channel.on("close", killOwnGroup)
