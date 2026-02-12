# Changelog

All notable changes to MacLogic2 are documented in this file.

## [Unreleased]

### Added

#### Informative Rule Labels for Sequents and Theorems

- **Descriptive rule button labels**: All Sequent and Theorem rules (except Lemma) now display their actual logical form instead of cryptic abbreviations
  - QS rules: `QS: (∀x)~φx ⊢ ~(∃x)φx`, `QS: ~(∃x)φx ⊢ (∀x)~φx`, etc.
  - AV rules: `AV: (∀x)φ ⊢ (∀y)φ[y/x]`, `AV: (∃x)φ ⊢ (∃y)φ[y/x]`
  - DeM rules: `DeM: ~(A & B) ⊢ ~A ∨ ~B`, `DeM: ~A ∨ ~B ⊢ ~(A & B)`, etc.
  - PMI rules: `PMI: A ⊢ B → A`, `PMI: ~A ⊢ A → B`
  - Imp rules: `Imp: A → B ⊢ ~A ∨ B`, `Imp: ~A ∨ B ⊢ A → B`
  - Neg-Imp rules: `Neg-Imp: ~(A → B) ⊢ A & ~B`, `Neg-Imp: A & ~B ⊢ ~(A → B)`
  - Dist rules: `Dist: A & (B ∨ C) ⊢ (A & B) ∨ (A & C)`, etc.
  - Com rules: `Com: A & B ⊢ B & A`, `Com: A ∨ B ⊢ B ∨ A`, `Com: A ↔ B ⊢ B ↔ A`
  - SDN rules: `SDN: ~~A & B ⊢ A & B`, etc. (all selective double negation variants)
  - Basic rules: `DS: A ∨ B, ~A ⊢ B`, `MT: A → B, ~B ⊢ ~A`, `DN+: A ⊢ ~~A`
  - Theorems: `LEM: ⊢ A ∨ ~A`, `EFQ: ⋏ ⊢ A`

- **Updated in both files**:
  - `src/components/MacLogicConstructor/interfaces/maclogic_ii_display.ts` - main `tactic_to_display` method
  - `src/layouts/MainLayout2.vue` - `constant_name_ml_reason` function for proof display

#### Context-Sensitive Tactic Display

- **Automatic tactic filtering based on problem type** (`MainLayout2.vue`, `ast-to-tpg.ts`)
  - Propositional problems show only sentential rules (no ∀I, ∀E, ∃I, ∃E, QS, or AV rules)
  - First-order problems (containing quantifiers) show the full rule set
  - Detection is automatic via new `sequentHasQuantifiers()` function in `ast-to-tpg.ts`
  - Updates dynamically as the current subproblem changes during proof construction

- **New function `sequentHasQuantifiers()`** (`ast-to-tpg.ts`)
  - Recursively checks if a sequent's assumptions or conclusion contain any quantifiers
  - Helper function `astHasQuantifiers()` traverses the AST looking for ∀ or ∃

#### Standard Interpretation for Constants

- **Distinct constants constraint**: Individual constants (a, b, c, ...) are now enforced to denote distinct objects
  - The prover automatically extracts all constants from formulas and adds inequality premises
  - For a formula with constants `a` and `b`, the TPG input includes `¬(a = b)` as a premise
  - This enforces the standard interpretation where a=α, b=β, c=γ, etc.
  - Example: `|= Fa → Fb` becomes `¬(a = b) |= Fa → Fb`

- **Constant extraction from AST** (`ast-to-tpg.ts`)
  - New `extractConstants()` function traverses the AST to find all individual constants
  - Correctly handles bound variables (quantified variables are not constants)
  - Constants are single lowercase letters (a-z) that appear as terms in predicates

- **Inequality constraint generation** (`ast-to-tpg.ts`)
  - New `generateInequalityConstraints()` function creates `¬(a = b)` premises for all constant pairs
  - Constraints are automatically added to the TPG input in `sequentToTpgInput()`

#### Automated Proof Verification via TPG Integration

