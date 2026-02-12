// AST to TPG String Converter
// Converts MacLogic's lambda-pi AST formulas to TPG input format

import { Ast, Application, Constant, Variable } from 'coastline/src/lambda_pi/ast';
import { unify_clauses } from 'coastline/src/unification/first_order_match_clauses';
import {
  match_and,
  match_or,
  match_imp,
  match_iff,
  match_not,
  match_forall,
  match_exists,
  match_absurd,
  match_taut
} from '../fol';
import { Sequent } from 'coastline/src/construction/sequent';
import { ml_wrapped } from '../ml_wrapped';
import { unwrap_ml } from '../unwrap_ml';

/**
 * Convert a MacLogic AST formula to TPG input string format.
 * TPG expects formulas using these operators: ∧ ∨ → ↔ ¬ ∀ ∃
 */
export function astToTpgString(ast: Ast): string {
  // Unwrap ml(...) wrapper if present
  const unwrapped = ml_wrapped(ast) ? unwrap_ml(ast) : ast;

  // Direct check for absurd/taut constants (match functions don't always work due to unification issues)
  const unwrappedId = typeof unwrapped === 'object' && unwrapped !== null && 'id' in unwrapped ? (unwrapped as {id: string}).id : null;

  if (unwrappedId === 'absurd') {
    // Convert absurd (⋏) to a contradiction that TPG understands
    return '(Zfalsum ∧ ¬Zfalsum)';
  }

  if (unwrappedId === 'taut') {
    // Convert taut to a tautology that TPG understands
    return '(Zverum ∨ ¬Zverum)';
  }

  return unify_clauses(unwrapped, [
    // These are kept as fallbacks but the direct checks above should handle most cases
    match_absurd(() => '(__FALSUM__ ∧ ¬__FALSUM__)'),
    match_taut(() => '(__VERUM__ ∨ ¬__VERUM__)'),
    match_not((x) => `¬${wrapIfComplex(astToTpgString(x))}`),
    match_and((l, r) => `(${astToTpgString(l)} ∧ ${astToTpgString(r)})`),
    match_or((l, r) => `(${astToTpgString(l)} ∨ ${astToTpgString(r)})`),
    match_imp((l, r) => `(${astToTpgString(l)} → ${astToTpgString(r)})`),
    match_iff((l, r) => `(${astToTpgString(l)} ↔ ${astToTpgString(r)})`),
    match_forall((v, b) => `∀${v.id}${wrapIfComplex(astToTpgString(b))}`),
    match_exists((v, b) => `∃${v.id}${wrapIfComplex(astToTpgString(b))}`),
  ], () => atomicToTpg(unwrapped));
}

/**
 * Convert an atomic formula (predicate application or propositional variable) to TPG format.
 */
function atomicToTpg(ast: Ast): string {
  // Check if it's a simple variable (propositional letter)
  if (ast instanceof Variable) {
    // Capitalize for TPG format (propositional letters are uppercase)
    return capitalizeFirst(ast.id);
  }

  // Check if it's an application (predicate with arguments)
  if (ast instanceof Application) {
    const { head, args } = flattenApplication(ast);

    if (head instanceof Variable) {
      const predName = capitalizeFirst(head.id);
      if (args.length === 0) {
        // Propositional letter
        return predName;
      }
      // Predicate with terms
      const termStr = args.map(termToTpg).join('');
      return predName + termStr;
    }

    if (head instanceof Constant) {
      // Shouldn't reach here for standard formulas after unify_clauses
      return capitalizeFirst(head.id);
    }
  }

  // Fallback: treat as propositional letter
  if (ast instanceof Constant) {
    return capitalizeFirst(ast.id);
  }

  throw new Error(`Cannot convert AST to TPG format: ${JSON.stringify(ast)}`);
}

/**
 * Convert a term to TPG format.
 * Individual constants are lowercase, variables are lowercase.
 */
