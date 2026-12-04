// A fake `StartClient` for the Program tests (plan "Slice A1", fake
// clients): it never starts a process. It records each launch it is
// given, writes the scripted output to the launch's raw file, as the
// real starter would, and returns the scripted lines and exit. A Codex
// script's final message goes to the file its argv names after
// `--output-last-message`, as Codex would write it, and its rollouts go
// under the launch's `CODEX_HOME/sessions` (dogfood-9). The scenarios beside
// it supply recorded-shape stream-json and `--json` events. A test may
// queue a script per launch; the first in the queue plays next, and the
// fake's own script plays when the queue is empty.
import {
  Array as Arr,
  Effect,
  MutableRef,
  Option,
  Result,
  Stream,
} from "effect"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import type { ClientExit, StdoutLine } from "../../../src/domain/process.ts"
import type {
  ClientLaunch,
  StartClient,
} from "../../../src/runtime/client-launch.ts"

/** What a scripted client prints and how its leader ends. */
export interface ClientScript {
  readonly lines: ReadonlyArray<string>
  readonly exit: ClientExit
  /**
   * The final message a Codex client writes to its `--output-last-message`
   * file.
   */
  readonly lastMessage?: string
  /**
   * What the client does in its working directory while it runs, such as an
   * edit.
   */
  readonly alongside?: (launch: ClientLaunch) => void
  /**
   * The thread ids whose rollout a Codex client writes under its launch's
   * `CODEX_HOME/sessions/<year>/<month>/<day>/`, as Codex 0.170.0 does
   * (dogfood-9); none when the launch has no `CODEX_HOME`.
   */
  readonly rollouts?: ReadonlyArray<string>
}

/**
 * The date directories the fake writes rollouts under, as Codex names them in
 * local time.
 */
export const rolloutDateDirectories = ["2026", "11", "29"] as const

/**
 * The rollout file name Codex gives thread `threadId`:
 * `rollout-<local time>-<thread id>.jsonl`.
 */
export const rolloutName = (threadId: string) =>
  `rollout-2026-11-29T10-23-45-${threadId}.jsonl`

/**
 * The rollout text the fake writes for thread `threadId`: one session line
 * naming it.
 */
export const rolloutText = (threadId: string) =>
  `{"type":"session_meta","payload":{"id":"${threadId}",` +
  `"model":"gpt-6.2-sol","reasoning_effort":"medium"}}\n`

/**
 * Writes thread `threadId`'s rollout under the sessions directory of
 * `codexHome`, making the date directories.
 */
export const writeRollout = (codexHome: string, threadId: string) => {
  const directory = Arr.reduce(
    Arr.prepend(rolloutDateDirectories, "sessions"),
    codexHome,
    madeDirectory,
  )
  const path = `${directory}/${rolloutName(threadId)}`
  writeFileSync(path, rolloutText(threadId))
  return path
}

/** The directory `name` under `parent`, made when it is not there yet. */
const madeDirectory = (parent: string, name: string) => {
  const directory = `${parent}/${name}`
  if (!existsSync(directory)) mkdirSync(directory)
  return directory
}

/** The flag after which Codex's argv names its final-message file. */
const lastMessageFlag = "--output-last-message"

/** The pid and group the fake reports for every launch. */
export const fakePid = 4242

/** The start time the fake reports for its leader. */
export const fakeStartedAt = "Wed Nov 19 10:23:45 2026"

/** A fake starter and the launches it was given, in order. */
export interface FakeClient {
  readonly start: StartClient
  readonly launches: Array<ClientLaunch>
  /**
   * Queues `scripts` after those already queued, in order; each plays at one
   * launch.
   */
  readonly enqueue: (...scripts: ReadonlyArray<ClientScript>) => void
  /** Drops every queued script, so the fake's own script plays next. */
  readonly clearQueue: () => void
  /** The number of scripts still queued. */
  readonly queued: () => number
}

/** A fake starter that plays `script` for every launch. */
export const fakeClient = (script: ClientScript): FakeClient => {
  const launches: Array<ClientLaunch> = []
  const queue = MutableRef.make<ReadonlyArray<ClientScript>>([])
  const start: StartClient = (launch) =>
    Effect.sync(() => {
      const playing = Option.getOrElse(
        Arr.head(MutableRef.get(queue)),
        () => script,
      )
      MutableRef.update(queue, Arr.drop(1))
      launches.push(launch)
      writeFileSync(
        launch.rawPath,
        playing.lines.map((line) => `${line}\n`).join(""),
      )
      writeLastMessage(launch, playing)
      writeRollouts(launch, playing)
      playing.alongside?.(launch)
      return {
        pid: fakePid,
        pgid: fakePid,
        leaderStartedAt: Option.some(fakeStartedAt),
        lines: Stream.fromIterable(playing.lines.map(asStdoutLine)),
        exit: Effect.succeed(playing.exit),
      }
    })
  const enqueue = (...scripts: ReadonlyArray<ClientScript>) => {
    MutableRef.update(queue, Arr.appendAll(scripts))
  }
  const clearQueue = () => {
    MutableRef.set(queue, [])
  }
  const queued = () => Arr.length(MutableRef.get(queue))
  return { start, launches, enqueue, clearQueue, queued }
}

/**
 * Writes a script's final message where the launch's argv says, if it has one.
 */
const writeLastMessage = (launch: ClientLaunch, script: ClientScript) => {
  const index = launch.argv.indexOf(lastMessageFlag)
  const path = launch.argv[index + 1]
  if (script.lastMessage !== undefined && index >= 0 && path !== undefined)
    writeFileSync(path, script.lastMessage)
}

/**
 * Writes a script's rollouts under the launch's `CODEX_HOME`, if it has one.
 */
const writeRollouts = (launch: ClientLaunch, script: ClientScript) => {
  const codexHome = launch.env.CODEX_HOME
  if (codexHome !== undefined)
    Arr.forEach(script.rollouts ?? [], (threadId) =>
      writeRollout(codexHome, threadId),
    )
}

/**
 * A scripted line as the starter streams it: text, since the script holds only
 * text.
 */
const asStdoutLine = (line: string): StdoutLine => Result.succeed(line)

/** A leader that exited with `code`. */
export const exitedWith = (code: number): ClientExit => ({
  code: Option.some(code),
  signal: Option.none(),
})

/** A leader ended by `signal`. */
export const killedBy = (signal: string): ClientExit => ({
  code: Option.none(),
  signal: Option.some(signal),
})
