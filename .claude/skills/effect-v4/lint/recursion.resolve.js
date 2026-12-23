import ts from "typescript"
import { callable, declarations, immutable, limit, modifier, symbol, unresolved,
  unwrap } from "./recursion.model.js"
import { propertyDeclarations } from "./recursion.receivers.js"
import { external, missing, special } from "./recursion.boundaries.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {import("./recursion.model.js").Span} Span */
/** @typedef {{targets: Span[], aggregate?: ts.Expression}} Resolution */

/** @param {Analysis} analysis @param {ts.Declaration} declaration
 * @param {ts.Node} site @returns {ts.Expression | undefined} */
const initializer = (analysis, declaration, site) => {
  if (ts.isVariableDeclaration(declaration)) {
    if (immutable(declaration)) return declaration.initializer
    limit(analysis, site, "mutable-alias", "mutable or destructured binding")
  } else if (ts.isPropertyAssignment(declaration)) {
    if (!ts.isComputedPropertyName(declaration.name)) {
      return declaration.initializer
    }
    limit(analysis, site, "computed-alias", "computed property name")
  } else if (ts.isPropertyDeclaration(declaration)) {
    if (modifier(declaration, ts.SyntaxKind.ReadonlyKeyword) &&
        !ts.isComputedPropertyName(declaration.name)) {
      if (declaration.initializer) return declaration.initializer
      limit(analysis, site, "field-accessor-dispatch",
        "readonly field has no initializer")
      return undefined
    }
    limit(analysis, site, "field-accessor-dispatch",
      "mutable or computed field")
  } else if (ts.isShorthandPropertyAssignment(declaration)) {
    return declaration.name
  }
  return undefined
}

/** @param {Analysis} analysis @param {ts.VariableDeclaration} declaration
 * @param {ts.Node} site */
const missingBinding = (analysis, declaration, site) => {
  if (immutable(declaration) &&
      !modifier(declaration.parent.parent, ts.SyntaxKind.DeclareKeyword)) {
    unresolved(analysis, site)
  } else limit(analysis, site, "unresolved-external-flow",
    "binding has no initializer")
}

/** @param {Analysis} analysis @param {ts.Declaration} declaration
 * @param {ts.Node} site */
const unsupportedDeclaration = (analysis, declaration, site) => {
  if (ts.isParameter(declaration)) {
    limit(analysis, site, "parameter-call", "parameter invocation")
  } else if (ts.isPropertySignature(declaration) ||
      ts.isMethodSignature(declaration)) {
    limit(analysis, site, "open-virtual-dispatch",
      "additional virtual targets may exist")
    limit(analysis, site, "structural-implementation",
      ts.isInterfaceDeclaration(declaration.parent)
        ? "structural implementations may exist"
        : "arbitrary structural member flow")
  } else if (ts.isAccessor(declaration)) {
    limit(analysis, site, "field-accessor-dispatch", "accessor invocation")
  } else if (ts.isVariableDeclaration(declaration) &&
      !declaration.initializer) {
    missingBinding(analysis, declaration, site)
  } else if (!ts.isVariableDeclaration(declaration) &&
             !ts.isPropertyDeclaration(declaration) &&
             !ts.isPropertyAssignment(declaration) &&
             !ts.isShorthandPropertyAssignment(declaration) &&
             !ts.isFunctionDeclaration(declaration) &&
             !ts.isMethodDeclaration(declaration)) {
    limit(analysis, site, "unresolved-external-flow",
      "no executable local target")
  }
}

/** @param {Analysis} analysis @param {readonly ts.Declaration[]} selected
 * @param {ts.Node} site @param {ts.Expression[]} work
 * @param {Span[]} targets */
