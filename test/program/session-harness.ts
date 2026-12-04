// Test harness for the assisted-session Program tests: a real project
// log, ledger and lock in a temporary directory, real state files, a fake
// client, and wrappers (session-tracing.ts) that record every write in
// one ordered trace and can inject a failure at a chosen write. A
// recorded supervisor worktree and a task file are in place, and so is
// the reviewer's Codex home with a stand-in login (dogfood-9). The
// worktree is made up unless a test asks for a real one; the handoff's
// git work runs real git through a traced process call.
import { Array as Arr, Effect, MutableRef, Option } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir, userInfo } from "node:os"
import { clientAreaOf } from "../../src/features/test-launch.ts"
import { noAttributeAllowance } from "../../src/domain/attributes.ts"
import { Clients } from "../../src/domain/clients.ts"
import { BootId } from "../../src/domain/clock.ts"
import {
  LogPosition,
  type ProjectEvent,
  type ProjectLog,
  type WorktreeCreated,
} from "../../src/domain/events.ts"
import { ProjectId, Revision } from "../../src/domain/ids.ts"
import { keptRefName } from "../../src/domain/kept-snapshots.ts"
import { SnapshotKept } from "../../src/domain/session-events.ts"
import { type SessionId, Sha256 } from "../../src/domain/session.ts"
import {
  type LedgerBusy,
  type LedgerError,
  type LedgerRow,
  type LedgerSnapshot,
  type LedgerStore,
  ReadingRow,
} from "../../src/domain/ledger.ts"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { defaultPolicy } from "../../src/domain/policy.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import { allocationsInFallback } from "../../src/features/admission.ts"
import { ownerOnly } from "../../src/features/counting.ts"
import { publishClaudeProfileWith } from "../../src/program/claude-profile.ts"
import {
  codexHomePaths,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"
import { type WalkFiles, walkFiles } from "../../src/runtime/file-walk.ts"
import { inspectPath } from "../../src/runtime/file-presence.ts"
import { defaultTaskReviewSetting } from "../../src/domain/task-rulings.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { handoffGitWith } from "../../src/program/handoff-git.ts"
import {
  type SessionContext,
  WorktreeUnready,
} from "../../src/program/session-context.ts"
import {
  type KeepRequest,
  type ListKeptRefs,
  listKeptRefsWith,
  type SnapshotKeeper,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import {
  type Restorer,
  restorerWith,
  type RestoreTarget,
} from "../../src/program/restore.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import {
  Restored,
  type RestoreRefused,
  type RestoreResult,
} from "../../src/domain/restore.ts"
import type { GitInvocation } from "../../src/runtime/git.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { openLedgerReader } from "../../src/runtime/state-read.ts"
import { stateFiles } from "../../src/runtime/state-files.ts"
import { readVersionWith } from "../../src/runtime/client-version.ts"
import { removeTreeWith, systemPython } from "../../src/runtime/remove-tree.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  type ClientScript,
  type FakeClient,
  fakeClient,
} from "../fixtures/clients/fake-client.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import {
  type Injections,
  noInjections,
  type TraceEntry,
  tracedFiles,
  tracedGit,
  tracedLedger,
  tracedLog,
} from "./session-tracing.ts"
import { madeUpHead, madeUpWorktree, realWorktree } from "./session-worktree.ts"

/** This checkout's root, the running tarlatan's own, which holds `src/facade/tl-test.ts`. */
export const repositoryRoot = realpathSync(`${import.meta.dirname}/../..`)