- **Session caching for validity results** (`tpg-wrapper.ts`)
  - Validity results are cached by TPG input string to avoid re-running expensive proof searches
  - If a problem timed out once, subsequent checks return the cached result immediately
  - Cache is per-session (cleared on page reload)
  - Console shows "TPG cache hit" when using cached results

- **Automatic validity checking** on the main proof page
  - Validity is checked automatically whenever the current subproblem changes
  - Visual indicator chips show status: "Checking..." (grey), "Valid" (green), "Invalid" (red), "possibly invalid" (yellow)
  - No button required - always on by default

- **Invalid Subproblem Dialog**
  - Automatically appears when a subproblem is determined to be invalid
  - Shows warning message explaining the sequent cannot be proven
  - Displays countermodel showing why the argument fails
  - Dismissible with "Dismiss" button

- **TPG Library Integration** (`src/lib/tpg/`)
  - Adapted Tree Proof Generator (TPG) tableau prover as ES modules
  - `index.ts` - TypeScript entry point with exports
  - `utils.js` - Debug logging utilities
  - `array.js` - Array prototype extensions
  - `formula.js` - Formula representation classes (AtomicFormula, BinaryFormula, NegatedFormula, QuantifiedFormula, ModalFormula)
  - `parser.js` - Input parser for TPG formula syntax
  - `prover-bundle.js` - Tableau prover, model finder, and tree data structures

- **Prover Integration Layer** (`src/components/MacLogicConstructor/prover/`)
  - `types.ts` - TypeScript interfaces for ValidityResult and CountermodelData
  - `ast-to-tpg.ts` - Converts MacLogic's lambda-pi AST to TPG input string format
  - `tpg-wrapper.ts` - Promise-based async API wrapping TPG's callback-based prover
  - `index.ts` - Module exports

- **Validity Check UI Components** (`src/components/MacLogicConstructor/dialogs/`)
  - `CountermodelDisplay.vue` - Formatted table showing countermodel details
    - Domain elements (hidden for propositional logic problems)
    - Predicate extensions using ⊤/⊥ symbols for truth values
    - Constant interpretations
    - Function symbol mappings
    - World sets (for modal logic)

### Changed

- **MainLayout2.vue**
  - Added automatic validity checking via `watch` on current problem
  - Added validity indicator chips (Checking.../Valid/Invalid)
  - Added Invalid Subproblem Dialog with CountermodelDisplay
  - Imported validity checker and AST-to-TPG converter

- **ast-to-tpg.ts**
  - Added direct detection for `absurd` (⋏) constant - converts to `(Zfalsum ∧ ¬Zfalsum)`
  - Added direct detection for `taut` constant - converts to `(Zverum ∨ ¬Zverum)`
  - Fixes issue where sequents with ⋏ in assumptions are correctly identified as valid (ex falso quodlibet)

- **quasar.conf.js** - Deployment configuration
  - Added `publicPath: '/ml2/'` for deployment to fitelson.org/ml2/
  - Added `distDir: 'ml2'` to output build files to `ml2/` folder

- **CountermodelDisplay.vue** - Complete redesign of countermodel presentation
  - **Greek letters for domain elements**: Uses α, β, γ, δ, ... instead of 0, 1, 2, ...
  - **Constant-based domain mapping**: Domain elements are labeled based on which constants denote them (a's value → α, b's value → β, etc.)
  - **Standard constant interpretation**: Guarantees a=α, b=β, c=γ, etc. (enforced by distinct constants constraint)
  - **Propositional predicates table**: 2-row table with predicate names on top, ⊤/⊥ values below
  - **Monadic predicates table**: Textbook-style table with domain elements as rows, predicates as columns, +/− cells
  - **Binary relations as adjacency matrices**: Each relation gets its own n×n table with +/− cells, relation symbol in upper-left
  - **Higher-arity predicates (arity > 2)**: Displayed as `Ext(T): { ⟨α, α, α⟩, ⟨α, β, γ⟩ }` with explicit domain shown
  - **Domain display for n-ary predicates**: When only higher-arity predicates exist, domain is shown explicitly (e.g., `Domain: { α, β }`)
  - **Non-italic predicate names**: Predicate letters in countermodel displays use regular (non-italic) Times New Roman for clarity
  - **Fallback raw display**: Shows raw countermodel data when no formatted display is available (for debugging)
  - Uses Times New Roman font for predicate names and Greek letters

