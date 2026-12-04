// Helpers every lint rule module shares: the shape of one
// no-restricted-syntax entry and the assembly of a rule's option array.

export const message = (selector, text) => ({ selector, message: text })

export const noRestrictedSyntax = (...groups) => ["error", ...groups.flat()]
