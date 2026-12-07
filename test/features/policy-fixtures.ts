// Logs of sessions opened under a recorded client policy (dogfood-24):
// `PolicyRecorded` right after `SessionOpened`, as `session open` appends
// it, then the open tree kept and the implementation finished usable.
// Attempt n has opId op-n, as in session-fixtures.ts.
import { Option } from "effect"
import {
  type ClientPolicy,
  defaultPolicy,
} from "../../src/domain/client-policy.ts"
import { PolicyRecorded } from "../../src/domain/events.ts"
import { KeptAtEnd, KeptAtOpen } from "../../src/domain/kept-points.ts"
import { ReviewDue } from "../../src/domain/next-review.ts"
import { Success } from "../../src/domain/outcomes.ts"
import {
  defaultSourcedPolicy,
  type PolicySourceMap,
} from "../../src/domain/policy-sources.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { ReviewScope } from "../../src/domain/review-scope.ts"
import type { Client } from "../../src/domain/clients.ts"
import { Roles } from "../../src/domain/roles.ts"
import { keptOnTreeA } from "./command-fixtures.ts"
import {
  approved,
  finished,
  intended,
  launched,
  opened,
  opId,
  sessionId,
} from "./session-fixtures.ts"

/** `PolicyRecorded` for the fixtures' session. */
export const policyRecorded = (
  policy: ClientPolicy = defaultPolicy,
  sources: PolicySourceMap = defaultSourcedPolicy.sources,
) => new PolicyRecorded({ sessionId, policy, sources })

/** A session opened under `policy`, its open tree kept on treeA. */
export const openedUnder = (
  policy: ClientPolicy = defaultPolicy,
): ReadonlyArray<ProjectEvent> => [
  opened(),
  policyRecorded(policy),
  keptOnTreeA(new KeptAtOpen()),
]

/** The session opened under `policy` with its implementation finished. */
export const implementedUnder = (
  policy: ClientPolicy = defaultPolicy,
): ReadonlyArray<ProjectEvent> => [
  ...openedUnder(policy),
  intended(1),
  launched(1),
  finished(1, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(1) })),
]

/** Correction n of review m, finished with success and its end kept. */
export const correctionOf = (
  n: number,
  m: number,
): ReadonlyArray<ProjectEvent> => [
  approved(m, Roles.Corrector),
  intended(n, Roles.Corrector),
  launched(n),
  finished(n, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(n) })),
]

/** A review owed by `client` on `scope`. */
export const due = (client: Client, scope: ReviewScope, gateOwed = false) =>
  Option.some(new ReviewDue({ client, scope, gateOwed }))