- **ProblemEntryDialog.vue**
  - Removed "Check Validity" button (now automatic on main page)
  - Removed ValidityCheckDialog integration

### Removed

- **ValidityCheckDialog.vue** - No longer needed since validity checking is automatic

### Technical Details

- TPG prover uses free-variable tableau method with unification
- Supports propositional logic and first-order logic (FOL)
- 10-second default timeout for proof search
- Only DPLL-produced countermodels are trusted; if DPLL cannot find a finite model, shows "possibly invalid" (unknown)
- Countermodels are automatically extracted when sequent is invalid

- **prover-bundle.js**
  - Ported full DPLL-based modelfinder from original TPG
  - ModelFinder uses iterative deepening: starts with small domains, expands on backtrack
  - Model class handles term interpretation, clause simplification, and redundancy detection
  - Produces minimal countermodels for FOL formulas

### Model Finding Algorithm

The modelfinder uses a DPLL-based search algorithm:
1. **Skolemization**: Convert formulas to Skolem normal form
2. **CNF Conversion**: Transform to conjunctive normal form
3. **Iterative Deepening**: Start with domain size 1, expand on failure
4. **Term Interpretation**: Assign domain elements to terms systematically
5. **Unit Propagation**: Simplify clauses as assignments are made
6. **Backtracking**: On conflict, try next interpretation or expand domain

This produces minimal countermodels - the smallest domain that falsifies the sequent.

### Bug Fixes

- **prover-bundle.js**
  - Fixed `getExtensions()` to handle both DPLL format (`F[0] -> true`) and branch-based format (`F -> [[0]]`)
  - Added `arrayToString()` helper to ensure consistent array formatting across ES module environments
  - Fixed countermodel extraction for FOL formulas where predicates weren't being displayed correctly
  - Internal symbols (like `I` used by modelfinder) are now filtered from countermodel display
  - **Fixed minimal model finding**: Removed premature `buildFromBranch` fallback that was bypassing DPLL iterative deepening
  - Added `domainLimitReached` flag to properly signal when modelfinder exhausts search space
  - DPLL modelfinder now runs to completion before falling back to branch-based extraction
  - **Fixed non-minimal models for complex formulas**: Increased `maxSteps` from 2000 to 50000
  - Added `modelfindLoop` for extended modelfinder search when tableau step limit is reached
  - Branch-based extraction now only used as last resort (domain limit of 10 or extended step limit)
  - Fixed issue where complex FOL formulas were producing 20+ element models instead of minimal 4-element models

- **tpg-wrapper.ts**
  - Added filtering of internal symbols (`I`, `Z`-prefixed) from countermodel output
  - Added console logging for countermodel debugging (domain, interpretation, extensions)

- **CountermodelDisplay.vue**
  - Fixed missing display for ternary and higher-arity predicates (arity > 2)
  - Previously only propositional, monadic, and binary predicates were rendered; n-ary predicates with n > 2 produced empty countermodel displays

- **ast-to-tpg.ts**
  - Fixed unused variable warning by using `[, ast]` destructuring instead of `[_id, ast]`

- **Timeout handling for validity checking**
  - Default timeout reduced from 30 seconds to 10 seconds
  - Timeout now shows yellow "possibly invalid" chip instead of incorrectly claiming "Invalid"
  - Invalid Subproblem Dialog no longer appears on timeout
  - Prevents false countermodels for formulas that require infinite models (e.g., transitive closure properties)

- **types.ts**
  - `ValidityResult.valid` now allows `null` for unknown/timeout status
  - Added `timeout?: boolean` field to indicate timeout occurred

- **tpg-wrapper.ts**
  - Timeout returns `valid: null, timeout: true` instead of `valid: false`

