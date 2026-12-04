// Shared steps of the project-log tests: the busy wait, bound, released and
// adopted events, a findings and a task-review event, a temporary directory,
// a log read back and a log opened for one scope.
// Split from project-log.test.ts; its full header is in project-log.test.ts.
import { Array as Arr, Effect, Option } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  Adopted,
  FindingsRecorded,
  LedgerBound,
  LogPosition,
  type ProjectLog,
  Released,
  TaskReviewIntended,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"

export const busyMillis = 50

export const at = (n: number) => LogPosition.make(n)

export const bound = new LedgerBound({ path: "/ledger/ledger.sqlite" })

export const released = new Released({ opId: OpId.make("op-1") })

export const adopted = new Adopted({ revision: Revision.make("a".repeat(40)) })

/** The event that raises the log's format to 2 (v0.2.0, dogfood-6). */
export const findingsRecorded = new FindingsRecorded({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findings: [
    {
      id: "F1",
      severity: "major",
      file: Option.some("src/a.ts"),
      summary: "Wrong.",
    },
    { id: "F2", severity: "minor", file: Option.none(), summary: "Unclear." },
  ],
})

/** A task review's intent, an event of log format 3 (dogfood-17). */
export const taskReviewIntended = new TaskReviewIntended({
  opId: OpId.make("op-9"),
  taskPath: "/owner/task.md",
  taskCopy: "/state/task-review.op-9.task.md",
  taskSha256: Sha256.make("a".repeat(64)),
  includes: [],
  headRevision: Revision.make("b".repeat(40)),
  worktree: new WorktreeClean(),
  client: Clients.Codex,
  brief: {
    path: "/state/task-review.op-9.brief.md",
    sha256: Sha256.make("c".repeat(64)),
  },
})

export const removeDir = (dir: string) =>
  Effect.sync(() => {
    rmSync(dir, { recursive: true, force: true })
  })

// Runs `use` with a fresh temporary directory.
export const withDir = <A, E>(
  use: (dir: string) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-log-`)
  return Effect.ensuring(Effect.scoped(use(dir)), removeDir(dir))
}

export const eventsOf = (log: ProjectLog) =>
  Effect.map(log.readFrom(at(0)), (logged) =>
    Arr.map(logged, (l) => [l.position, l.event]),
  )

// The log's format version (dogfood-5, owner rulings P1 and P2).
export const logIn = (dir: string) => `${dir}/log.sqlite`

/** Opens the log at `path` for a scope of its own and runs `use` on it. */
export const openedOnce = <A, E>(
  path: string,
  use: (log: ProjectLog) => Effect.Effect<A, E>,
) => Effect.scoped(Effect.flatMap(openProjectLog(path, busyMillis), use))
