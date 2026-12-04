// The model of the grant-lifecycle property: the generated operations, the
// simulated world of logs and the readers of the stored rows.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { BootId } from "../../src/domain/clock.ts"
import { Finished, Intended } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  GrantId,
  OpId,
  ProjectId,
  Revision,
  TrancheId,
} from "../../src/domain/ids.ts"
import { type LedgerStore } from "../../src/domain/ledger.ts"
import {
  Charged,
  GrantCanceled,
  type LedgerRow,
  ReadingRow,
} from "../../src/domain/ledger-rows.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { defaultPolicy } from "../../src/domain/policy.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import { allocationsInFallback } from "../../src/features/admission.ts"
import { ownerOnly } from "../../src/features/counting.ts"

export const busyMillis = 50

const now = 1_000_000

const minuteMicros = 60_000_000

// Provisional (2026-11-18): the 200 histories each open a synced SQLite
// ledger on disk. They take about 2.6 s in the full local suite but ran
// past Vitest's 5 s default on GitHub's ubuntu-latest runner (5,033 and
// 5,073 ms, check runs 44447662828 and 44451222917). Measure on CI and
// investigate if a pass comes close to this limit.
export const propertyTimeoutMillis = 60_000

const boot = BootId.make("boot-a")

const projects = ["alpha", "beta"] as const

export const context = {
  policy: defaultPolicy,
  retirement: ownerOnly,
  allocations: allocationsInFallback,
}

const estimate = [
  { window: Windows.FiveHour, points: 10 },
  { window: Windows.Weekly, points: 10 },
]

const Step = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 4 }))

const Project = Schema.Literals(projects)

export const Op = Schema.Union([
  Schema.TaggedStruct("Admit", { n: Step, project: Project }),
  Schema.TaggedStruct("Intend", { n: Step }),
  Schema.TaggedStruct("Finish", { n: Step }),
  Schema.TaggedStruct("LoseRace", { n: Step }),
  Schema.TaggedStruct("Crash", {}),
  Schema.TaggedStruct("Settle", { project: Project }),
])

export type Op = typeof Op.Type

export const grantId = (n: number) => GrantId.make(`g-${String(n)}`)

const opId = (n: number) => OpId.make(`op-${String(n)}`)

export const reading = (window: (typeof Windows)[keyof typeof Windows]) =>
  new ReadingRow({
    provider: Clients.Claude,
    window,
    usedPercent: 0,
    resetsAt: Option.some(now + 3_600_000),
    observedAt: now,
    observedMono: Option.some({ bootId: boot, micros: 29 * minuteMicros }),
    source: "claudeRateLimitEvent",
  })

export const request = (n: number, project: string) => ({
  project: ProjectId.make(project),
  opId: opId(n),
  grantId: grantId(n),
  provider: Clients.Claude,
  estimate,
  now,
  nowMono: Option.some({ bootId: boot, micros: 30 * minuteMicros }),
  waiver: Option.none(),
})

export const intended = (n: number) =>
  new Intended({
    opId: opId(n),
    tranche: TrancheId.make("t-1"),
    step: { role: Roles.Implementer, round: 0 },
    baseRevision: Revision.make("a".repeat(40)),
    grantId: grantId(n),
    client: Clients.Claude,
    waiverId: Option.none(),
  })

export const finished = (n: number) =>
  new Finished({ opId: opId(n), outcome: new Success(), endedAt: now })

// What the simulated processes have done: each project's log, the project
// of each admitted grant, and the writes live processes still owe.
export interface World {
  readonly logs: Map<string, Array<ProjectEvent>>
  readonly projectOf: Map<number, string>
  readonly awaitingIntended: Set<number>
  readonly awaitingFinished: Set<number>
}

export const emptyWorld = (): World => ({
  logs: new Map(Arr.map(projects, (p) => [p, []])),
  projectOf: new Map(),
  awaitingIntended: new Set(),
  awaitingFinished: new Set(),
})

export const logOf = (world: World, project: string) =>
  world.logs.get(project) ?? []

export const rowsOf = (store: LedgerStore) =>
  store.transact((tx) =>
    Effect.map(tx.read, (s) => Arr.map(s.entries, (e) => e.row)),
  )

export const count = (rows: ReadonlyArray<LedgerRow>, id: GrantId) => ({
  charges: Arr.length(
    Arr.filter(rows, (r) => Schema.is(Charged)(r) && r.grantId === id),
  ),
  cancels: Arr.length(
    Arr.filter(rows, (r) => Schema.is(GrantCanceled)(r) && r.grantId === id),
  ),
})