function termToTpg(term: Ast): string {
  if (term instanceof Variable) {
    return term.id.toLowerCase();
  }

  if (term instanceof Constant) {
    return term.id.toLowerCase();
  }

  if (term instanceof Application) {
    const { head, args } = flattenApplication(term);
    if (head instanceof Variable || head instanceof Constant) {
      const funcName = (head instanceof Variable ? head.id : head.id).toLowerCase();
      if (args.length > 0) {
        return `${funcName}(${args.map(termToTpg).join(',')})`;
      }
      return funcName;
    }
  }

  return String(term);
}

/**
 * Flatten nested applications into head + args.
 */
function flattenApplication(app: Ast): { head: Ast; args: Ast[] } {
  const args: Ast[] = [];
  let current: Ast = app;
  while (current instanceof Application) {
    args.unshift(current.arg);
    current = current.head;
  }
  return { head: current, args };
}

/**
 * Wrap string in parentheses if it contains operators (is complex).
 */
function wrapIfComplex(s: string): string {
  // Already has outer parens or is atomic
  if (s.startsWith('(') || s.startsWith('∀') || s.startsWith('∃') || s.startsWith('¬')) {
    return s;
  }
  // Contains operators - needs wrapping
  if (s.includes('∧') || s.includes('∨') || s.includes('→') || s.includes('↔')) {
    return `(${s})`;
  }
  return s;
}

/**
 * Capitalize the first character of a string.
 */
function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Extract all individual constants from an AST.
 * Constants are lowercase single letters (a-z) that appear as terms in predicates.
 */
function extractConstants(ast: Ast, boundVars: Set<string> = new Set()): Set<string> {
  const constants = new Set<string>();

  // Unwrap ml(...) wrapper if present
  const unwrapped = ml_wrapped(ast) ? unwrap_ml(ast) : ast;

  // Handle variables (could be propositional or individual constant)
  if (unwrapped instanceof Variable) {
    // Single lowercase letter not bound by a quantifier = individual constant
    const id = unwrapped.id;
    if (id.length === 1 && id >= 'a' && id <= 'z' && !boundVars.has(id)) {
      constants.add(id);
    }
    return constants;
  }

  // Handle constants
  if (unwrapped instanceof Constant) {
    return constants; // Logical constants like 'absurd', 'taut' are not individual constants
  }

  // Handle applications (predicates, connectives, quantifiers)
  if (unwrapped instanceof Application) {
    // Check for quantifiers which bind variables
    const forallMatch = unify_clauses(unwrapped, [
      match_forall((v, b) => ({ var: v, body: b }))
    ], () => null);

    if (forallMatch) {
      const newBoundVars = new Set(boundVars);
      newBoundVars.add(forallMatch.var.id);
      return extractConstants(forallMatch.body, newBoundVars);
    }

    const existsMatch = unify_clauses(unwrapped, [
      match_exists((v, b) => ({ var: v, body: b }))
    ], () => null);

    if (existsMatch) {
      const newBoundVars = new Set(boundVars);
      newBoundVars.add(existsMatch.var.id);
      return extractConstants(existsMatch.body, newBoundVars);
    }

    // For other applications, recurse into head and arg
    const headConstants = extractConstants(unwrapped.head, boundVars);
    const argConstants = extractConstants(unwrapped.arg, boundVars);
    for (const c of headConstants) constants.add(c);
    for (const c of argConstants) constants.add(c);
  }

  return constants;
}

/**
 * Generate inequality constraints for all pairs of constants.
 * Returns strings like "¬(a = b)" for TPG format.
 */
function generateInequalityConstraints(constants: Set<string>): string[] {
  const constraints: string[] = [];
  const sortedConstants = [...constants].sort();

  for (let i = 0; i < sortedConstants.length; i++) {
    for (let j = i + 1; j < sortedConstants.length; j++) {
      // TPG format for inequality: ¬(a = b) or just a ≠ b
      constraints.push(`¬(${sortedConstants[i]} = ${sortedConstants[j]})`);
    }
  }

  return constraints;
}

