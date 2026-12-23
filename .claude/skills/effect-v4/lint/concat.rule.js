import ts from "typescript"

const isStringLike = (checker, type, seen = new Set()) => {
  if (seen.has(type)) return false
  seen.add(type)
  if (type.flags & ts.TypeFlags.StringLike) return true
  if (type.isUnion() || type.isIntersection()) {
    return type.types.some(member => isStringLike(checker, member, seen))
  }
  if (type.flags & ts.TypeFlags.TypeParameter) {
    const constraint = checker.getBaseConstraintOfType(type)
    return constraint !== undefined && isStringLike(checker, constraint, seen)
  }
  return false
}

export const concatRule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      concat: "Join strings with String.ReducerConcat.combineAll([...]), or a template literal with text and string expressions.",
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices
    const checker = services.program.getTypeChecker()
    const stringOperand = node =>
      isStringLike(checker, checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(node)))
    const check = node => {
      if (stringOperand(node.left) || stringOperand(node.right)) {
        context.report({ node, messageId: "concat" })
      }
    }
    return {
      "BinaryExpression[operator='+']": check,
      "AssignmentExpression[operator='+=']": check,
    }
  },
}
