import ts from "typescript"
import { compareSpan } from "./recursion.graph.js"

/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {import("./recursion.graph.js").Context} Context */
/** @typedef {Omit<import("./recursion.graph.js").Edge, "from">}
 * InvocationTarget */
/** @typedef {{file: string, span: Span, kind: string, reason: string,
 * targets?: InvocationTarget[]}} Limit */
/** @typedef {{site: Span, category: string, reason: string}} Failure */
/** @typedef {ts.FunctionDeclaration | ts.FunctionExpression |
 * ts.ArrowFunction | ts.MethodDeclaration | ts.ConstructorDeclaration |
 * ts.GetAccessorDeclaration | ts.SetAccessorDeclaration} Callable */
/** @typedef {{node: ts.Node, from: Context, implicit?: boolean}} Region */

export const ruleId = "rigor/no-unbounded-recursion"

/** @param {ts.Node} node @returns {node is Callable} */
export const callable = node =>
  (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)) && node.body !== undefined

/** @param {ts.Node} node @param {ts.SyntaxKind} kind */
export const modifier = (node, kind) =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node)?.some(value => value.kind === kind) ?? false)

/** @param {ts.Node} node */
export const children = node => {
  /** @type {ts.Node[]} */
  const result = []
  ts.forEachChild(node, child => { result.push(child) })
  return result
}

/** @param {ts.Node} node */
export const span = node => ({
  start: node.getStart(node.getSourceFile()), end: node.end,
})

/** @param {ts.Expression} expression */
export const unwrap = expression => {
  let current = expression
  while (ts.isParenthesizedExpression(current) ||
    ts.isSatisfiesExpression(current) || ts.isAsExpression(current) ||
    ts.isNonNullExpression(current) || ts.isTypeAssertionExpression(current)) {
    current = current.expression
  }
  return current
}

/** @param {ts.VariableDeclaration} declaration */
export const immutable = declaration =>
  ts.isVariableDeclarationList(declaration.parent) &&
  (declaration.parent.flags & ts.NodeFlags.Const) !== 0 &&
  ts.isIdentifier(declaration.name)

/** @param {ts.Program} program @param {ts.SourceFile} source
 * @param {string} file */
export const context = (program, source, file) => {
  /** @type {Map<ts.Node, Span>} */
  const nodes = new Map()
  /** @type {ts.ClassLikeDeclaration[]} */
  const classes = []
  /** @type {Limit[]} */
  const limits = []
  /** @type {Failure[]} */
  const failures = []
  /** @type {Set<ts.Symbol>} */
  const mutated = new Set()
  return { program, source, file, checker: program.getTypeChecker(),
    nodes, classes, limits, failures, mutated }
}

/** @typedef {ReturnType<typeof context>} Analysis */

/** @param {Analysis} analysis @param {ts.Node} node
 * @param {string} kind @param {string} reason
 * @param {InvocationTarget[]} [targets] */
export const limit = (analysis, node, kind, reason, targets) => {
  analysis.limits.push({ file: analysis.file, span: span(node), kind, reason,
    ...(targets === undefined ? {} : { targets }) })
}

/** @param {Analysis} analysis @param {ts.Node} node */
export const unresolved = (analysis, node) => {
  analysis.failures.push({ site: span(node),
    category: "unresolved-supported-target",
    reason: "unresolved local target" })
}

/** @param {Analysis} analysis @param {ts.Node} node */
export const symbol = (analysis, node) => {
  const found = ts.isIdentifier(node) &&
    ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
    ? analysis.checker.getShorthandAssignmentValueSymbol(node.parent)
    : analysis.checker.getSymbolAtLocation(node)
  if (found && (found.flags & ts.SymbolFlags.Alias)) {
    return analysis.checker.getAliasedSymbol(found)
  }
  return found
}

/** @param {Analysis} analysis @param {ts.Node} node */
export const declarations = (analysis, node) =>
  symbol(analysis, node)?.getDeclarations() ?? []

/** @param {Analysis} analysis @param {Span} site */
export const location = (analysis, site) => {
  const position = analysis.source.getLineAndCharacterOfPosition(site.start)
  return { line: position.line + 1, column: position.character + 1 }
}

/** @param {Limit} left @param {Limit} right */
export const compareLimit = (left, right) =>
  compareSpan(left.span, right.span) ||
  (left.kind < right.kind ? -1 : Number(left.kind > right.kind))
