// Measures for the per-declaration budgets of eslint.limits.rules.js (rule
// 6): the syntax walk, the decision and arm counting, and the names a
// report gives a top-level statement. Pure functions of the syntax tree.

/** The child nodes of `node`, by the parser's visitor keys. */
const childrenOf = (visitorKeys, node) =>
  (visitorKeys[node.type] ?? []).flatMap((key) => {
    const value = node[key]
    const values = Array.isArray(value) ? value : [value]
    return values.filter(
      (child) =>
        child !== null &&
        typeof child === "object" &&
        typeof child.type === "string",
    )
  })

/**
 * Every node under `node` with the number of decisions it sits inside,
 * `node` itself first.
 */
const nodesWithin = (visitorKeys, node, enclosing) => [
  { node, enclosing },
  ...childrenOf(visitorKeys, node).flatMap((child) =>
    nodesWithin(visitorKeys, child, enclosing + (isDecision(node) ? 1 : 0)),
  ),
]

const decisionTypes = [
  "IfStatement",
  "SwitchStatement",
  "ConditionalExpression",
  "TSConditionalType",
]
const isDecision = (node) =>
  node !== undefined && decisionTypes.includes(node.type)

const isBare = (expression) =>
  expression.type === "Identifier" || expression.type === "Literal"

/** Whether a statement arm does nothing but name or spell a value. */
const isLookupStatement = (statement) => {
  switch (statement.type) {
    case "EmptyStatement":
      return true
    case "BlockStatement":
      return isLookupStatements(statement.body)
    case "ExpressionStatement":
      return isBare(statement.expression)
    case "ReturnStatement":
      return statement.argument !== null && isBare(statement.argument)
    default:
      return false
  }
}

const isLookupStatements = (statements) =>
  statements.length === 0 ||
  (statements.length === 1 && isLookupStatement(statements[0]))

const isLookupType = (type) =>
  (type.type === "TSTypeReference" &&
    type.typeName.type === "Identifier" &&
    type.typeArguments === undefined) ||
  (type.type === "TSLiteralType" && type.literal.type === "Literal") ||
  type.type.endsWith("Keyword")

/** Whether each arm of a decision is a lookup-table arm, one entry per arm. */
const armsOf = (decision) => {
  switch (decision.type) {
    case "IfStatement":
      return [
        isLookupStatement(decision.consequent),
        ...(decision.alternate === null
          ? []
          : [isLookupStatement(decision.alternate)]),
      ]
    case "SwitchStatement":
      return decision.cases.map((arm) => isLookupStatements(arm.consequent))
    case "ConditionalExpression":
      return [isBare(decision.consequent), isBare(decision.alternate)]
    default:
      return [isLookupType(decision.trueType), isLookupType(decision.falseType)]
  }
}

const countingArms = (decision) =>
  armsOf(decision).filter((lookup) => !lookup).length

/** The identifiers a binding pattern binds. */
const boundNames = (pattern) => {
  switch (pattern.type) {
    case "Identifier":
      return [pattern.name]
    case "ObjectPattern":
      return pattern.properties.flatMap((property) =>
        boundNames(
          property.type === "RestElement" ? property.argument : property.value,
        ),
      )
    case "ArrayPattern":
      return pattern.elements.flatMap((element) =>
        element === null ? [] : boundNames(element),
      )
    case "RestElement":
      return boundNames(pattern.argument)
    case "AssignmentPattern":
      return boundNames(pattern.left)
    default:
      return []
  }
}

/** The statement's own declaration, looking through `export`. */
const declarationOf = (statement) =>
  (statement.type === "ExportNamedDeclaration" ||
    statement.type === "ExportDefaultDeclaration") &&
  statement.declaration !== null &&
  statement.declaration !== undefined
    ? statement.declaration
    : statement

const namedDeclarations = [
  "FunctionDeclaration",
  "ClassDeclaration",
  "TSInterfaceDeclaration",
  "TSTypeAliasDeclaration",
  "TSEnumDeclaration",
  "TSModuleDeclaration",
  "TSDeclareFunction",
]

/** How a report names a top-level statement. */
export const nameOf = (statement) => {
  const declaration = declarationOf(statement)
  if (declaration.type === "VariableDeclaration") {
    const names = declaration.declarations.flatMap((declarator) =>
      boundNames(declarator.id),
    )
    return `'${names.join(", ")}'`
  }
  if (
    namedDeclarations.includes(declaration.type) &&
    declaration.id !== null &&
    declaration.id !== undefined
  ) {
    const { id } = declaration
    return `'${id.type === "Identifier" ? id.name : String(id.value)}'`
  }
  return statement.type === "ExportDefaultDeclaration"
    ? "'default'"
    : `the ${statement.type}`
}

/** The local bindings a node adds, given the statement's own declaration. */
const bindingsAt = (node, own) => {
  if (node.type === "VariableDeclarator") {
    return own.type === "VariableDeclaration" && own.declarations.includes(node)
      ? 0
      : boundNames(node.id).length
  }
  const declares =
    (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") &&
    node.id !== null
  return declares && node !== own ? 1 : 0
}

/** The four budget measures of one top-level statement. */
export const measure = (visitorKeys, statement) => {
  const own = declarationOf(statement)
  const nodes = nodesWithin(visitorKeys, statement, 0)
  const decisions = nodes.filter(({ node }) => isDecision(node))
  return {
    "declaration-lines": statement.loc.end.line - statement.loc.start.line + 1,
    "decision-depth": Math.max(
      0,
      ...decisions.map(({ enclosing }) => enclosing + 1),
    ),
    branches: decisions.reduce(
      (total, { node }) => total + countingArms(node),
      0,
    ),
    "local-bindings": nodes.reduce(
      (total, { node }) => total + bindingsAt(node, own),
      0,
    ),
  }
}
