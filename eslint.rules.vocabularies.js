// Closed vocabularies: the Schema literal ban, the closed names, the
// modules that may spell them and the bare-name ban.
import { message } from "./eslint.rules.message.js"

const schemaCallee = "CallExpression[callee.object.name=/^(Schema|S)$/]"
export const literalSchemas = [
  message(
    `${schemaCallee}[callee.property.name='Literals'] > ` +
      `ArrayExpression.arguments > ` +
      `:matches(Literal, TemplateLiteral).elements`,
    "Schema.Literals takes a named `as const` constant (a closed " +
      "vocabulary defined once), not inline literals.",
  ),
  message(
    `${schemaCallee}[callee.property.name='Literals'] > ` +
      "CallExpression.arguments[callee.object.name='Record']" +
      "[callee.property.name='values']",
    "Schema.Literals over Record.values: define the vocabulary " +
      "with Schema.Enum.",
  ),
  message(
    `${schemaCallee}[callee.property.name='Literal'] > ` +
      `:matches(Literal, TemplateLiteral).arguments`,
    "Schema.Literal takes a named `as const` constant, not an inline literal.",
  ),
]

// Closed vocabularies whose canonical modules are listed in canonicalModules.
export const closedNames = [
  "claude",
  "codex",
  "implementer",
  "reviewer",
  "corrector",
  "path-listed",
  "directory-present",
  "git-identity",
  "on-branch",
  "is-locked",
  "blob-entry",
  "tree-entry",
  "commit-entry",
  "regular-file",
  "directory-kind",
  "symbolic-link",
  "other-kind",
  "revision-gitattributes",
  "info-attributes",
  "core-attributes-file",
  "conditional-include",
  "has-content",
  "not-regular",
  "is-configured",
  "read-failed",
  "finished",
  "abandoned",
  "interrupted",
  "unconverged",
  "quiescence-and-inspection",
  "test-passed",
  "test-failed",
  "test-killed",
  "test-timed-out",
  "test-refused",
  "test-did-not-start",
  "test-interrupted",
  "unknown-command",
  "no-files",
  "too-many-files",
  "not-plain-path",
  "leading-dash",
  "no-pattern-match",
  "not-regular-file",
  "link-on-path",
  "outside-worktree",
  "extra-flag",
  "no-arguments",
  "package-pattern",
  "pass-as-files",
  "pass-as-package",
  "whole",
  "since-last",
  "default",
  "configuration",
  "flag",
  "row-present-at-open",
  "row-implementer",
  "row-correction",
  "row-changed-during-review",
  "row-logged-change",
  "row-between-steps-unlogged",
  "row-exclude-rules-changed",
  "row-back-up",
  "unsupported-retry-request",
  "unsupported-retry-result",
  "unsupported-back-up-request",
  "unsupported-back-up-result",
  "unsupported-step-ended-by-owner",
  "unsupported-attempt-running",
  "unsupported-open-tree-not-kept",
  "unsupported-start-tree-not-kept",
  "unsupported-end-tree-not-kept",
  "unsupported-change-tree-not-kept",
  "unsupported-attempt-unknown",
  "unsupported-change-from-another-tree",
  "unsupported-tree-missing",
  "unsupported-git-read-failed",
  "unsupported-git-read-undecodable",
  "unsupported-path-not-utf8",
  "unsupported-gitlink-changed",
  "unsupported-change-snapshot-unmatched",
  "path-added",
  "path-deleted",
  "path-modified",
  "path-mode-only",
  "path-type-changed",
  "path-renamed",
  "self-check-passed",
  "self-check-failed",
  "self-check-not-run",
  "Release",
  "Development",
  "Unverified",
]
export const canonicalModules = [
  "src/domain/clients.ts",
  "src/domain/roles.ts",
  "src/domain/worktree.ts",
  "src/domain/attributes.ts",
  "src/domain/session.ts",
  "src/domain/test-runs.ts",
  "src/domain/review-scope.ts",
  "src/domain/policy-sources.ts",
  "src/domain/account-vocabularies.ts",
  "src/domain/tarlatan-identity.ts",
]
export const bareNames = [
  message(
    `Literal[value=/^(${closedNames.join("|")})$/]`,
    "Bare closed vocabulary string: refer to the named constant (Clients, " +
      "Roles, WorktreeConditions, TreeEntryTypes, FileKinds, " +
      "AttributeSources, AttributeRefusalReasons, CloseKinds, Attestations, " +
      "TestOutcomes, TestRefusalReasons, TestArgumentForms, ReviewScopes, " +
      "PolicySources, AccountRowKinds, UnsupportedReasons, TransitionKinds, " +
      "SelfCheckResults) " +
      "from src/domain/clients.ts, roles.ts, worktree.ts, attributes.ts, " +
      "session.ts, test-runs.ts, review-scope.ts, policy-sources.ts or " +
      "account-vocabularies.ts.",
  ),
]
