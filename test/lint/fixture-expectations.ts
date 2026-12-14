// Shared by the lint fixture manifests and test (skill gate-integrity): the
// `Expected` report shape, `restricted` for native-method reports, and the
// closed vocabulary names with the bare-names fixture's line lookups.
import { Clients } from "../../src/domain/clients.ts"
import { Roles } from "../../src/domain/roles.ts"
import { WorktreeConditions } from "../../src/domain/worktree.ts"
import {
  TreeEntryTypes,
  FileKinds,
  AttributeSources,
  AttributeRefusalReasons,
} from "../../src/domain/attributes.ts"
import { CloseKinds, Attestations } from "../../src/domain/session.ts"
import {
  TestArgumentForms,
  TestOutcomes,
  TestRefusalReasons,
} from "../../src/domain/test-runs.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { PolicySources } from "../../src/domain/policy-sources.ts"
import {
  AccountRowKinds,
  SelfCheckResults,
  TransitionKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"

export interface Expected {
  // null only for the warning ESLint gives for an inline directive that
  // noInlineConfig ignores, which must then name its line (dogfood-39)
  readonly ruleId: string | null
  readonly message?: string
  readonly line?: number // where one file holds several cases
  readonly severity?: number // 2 for an error, 1 for a warning
}

// Each native method must be reported by name, so dropping one from the
// rule's list fails this test. The lists are written out here on purpose,
// apart from eslint.rules.js.
export const restricted = (
  methods: ReadonlyArray<string>,
): ReadonlyArray<Expected> =>
  methods.map((method) => ({
    ruleId: "no-restricted-properties",
    message: `'${method}' is restricted`,
  }))

// R7: each closed name, from Domain apart from eslint.rules.js, has its own
// fixture line and report there, so dropping one from `closedNames` fails.
export const closedNames = [
  Clients,
  Roles,
  WorktreeConditions,
  TreeEntryTypes,
  FileKinds,
  AttributeSources,
  AttributeRefusalReasons,
  CloseKinds,
  Attestations,
  TestOutcomes,
  TestRefusalReasons,
  TestArgumentForms,
  ReviewScopes,
  PolicySources,
  AccountRowKinds,
  UnsupportedReasons,
  TransitionKinds,
  SelfCheckResults,
].flatMap((vocabulary): ReadonlyArray<string> => Object.values(vocabulary))

const bareNamesText = Object.values(
  rawTexts(
    import.meta.glob<RawModule>(
      "../../lint-fixtures/src/features/bare-names.ts",
      { query: "?raw", eager: true },
    ),
  ),
).join("")

/**
 * The 1-based line of the bare-names fixture holding `fragment`, or 0 when
 * none does.
 */
export const fixtureLine = (fragment: string) =>
  bareNamesText.split("\n").findIndex((line) => line.includes(fragment)) + 1

/** The line that spells `name` as a value: `export const nameNN = "<name>"`. */
export const nameLine = (name: string) => fixtureLine(`= "${name}"`)

export const bareName = (line: number): Expected => ({
  ruleId: "no-restricted-syntax",
  message: "closed vocabulary",
  line,
})
