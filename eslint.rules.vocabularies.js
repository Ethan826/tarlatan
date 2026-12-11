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
]
export const bareNames = [
  message(
    `Literal[value=/^(${closedNames.join("|")})$/]`,
    "Bare closed vocabulary string: refer to the named constant (Clients, " +
      "Roles, WorktreeConditions, TreeEntryTypes, FileKinds, " +
      "AttributeSources, AttributeRefusalReasons, CloseKinds, Attestations, " +
      "TestOutcomes, TestRefusalReasons, TestArgumentForms, ReviewScopes, " +
      "PolicySources) " +
      "from src/domain/clients.ts, roles.ts, worktree.ts, attributes.ts, " +
      "session.ts, test-runs.ts, review-scope.ts or policy-sources.ts.",
  ),
]