const resolveDeclarations = (analysis, selected, site, work, targets) => {
  const executable = selected.some(declaration =>
    analysis.nodes.has(declaration))
  for (const declaration of selected) {
    if (declaration.getSourceFile() !== analysis.source) {
      external(analysis, declaration, site)
      continue
    }
    const target = analysis.nodes.get(declaration)
    if (ts.isMethodDeclaration(declaration) &&
        ts.isComputedPropertyName(declaration.name)) {
      limit(analysis, site, "computed-alias", "computed method name")
    } else if (target && !ts.isAccessor(declaration)) targets.push(target)
    else if (callable(declaration) && !ts.isAccessor(declaration)) {
      unresolved(analysis, site)
    } else if ((ts.isFunctionDeclaration(declaration) ||
        ts.isMethodDeclaration(declaration)) && !executable) {
      limit(analysis, site, "unresolved-external-flow",
        "ambient or declaration-only callable")
    }
    else {
      const value = initializer(analysis, declaration, site)
      if (value) work.push(value)
      else unsupportedDeclaration(analysis, declaration, site)
    }
  }
}

/** @param {Analysis} analysis @param {ts.Expression} expression */
const possibleCallback = (analysis, expression) => {
  const type = analysis.checker.getNonNullableType(
    analysis.checker.getTypeAtLocation(expression))
  if (type.getCallSignatures().length) return true
  return declarations(analysis, expression).some(declaration => {
    if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) {
      return false
    }
    const value = unwrap(declaration.initializer)
    return ts.isArrayLiteralExpression(value) ||
      ts.isObjectLiteralExpression(value) ||
      ts.isIdentifier(value) || ts.isArrowFunction(value) ||
      ts.isFunctionExpression(value)
  })
}

/** @param {Analysis} analysis @param {ts.Expression} current
 * @param {ts.Expression} reference @param {ts.Node} site */
const aliasLimit = (analysis, current, reference, site) => {
  const identity = symbol(analysis, current)
  if (identity && analysis.mutated.has(identity)) {
    limit(analysis, site, "mutable-alias", "written local binding or member")
    return true
  }
  if (current !== unwrap(reference) && ts.isCallExpression(current)) {
    limit(analysis, site, "stored-reference", "stored callable invocation")
    return true
  }
  return false
}

/** @param {Analysis} analysis @param {ts.Expression} reference
 * @param {boolean} callback */
const resolutionState = (analysis, reference, callback) => {
  /** @type {ts.Expression[]} */
  const work = [reference]
  /** @type {Span[]} */
  const targets = []
  /** @type {Set<ts.Expression>} */
  const visited = new Set()
  const contextual = callback
    ? analysis.checker.getContextualType(reference) : undefined
  const required = callback &&
    ((contextual?.getCallSignatures().length ?? 0) > 0 ||
      analysis.checker.getTypeAtLocation(reference)
        .getCallSignatures().length > 0)
  return { work, targets, visited, reference, required }
}

/** @param {Analysis} analysis @param {ts.Expression} current
 * @param {ts.Node} site @param {boolean} callback
 * @param {ReturnType<typeof resolutionState>} state */
const resolveOne = (analysis, current, site, callback, state) => {
  if (state.visited.has(current)) {
    if (!callback) unresolved(analysis, site)
    return
  }
  state.visited.add(current)
  const target = analysis.nodes.get(current)
  if (target) {
    state.targets.push(target)
    return
  }
  if (callback && !state.required && !possibleCallback(analysis, current)) {
    return
  }
  if (aliasLimit(analysis, current, state.reference, site)) return
  if (special(analysis, current, site)) return
  const selected = propertyDeclarations(analysis, current, site)
  if (!selected) return
  if (!selected.length) {
    missing(analysis, current, site, callback && !state.required)
  }
  else resolveDeclarations(analysis, selected, site, state.work, state.targets)
}

/** @param {Analysis} analysis @param {ts.Expression} reference
 * @param {ts.Node} site @param {boolean} callback @returns {Resolution} */
export const resolve = (analysis, reference, site, callback) => {
  const state = resolutionState(analysis, reference, callback)
  while (state.work.length) {
    const next = state.work.pop()
    if (!next) throw new Error("missing alias work item")
    const current = unwrap(next)
    if (callback && (ts.isObjectLiteralExpression(current) ||
        ts.isArrayLiteralExpression(current))) {
      return { targets: state.targets, aggregate: current }
    }
    resolveOne(analysis, current, site, callback, state)
  }
  return { targets: [...new Set(state.targets)] }
}

