// Shared steps of the `rounds grant` tests: a second session in the same log,
// whose grants must not count in the first.
import { SessionId } from "../../src/domain/session.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { opened, intended, finished } from "./session-fixtures.ts"
import { Success, ChangesRequested } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"

export const otherSession = SessionId.make("s-2")

/**
 * A second session, `s-2`, through two corrections and a review that
 * asks for changes; attempts carry no session id, and the handoffs, which
 * name `s-1`, do not count in it.
 */
export const secondSession: ReadonlyArray<ProjectEvent> = [
  opened(otherSession),
  intended(1),
  finished(1, new Success()),
  intended(2, Roles.Reviewer),
  finished(2, new ChangesRequested()),
  intended(3, Roles.Corrector),
  finished(3, new Success()),
  intended(4, Roles.Reviewer),
  finished(4, new ChangesRequested()),
  intended(5, Roles.Corrector),
  finished(5, new Success()),
  intended(6, Roles.Reviewer),
  finished(6, new ChangesRequested()),
]