- **MainLayout2.vue**
  - Added yellow "possibly invalid" chip for unknown/timeout validity status
  - Invalid dialog only shown when `valid === false` (not on timeout/unknown)
  - **Run button disabled while checking** (grey "Checking...") - prevents premature tactic execution
  - **Run button disabled when definitely invalid** (red) - forces user to backtrack
  - **Run button enabled for unknown status** (yellow "possibly invalid") - user may proceed with caution
  - Enter key on tactic radio buttons also respects the invalid check

- **tpg-wrapper.ts**
  - Only trust DPLL-produced countermodels; if DPLL cannot find a finite model, return unknown status
  - Removed `buildFromBranch` fallback entirely - prevents bogus large countermodels for formulas requiring infinite models

- **MainLayout2.vue**
  - **Fixed race condition** in validity checking: added generation counter to ignore stale results from concurrent checks
  - Added watch on `validityResult` to ensure dialog closes when result changes from invalid to unknown
  - Removed unused props (`clear_selection`, `show_custom_problem_dialog`) passed to ProblemBrowser that were causing Vue warnings

- **ast-to-tpg.ts**
  - **Fixed internal type declarations polluting TPG input**: Added `isInternalType()` filter to skip type constants (`i`, `o`) when converting sequent assumptions to TPG format
  - Previously, internal type declarations were being converted to `I` in the TPG input string, causing parsing issues and slower proof search

- **prover-bundle.js**
  - **Fixed slow model finding for multi-constant formulas**: Modelfinder now runs 100 steps per prover step instead of 1
  - This dramatically improves performance for formulas with many constants (e.g., 6+ constants with 15 inequality constraints)
  - **Fixed valid formulas being marked as "possibly invalid"**: Domain limit check now only returns unknown when BOTH the tableau is complete AND the modelfinder exhausted its search
  - Previously, if modelfinder hit domain limit before tableau closed the tree, valid formulas would incorrectly show as "possibly invalid"
  - Previously, multiple concurrent validity checks could cause the dialog to show "Invalid" while the chip showed "possibly invalid" (yellow)

### Test Formulas for Countermodel Domain Sizes

When testing the modelfinder's ability to produce minimal countermodels, note that existential quantifiers do **not** require distinct witnesses. Variables can be assigned to the same domain element.

**Example - 5-cycle without distinctness (satisfiable with 3 elements):**
```
(∃x)(∃y)(∃z)(∃u)(∃v)(Sxy & (Syz & (Szu & (Suv & (Svx & (~Sxx & (~Syy & (~Szz & (~Suu & ~Svv)))))))))
```
This can be satisfied with domain {α, β, γ} using x=α, y=β, z=γ, u=α, v=β, since variables can repeat.

**Example - 5-cycle WITH distinctness (requires exactly 5 elements):**
```
(∃x)(∃y)(∃z)(∃u)(∃v)(Sxy & (Syz & (Szu & (Suv & (Svx & (~Syx & (~Szy & (~Suz & (~Svu & (~Sxv & (~Sxx & (~Syy & (~Szz & (~Suu & ~Svv))))))))))))))
```
The added asymmetry constraints (`~Syx & ~Szy & ~Suz & ~Svu & ~Sxv`) prevent variable collisions:
- If x=z: Syz=Syx but ~Syx required → contradiction
- If x=u: Suv=Sxv but ~Sxv required → contradiction
- If y=v: Svx=Syx but ~Syx required → contradiction
- All 10 possible collisions lead to contradictions, forcing 5 distinct elements.

**Invalid argument requiring 5-element countermodel:**
```
⊢ ~(∃x)(∃y)(∃z)(∃u)(∃v)(Sxy & (Syz & (Szu & (Suv & (Svx & (~Syx & (~Szy & (~Suz & (~Svu & (~Sxv & (~Sxx & (~Syy & (~Szz & (~Suu & ~Svv))))))))))))))
```
The countermodel must exhibit a 5-element directed cycle to falsify the negation.
