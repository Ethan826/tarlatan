// Builds the session harness: wires the real log, ledger and lock, state files,
// the fake client and the traced wrappers into one session context.
import { Array as Arr, Effect, MutableRef, Option } from "effect"
import { writeFileSync } from "node:fs"
import { userInfo } from "node:os"
import { clientAreaOf } from "../../src/features/test-launch-paths.ts"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Clients } from "../../src/domain/clients.ts"
import { LogPosition } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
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
import { walkFiles } from "../../src/runtime/file-walk.ts"
import { inspectPath } from "../../src/runtime/file-presence.ts"
import { defaultTaskReviewSetting } from "../../src/domain/task-rulings.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { handoffGitWith } from "../../src/program/handoff-git.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import {
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { restorerWith } from "../../src/program/restore.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { openLedgerReader } from "../../src/runtime/state-read.ts"
import { stateFiles } from "../../src/runtime/state-files.ts"
import { readVersionWith } from "../../src/runtime/client-version.ts"
import { removeTreeWith, systemPython } from "../../src/runtime/remove-tree.ts"
import { fakeClient } from "../fixtures/clients/fake-client.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import {
  noInjections,
  type TraceEntry,
  tracedFiles,
  tracedGit,
  tracedLedger,
  tracedLog,
} from "./session-tracing.ts"
import { madeUpWorktree, realWorktree } from "./session-worktree.ts"
import {
  type HarnessOptions,
  statusOver,
  type Harness,
} from "./session-harness-types.ts"
import {
  type KeeperCall,
  type RestorerCall,
  type RestorerScript,
  type WalkScript,
  fakeKeeper,
  scriptedRestorer,
  noKeptRefs,
} from "./session-harness-fakes.ts"
import {
  busyMillis,
  emptyListing,
  launcherPid,
  reading,
  pins,
  nowMono,
  project,
  repositoryRoot,
} from "./session-harness-constants.ts"

export const build = (dir: string, options: HarnessOptions) =>
  Effect.gen(function* () {
    const trace: Array<TraceEntry> = []
    const shown: Array<string> = []
    const announced: Array<OpId> = []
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
        readProcesses: () => Effect.succeed(emptyListing),
        ownProcessId: Effect.succeed(launcherPid),
        readClientVersion: (client) =>
          Effect.succeed({
            exitCode: 0,
            stdout:
              (client === Clients.Claude
                ? options.installed
                : pins[Clients.Codex]) + "\n",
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
        announce: (opId) => Effect.sync(() => announced.push(opId)),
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
      announced,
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
