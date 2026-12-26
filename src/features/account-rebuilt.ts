// An account rebuilt with some of its fields changed (dogfood-40b2): the
// justification, the findings (dogfood-53) and the landing are added to
// the account the walk built, each step deciding its own fields and keeping
// every other as it was.
import { Account } from "../domain/account.ts"

/** The fields an account is built from, as its constructor takes them. */
export type AccountFields = ConstructorParameters<typeof Account>[0]

/** `account` with `changes`, every other field kept as it was. */
export const accountWith = (
  account: Account,
  changes: Partial<AccountFields>,
): Account =>
  new Account({
    sessionId: account.sessionId,
    sessionOpen: account.sessionOpen,
    base: account.base,
    finalTree: account.finalTree,
    selfCheck: account.selfCheck,
    mismatches: account.mismatches,
    complete: account.complete,
    blindSpots: account.blindSpots,
    rows: account.rows,
    stop: account.stop,
    paths: account.paths,
    justifications: account.justifications,
    copyProblems: account.copyProblems,
    landing: account.landing,
    unchangedCorrections: account.unchangedCorrections,
    namedFindings: account.namedFindings,
    findings: account.findings,
    ...changes,
  })