export const project = ProjectId.make("alpha")
export const head = madeUpHead
export const pins = {
  [Clients.Claude]: "2.1.328 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}
const busyMillis = 50
const boot = BootId.make("boot-a")
const minuteMicros = 60_000_000
export const nowMono = { bootId: boot, micros: 30 * minuteMicros }

export interface Harness {
  readonly context: SessionContext
  readonly dir: string
  readonly taskFile: string
  readonly trace: Array<TraceEntry>
  readonly shown: Array<string>
  /** Every warning line the command gave the owner (dogfood-11 ruling 8), in order. */
  readonly warned: Array<string>
  readonly client: FakeClient
  readonly inject: Injections
  readonly worktree: WorktreeCreated
  /** The worktree's HEAD the check reports, which a session opens at. */
  readonly base: Revision
  /** Every git command the handoff ran, in order. */
  readonly gitCalls: Array<GitInvocation>
  /** Every call the made-up worktree's fake keeper received, in order; empty over a real repository. */
  readonly keeperCalls: Array<KeeperCall>
  /**
   * Over a real repository, every git command the real keeper and the
   * status ref listing ran, in order, apart from `gitCalls`; the same
   * injections apply.
   */
  readonly refGitCalls: Array<GitInvocation>
  /** Every call the made-up worktree's scripted restorer received, in order; empty over a real repository. */
  readonly restorerCalls: ReadonlyArray<RestorerCall>
  /** What the scripted restorer answers; a test sets it before the command. */
  readonly restorerScript: RestorerScript
  /**
   * Every root the review's walk was asked to list, in order (dogfood-9),
   * whichever walk answered.
   */
  readonly walkedRoots: () => ReadonlyArray<string>
  /**
   * The fake walk capability (dogfood-9 owner ruling 8): what answers the
   * review's walk. By default the real walk over the harness's directory,
   * where the fake client writes its rollouts under the launch's
   * `CODEX_HOME`; a test sets `walk` before the command to answer
   * otherwise, a failure included.
   */
  readonly walkScript: WalkScript
  /** The ledger without tracing or injection, for the tests' own reads. */
  readonly rawLedger: LedgerStore
  /** What `status` runs over: the same capabilities, with the stores opened read-only. */
  readonly status: StatusContext
}

export interface HarnessOptions {
  readonly script: ClientScript
  /** Seed readings with room and a monotonic clock, so pacing allows Claude. */
  readonly allowing: boolean
  readonly worktreePasses: boolean
  readonly installed: string
  /** Record a real supervisor worktree of a disposable repository instead of a made-up one. */
  readonly repository: boolean
}

export const defaults: HarnessOptions = {
  script: claudeSuccess,
  allowing: true,
  worktreePasses: true,
  installed: pins[Clients.Claude],
  repository: false,
}

export {
  type Injections,
  type TraceEntry,
  ledgerRows,
  logBatch,
  published,
  started,
} from "./session-tracing.ts"

/**
 * The time budget, in milliseconds, of every test over
 * `withHarness({ repository: true })` (dogfood-6e, owner ruling of
 * 2026-11-27). These tests claim nothing about speed; they run real git
 * one command after another, and under a load average of 75 to 200 four
 * such tests passed vitest's 5,000 ms default.
 *
 * What it bounds, counted from the code: since dogfood-8 the longest test
 * of this kind is kept-snapshots' "keep every attempt's start and end and
 * the open", which makes 236 git starts and no `ps` (the harness's
 * process listing is faked); handoff-refusals' "a third correction is
 * refused", the longest before, now makes 222. Its harness makes the
 * repository and the worktree with 11 (`init`, two `config`, two commits,
 * `add`, `rev-parse`, `worktree add` and three `rev-parse`). A snapshot
 * taken and kept by the keeper is 16: the attribute check of the base (3:
 * `ls-tree`, two `config`; the tree holds no `.gitattributes`, so no
 * `cat-file`), the snapshot (7: `rev-parse --show-object-format`, the
 * preflight's `ls-tree` and `ls-files`, `read-tree`, `add`, `write-tree`,
 * `ls-tree`; the worktree has no subdirectory, so no `check-ignore`), the
 * candidate's attribute check (3), then `symbolic-ref`, `commit-tree`
 * and `update-ref` (the digest of `info/exclude` is a file read). So
 * `session open` makes 16 and `implement` 32 (its start and its end);
 * each review makes the handoff's 14 (the two attribute checks, the
 * snapshot and `diff-tree`), the 3 that keep its snapshot as its start
 * and 16 for its end, 33; each correction 13 + 3 + 16 = 32. Three reviews
 * and two corrections: 11 + 16 + 32 + 3 × 33 + 2 × 32 = 222; the third
 * correction is refused before any git. The kept-snapshots test runs the
 * same commands with a clean third review and no refusal (222), then one
 * `for-each-ref` and a `git log` for each of its 13 refs. Besides those,
 * six fake client launches, which start no process. Idle duration before
 * dogfood-8: 1,384 ms for the 79 starts the longest test made then,
 * measured by the coordinator on 2026-11-28 at a load average of about 3;
 * at most 14,929 ms under load averages of 39 to 145. The 236 starts are
 * not yet measured; in proportion they would take about 45,000 ms under
 * that load. The same value as `endToEndMillis`, the ceiling
 * (production-harness.ts).
 */
export const repositoryHarnessMillis = 60_000

/** A fresh Claude reading at 10 percent with an hour left. */
export const reading = (window: (typeof Windows)[keyof typeof Windows]) =>
  new ReadingRow({
    provider: Clients.Claude,
    window,
    usedPercent: 10,
    resetsAt: Option.some(3_600_000),
    observedAt: 0,
    observedMono: Option.some({ bootId: boot, micros: 29 * minuteMicros }),
    source: "claudeRateLimitEvent",
  })

const build = (dir: string, options: HarnessOptions) =>
  Effect.gen(function* () {
    const trace: Array<TraceEntry> = []
    const shown: Array<string> = []
    const warned: Array<string> = []
    const inject = noInjections()
    const gitCalls: Array<GitInvocation> = []
    const keeperCalls: Array<KeeperCall> = []
    const refGitCalls: Array<GitInvocation> = []
    const restorerCalls = MutableRef.make<ReadonlyArray<RestorerCall>>([])
    const restorerScript: RestorerScript = {
      precheck: Option.none(),
      results: [],
    }
    const log = yield* openProjectLog(`${dir}/log.sqlite`, busyMillis)
    const ledger = yield* openLedger(`${dir}/ledger.sqlite`, busyMillis)
    const { worktree, base } = options.repository
      ? yield* realWorktree(dir)
      : madeUpWorktree(dir)
    yield* log.append(LogPosition.make(0), [worktree])
    if (options.allowing)
      yield* ledger.transact((tx) =>
        tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
      )
    const taskFile = `${dir}/task.md`
    writeFileSync(taskFile, "Add a greeting.\n")
    plantedCodexLogin(dir)
    const walked = MutableRef.make<ReadonlyArray<string>>([])
    const walkScript: WalkScript = { walk: walkFiles }
    const client = fakeClient(options.script)
    let ids = 0
    const context: SessionContext = {
      capabilities: {
        log: tracedLog(log, trace, inject),
        ledger: tracedLedger(ledger, trace, inject),
        lock: tryLock(`${dir}/lock.sqlite`),
        startClient: (launch) =>
          inject.startFails
            ? Effect.fail(
                new ClientStartFailed({
                  argv: launch.argv,
                  reason: "injected",
                }),
              )
            : Effect.andThen(
                Effect.sync(() => trace.push({ kind: "start", items: [] })),
                client.start(launch),
              ),
        readProcesses: () =>
          Effect.succeed("  PID  PGID STARTED                      COMMAND\n"),
        readClientVersion: (client) =>
          Effect.succeed({
            exitCode: 0,
            stdout: `${client === Clients.Claude ? options.installed : pins[Clients.Codex]}\n`,
            stderr: "",
          }),
        stateFiles: tracedFiles(trace, inject),
        publishClaudeProfile: publishClaudeProfileWith(stateFiles, dir),
        checkWorktree: () =>
          options.worktreePasses
            ? Effect.succeed(base)
            : Effect.fail(new WorktreeUnready({ reason: "not locked" })),
        handoffGit: handoffGitWith(
          tracedGit(gitCalls, inject),
          noAttributeAllowance,
        )(emptyHome, dir),
        keeper: options.repository
          ? snapshotKeeperWith(
              tracedGit(refGitCalls, inject),
              noAttributeAllowance,
            )(emptyHome, dir)
          : fakeKeeper(keeperCalls),
        restorer: options.repository
          ? restorerWith(tracedGit(refGitCalls, inject), noAttributeAllowance)(
              emptyHome,
              dir,
            )
          : scriptedRestorer(restorerCalls, restorerScript, log),
        newId: Effect.sync(() => {
          ids += 1
          return `id-${String(ids)}`
        }),
        nowMono: Effect.succeed(
          options.allowing ? Option.some(nowMono) : Option.none(),
        ),
        show: (line) => Effect.sync(() => shown.push(line)),
        parentEnvironment: {
          PATH: "/usr/bin",
          GIT_DIR: "/elsewhere",
          HOME: "/home/owner",
        },
        prepareCodexHome: preparedCodexHome(codexHomePaths(dir)),
        walkFiles: (root) =>
          Effect.andThen(
            Effect.sync(() => MutableRef.update(walked, Arr.append(root))),
            Effect.suspend(() => walkScript.walk(root)),
          ),
        readNodeVersion: readVersionWith({
          cwd: dir,
          env: { PATH: "/usr/bin:/bin" },
        }),
        removeTree: removeTreeWith(systemPython),
        warn: (line) => Effect.sync(() => warned.push(line)),
        inspectPath,
      },
      settings: {
        project,
        stateDir: dir,
        pins,
        estimates: {
          [Roles.Implementer]: 15,
          [Roles.Reviewer]: 15,
          [Roles.Corrector]: 15,
        },
        admission: {
          policy: defaultPolicy,
          retirement: ownerOnly,
          allocations: allocationsInFallback,
        },
        checkCommands: [],
        testCommands: [],
        testRoots: {
          home: Option.none(),
          scratchRoot: Option.none(),
          tarlatanRoot: repositoryRoot,
          workingDirectory: Effect.succeed(dir),
          clientArea: Effect.succeed(clientAreaOf(userInfo().uid)),
        },
        taskReview: defaultTaskReviewSetting,
      },
    }
    const ledgerReader = yield* Effect.flatMap(
      openLedgerReader(`${dir}/ledger.sqlite`, busyMillis),
      Effect.fromOption,
    )
    const listing = options.repository
      ? listKeptRefsWith(tracedGit(refGitCalls, inject))(emptyHome)
      : noKeptRefs
    const status = statusOver(
      context,
      Effect.catchTag(ledgerReader.read, "StoreVersionNewer", Effect.die),
      listing,
    )
    return {
      context,
      dir,
      taskFile,
      trace,
      shown,
      warned,
      client,
      inject,
      worktree,
      base,
      gitCalls,
      keeperCalls,
      refGitCalls,
      walkedRoots: () => MutableRef.get(walked),
      walkScript,
      get restorerCalls() {
        return MutableRef.get(restorerCalls)
      },
      restorerScript,
      rawLedger: ledger,
      status,
    } satisfies Harness
  })

/** What the harness's walk answers; a test replaces `walk` before the command. */
export interface WalkScript {
  walk: WalkFiles
}

/** One call the fake keeper received. */
export type KeeperCall =
  | { readonly kind: "takeAndKeep"; readonly request: KeepRequest }
  | {
      readonly kind: "keep"
      readonly tree: Revision
      readonly request: KeepRequest
    }
  | { readonly kind: "removeSessionRefs"; readonly sessionId: SessionId }

/** The tree the fake keeper reports for every snapshot it takes. */
export const fakeKeptTree = Revision.make("f".repeat(40))

/** The digest the fake keeper reports: the SHA-256 of the empty input. */
export const emptyDigest = Sha256.make(
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
)

/** The ref the fake keeper reports when the request's ids cannot form one. */
const fakeRef = "refs/tarlatan/fake"

/**
 * The made-up worktree's keeper (dogfood-8 owner ruling 8): it runs no
 * git, records each call in `calls`, and keeps every tree at the fixed
 * {@link fakeKeptTree}, on the ref the request names, and removes every ref.
 */
export const fakeKeeper = (calls: Array<KeeperCall>) => (): SnapshotKeeper => ({
  takeAndKeep: (request) =>
    Effect.sync(() => {
      calls.push({ kind: "takeAndKeep", request })
      return keptAs(fakeKeptTree, request)
    }),
  keep: (tree, request) =>
    Effect.sync(() => {
      calls.push({ kind: "keep", tree, request })
      return keptAs(tree, request)
    }),
  removeSessionRefs: (sessionId) =>
    Effect.sync(() => {
      calls.push({ kind: "removeSessionRefs", sessionId })
      return []
    }),
})

/**
 * One call the scripted restorer received: which step, the base and the
 * target, and the last event the log held when the call ran, read from
 * the log itself, so a test sees whether a request was committed before
 * the restore (task review finding F3).
 */
export interface RestorerCall {
  readonly kind: "precheck" | "apply"
  readonly base: Revision
  readonly target: RestoreTarget
  readonly lastLogged: Option.Option<ProjectEvent>
}

/**
 * What the scripted restorer answers: `precheck` to every pre-check, and
 * the verdicts of its applies in order, `Restored` once they run out.
 */
export interface RestorerScript {
  precheck: Option.Option<RestoreRefused>
  results: ReadonlyArray<RestoreResult>
}

/**
 * Records `call` in `calls` with the last event `log` holds
 * now. A log that cannot be read is a broken harness, a defect.
 */
const recordCall = (
  calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>,
  log: ProjectLog,
  call: Omit<RestorerCall, "lastLogged">,
) =>
  Effect.flatMap(Effect.orDie(log.readFrom(LogPosition.make(0))), (logged) =>
    Effect.sync(() =>
      MutableRef.update(
        calls,
        Arr.append({
          ...call,
          lastLogged: Option.map(Arr.last(logged), (entry) => entry.event),
        }),
      ),
    ),
  )

/** The number of applies `calls` holds so far. */
const appliesIn = (calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>) =>
  Arr.length(Arr.filter(MutableRef.get(calls), (call) => call.kind === "apply"))

/**
 * The made-up worktree's restorer (dogfood-8b owner ruling 6): it runs no
 * git, records each call in `calls` with the last event of `log` at that
 * moment, and answers as `script` says.
 */
export const scriptedRestorer =
  (
    calls: MutableRef.MutableRef<ReadonlyArray<RestorerCall>>,
    script: RestorerScript,
    log: ProjectLog,
  ) =>
  (): Restorer => ({
    precheck: (base, target) =>
      Effect.map(
        recordCall(calls, log, { kind: "precheck", base, target }),
        () => script.precheck,
      ),
    apply: (base, target) =>
      Effect.suspend(() => {
        const result = Option.getOrElse(
          Arr.get(script.results, appliesIn(calls)),
          (): RestoreResult => new Restored(),
        )
        return Effect.as(
          recordCall(calls, log, { kind: "apply", base, target }),
          result,
        )
      }),
  })

/** The `SnapshotKept` the fake keeper reports for `tree`. */
const keptAs = (tree: Revision, request: KeepRequest) =>
  new SnapshotKept({
    sessionId: request.sessionId,
    point: request.point,
    tree,
    ref: Option.getOrElse(
      keptRefName(request.sessionId, request.point),
      () => fakeRef,
    ),
    excludeDigest: emptyDigest,
  })

/** The made-up worktree's ref listing: no refs, and no git run. */
const noKeptRefs: ListKeptRefs = () =>
  Effect.succeed({ entries: [], incomplete: Option.none() })

/** A status context over `context`'s reads, with the ledger read by `ledgerRead` and refs listed by `listKeptRefs`. */
export const statusOver = (
  context: SessionContext,
  ledgerRead: Effect.Effect<LedgerSnapshot, LedgerError | LedgerBusy>,
  listKeptRefs: ListKeptRefs,
): StatusContext => ({
  capabilities: {
    log: context.capabilities.log,
    ledgerRows: Effect.map(ledgerRead, Option.some),
    readProcesses: context.capabilities.readProcesses,
    readClientVersion: context.capabilities.readClientVersion,
    checkWorktree: context.capabilities.checkWorktree,
    nowMono: context.capabilities.nowMono,
    stateFiles: context.capabilities.stateFiles,
    listKeptRefs,
  },
  settings: context.settings,
})

/** Runs `use` over a fresh harness and removes its directory afterwards. */
export const withHarness = <A, E>(
  options: Partial<HarnessOptions>,
  use: (harness: Harness) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-session-`)
  return Effect.ensuring(
    Effect.scoped(Effect.flatMap(build(dir, { ...defaults, ...options }), use)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

/** Every event in the log, in order. */
export const eventsOf = (harness: Harness) =>
  Effect.map(
    harness.context.capabilities.log.readFrom(LogPosition.make(0)),
    (logged) => Arr.map(logged, (entry) => entry.event),
  )

/** Every ledger row, in seq order. */
export const rowsOf = (
  harness: Harness,
): Effect.Effect<ReadonlyArray<LedgerRow>, unknown> =>
  harness.rawLedger.transact((tx) =>
    Effect.map(tx.read, (snapshot) =>
      Arr.map(snapshot.entries, (entry) => entry.row),
    ),
  )