/**
 * Convert a MacLogic Sequent to TPG input format.
 * Format: "Premise1, Premise2, ... |= Conclusion"
 *
 * Automatically adds inequality constraints for all distinct constants
 * to enforce the standard interpretation where a≠b, a≠c, b≠c, etc.
 */
/**
 * Check if an AST is an internal type declaration rather than a formula.
 * Internal types like 'i' (individual type) and 'o' (proposition type) should be skipped.
 */
function isInternalType(ast: Ast): boolean {
  if (ast instanceof Constant) {
    // 'i' is the individual type, 'o' is the proposition type
    return ast.id === 'i' || ast.id === 'o';
  }
  return false;
}

export function sequentToTpgInput(sequent: Sequent): string {
  const premises: string[] = [];

  // Collect all constants from the sequent
  const allConstants = new Set<string>();

  // Convert assumptions from Ctx (RecursiveMap) to TPG premise strings
  // The assumptions map variable names to their types (formulas being assumed)
  for (const [, ast] of sequent.assumptions.entries()) {
    // Skip internal type declarations (i, o) - only include actual formulas
    if (isInternalType(ast)) {
      continue;
    }
    // Each assumption is a formula (type o)
    premises.push(astToTpgString(ast));
    // Extract constants from this assumption
    for (const c of extractConstants(ast)) {
      allConstants.add(c);
    }
  }

  const conclusion = astToTpgString(sequent.conclusion);

  // Extract constants from the conclusion
  for (const c of extractConstants(sequent.conclusion)) {
    allConstants.add(c);
  }

  // Add inequality constraints for distinct constants (standard interpretation)
  const inequalityConstraints = generateInequalityConstraints(allConstants);
  premises.push(...inequalityConstraints);

  if (premises.length === 0) {
    // No premises - just the conclusion (tautology check)
    return `|= ${conclusion}`;
  }

  return `${premises.join(', ')} |= ${conclusion}`;
}

/**
 * Check if an AST contains any quantifiers (∀ or ∃).
 */
function astHasQuantifiers(ast: Ast): boolean {
  // Unwrap ml(...) wrapper if present
  const unwrapped = ml_wrapped(ast) ? unwrap_ml(ast) : ast;

  // Check for quantifiers
  const forallMatch = unify_clauses(unwrapped, [
    match_forall(() => true)
  ], () => false);

  if (forallMatch) return true;

  const existsMatch = unify_clauses(unwrapped, [
    match_exists(() => true)
  ], () => false);

  if (existsMatch) return true;

  // Recursively check subformulas
  const subResult = unify_clauses(unwrapped, [
    match_not((x) => astHasQuantifiers(x)),
    match_and((l, r) => astHasQuantifiers(l) || astHasQuantifiers(r)),
    match_or((l, r) => astHasQuantifiers(l) || astHasQuantifiers(r)),
    match_imp((l, r) => astHasQuantifiers(l) || astHasQuantifiers(r)),
    match_iff((l, r) => astHasQuantifiers(l) || astHasQuantifiers(r)),
  ], () => false);

  return subResult;
}

/**
 * Check if a Sequent contains any quantifiers in its assumptions or conclusion.
 */
export function sequentHasQuantifiers(sequent: Sequent): boolean {
  // Check assumptions
  for (const [, ast] of sequent.assumptions.entries()) {
    if (isInternalType(ast)) continue;
    if (astHasQuantifiers(ast)) return true;
  }

  // Check conclusion
  return astHasQuantifiers(sequent.conclusion);
}

/**
 * Convert raw assumption and conclusion strings to TPG input format.
 * This is useful when you have the parsed S structures but not a full Sequent.
 */
export function stringsToTpgInput(assumptions: string[], conclusion: string): string {
  if (assumptions.length === 0) {
    return `|= ${conclusion}`;
  }
  return `${assumptions.join(', ')} |= ${conclusion}`;
}
