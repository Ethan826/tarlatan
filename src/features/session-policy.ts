// The policy `session open` records (client selection design, "Session";
// dogfood-24 owner ruling 4): its flags resolved over the configuration's
// policy, field by field, each flag given recorded as `flag`.
import { Option } from "effect"
import {
  type PolicySettings,
  PolicySources,
  plainSettings,
  resolvedPolicy,
  type SourcedPolicy,
} from "../domain/policy-sources.ts"
import type { SessionOpen } from "../domain/session.ts"

/**
 * The settings `session open`'s flags give (dogfood-24 owner ruling 4):
 * `--implementer` and `--corrector` as given; `--reviewer X` as the plain
 * map, first, between and gate X and the between scope `--between-scope`
 * when given, else whole; otherwise `--first-reviewer`,
 * `--between-reviewer`, `--gate-reviewer` and `--between-scope` as given.
 * The facade refuses `--reviewer` with any of the three reviewer flags.
 */
export const flagSettings = (open: SessionOpen): PolicySettings => ({
  implementer: open.implementer,
  corrector: open.corrector,
  ...Option.match(open.reviewer, {
    onNone: () => ({
      first: open.firstReviewer,
      between: open.betweenReviewer,
      gate: open.gateReviewer,
      betweenScope: open.betweenScope,
    }),
    onSome: (reviewer) => plainSettings(reviewer, open.betweenScope),
  }),
})

/**
 * The policy a session opened with `open`'s flags records (dogfood-24
 * owner ruling 4): per field, the flag, then the configuration's
 * `configured`, then the default, with each field's source.
 */
export const openedPolicy = (
  configured: SourcedPolicy,
  open: SessionOpen,
): SourcedPolicy =>
  resolvedPolicy(configured, flagSettings(open), PolicySources.Flag)
