# MacLogic2 with TPG Integration

## Overview

MacLogic2 is an educational proof assistant for learning natural deduction in propositional and first-order logic. This project integrates the Tree Proof Generator (TPG) automated tableau prover to provide automated validity checking.

## Purpose

The integration allows students to:
1. **Automatic validity feedback** - every subproblem is checked automatically as you work
2. **See countermodels** for invalid arguments - understanding why an argument fails
3. **Learn the difference** between valid and invalid reasoning through immediate feedback
4. **Avoid frustration** - invalid subproblems are flagged immediately with a dialog

## Architecture

```
MacLogic2-Quasar-main/
├── src/
│   ├── lib/
│   │   └── tpg/                    # TPG tableau prover (ES modules)
│   │       ├── index.ts            # TypeScript exports
│   │       ├── parser.js           # Formula parser
│   │       ├── formula.js          # Formula classes
│   │       ├── prover-bundle.js    # Prover & model finder
│   │       ├── array.js            # Utility extensions
│   │       └── utils.js            # Debug logging
│   │
│   └── components/
│       └── MacLogicConstructor/
│           ├── prover/             # Integration layer
│           │   ├── types.ts        # TypeScript interfaces
│           │   ├── ast-to-tpg.ts   # AST conversion
│           │   ├── tpg-wrapper.ts  # Async API wrapper
│           │   └── index.ts        # Exports
│           │
│           └── dialogs/
│               └── CountermodelDisplay.vue   # New: formats countermodels
│
│   └── layouts/
│       └── MainLayout2.vue           # Modified: automatic validity checking
```

## Key Components

### TPG Prover (`src/lib/tpg/`)

The Tree Proof Generator uses the **tableau method** (semantic trees) to determine validity:
- Attempts to find a closed tableau (proof) for the sequent
- If no closed tableau exists, uses DPLL-based modelfinder to construct a countermodel
- Uses **free-variable optimization** with unification for efficiency

### Model Finder (`prover-bundle.js`)

When a sequent is invalid, the modelfinder constructs a minimal countermodel:
- **DPLL algorithm** with backtracking and unit propagation
- **Iterative deepening** - starts with domain size 1, expands as needed
- **Skolemization and CNF conversion** for systematic search
- **Term interpretation** - assigns domain elements to function terms
- **Dual-format extraction** - handles both DPLL format (`F[0] -> true`) and branch-based format (`F -> [[0]]`)
- Produces the **smallest possible countermodel** that falsifies the sequent
- **Internal symbol filtering** - removes internal symbols (e.g., `I`, `Z`-prefixed) from display

### AST Converter (`prover/ast-to-tpg.ts`)

Translates MacLogic's internal formula representation to TPG's input format:

| MacLogic AST | TPG String |
|--------------|------------|
| `con("and", [A, B])` | `(A ∧ B)` |
| `con("or", [A, B])` | `(A ∨ B)` |
| `con("imp", [A, B])` | `(A → B)` |
| `con("iff", [A, B])` | `(A ↔ B)` |
| `con("not", [A])` | `¬A` |
| `con("forall", [x, P])` | `∀x(P)` |
| `con("exists", [x, P])` | `∃x(P)` |
| `con("absurd")` (⋏) | `(Zfalsum ∧ ¬Zfalsum)` |
| `con("taut")` | `(Zverum ∨ ¬Zverum)` |

**Distinct Constants Constraint**: The converter automatically extracts all individual constants (a, b, c, ...) from the formula and adds inequality constraints as premises:
- If a formula contains constants `a` and `b`, the TPG input includes `¬(a = b)` as a premise
- This enforces the **standard interpretation** where distinct constant symbols denote distinct objects
- For example, `|= Fa → Fb` becomes `¬(a = b) |= Fa → Fb`

### Validity Wrapper (`prover/tpg-wrapper.ts`)

Provides a clean Promise-based API:

```typescript
const result = await checkValidity('P, P → Q |= Q');
// result: { valid: true }

const result2 = await checkValidity('P |= Q');
// result2: { valid: false, counterModel: { domain: [0], predicates: { P: true, Q: false } } }
```

### UI Components

**Automatic Validity Indicator**: Chips displayed below the current problem:
- **Checking...** (grey): Proof search in progress
- **Valid** (green with ✓): Sequent is provable
- **Invalid** (red with ✗): Sequent cannot be proven
- **possibly invalid** (yellow): Timeout - validity could not be determined in 10 seconds (may require infinite countermodel)

**Invalid Subproblem Dialog**: Modal dialog that appears automatically when invalid:
- Warning icon and message explaining the sequent is not valid
- CountermodelDisplay showing why the argument fails
- Dismiss button to continue working
- **Run button is disabled while checking** (grey "Checking...") - prevents premature tactic execution
- **Run button is disabled when definitely invalid** (red) - forces user to backtrack
- **Run button remains enabled for unknown status** (yellow "possibly invalid") - user may proceed with caution

**CountermodelDisplay**: Textbook-style tables showing:
- **Propositional predicates**: 2-row table with names on top, ⊤/⊥ values below
- **Monadic predicates**: Table with Greek letters (α, β, γ, ...) as rows, predicates as columns, +/− in cells
- **Binary relations**: Adjacency matrix for each relation with relation symbol in upper-left corner
- **Higher-arity predicates (arity > 2)**: Extension notation with explicit domain, e.g., `Ext(T): { ⟨α, β, α⟩ }`
- **Constants**: Standard interpretation enforced (a=α, b=β, c=γ) — constants always denote distinct objects
- **Functions**: `f: { α ↦ β, β ↦ α }`
- **Domain mapping**: Greek letters are assigned based on constants (a's value → α, b's value → β, etc.)

Example monadic table:
```
    | F | G | H |
----|---|---|---|
  α | + | + | − |
  β | + | − | + |
  γ | − | − | + |
```

Example relation table:
```
  R | α | β | γ |
----|---|---|---|
  α | − | + | − |
  β | − | + | + |
  γ | − | − | − |
```

Example ternary predicate (for formula with constants a, b):
```
Domain: { α, β }
Ext(T): { ⟨α, β, α⟩ }
```
Here a=α and b=β are guaranteed distinct by the standard interpretation constraint.

### Informative Rule Labels

All Sequent and Theorem rules (except Lemma) display their actual logical form:

| Rule Type | Example Labels |
|-----------|----------------|
| Quantifier Shift | `QS: (∀x)~φx ⊢ ~(∃x)φx` |
| Alphabetic Variance | `AV: (∀x)φ ⊢ (∀y)φ[y/x]` |
| De Morgan | `DeM: ~(A & B) ⊢ ~A ∨ ~B` |
| PMI | `PMI: A ⊢ B → A` |
| Implication | `Imp: A → B ⊢ ~A ∨ B` |
| Negated Implication | `Neg-Imp: ~(A → B) ⊢ A & ~B` |
| Distribution | `Dist: A & (B ∨ C) ⊢ (A & B) ∨ (A & C)` |
| Commutativity | `Com: A & B ⊢ B & A` |
| Selective DN | `SDN: ~~A & B ⊢ A & B` |
| Basic | `DS: A ∨ B, ~A ⊢ B`, `MT: A → B, ~B ⊢ ~A` |
| Theorems | `LEM: ⊢ A ∨ ~A`, `EFQ: ⋏ ⊢ A` |

### Context-Sensitive Tactic Display

The rule panel automatically adapts to the current problem:
- **Propositional problems**: Only sentential rules are shown (no ∀I, ∀E, ∃I, ∃E, QS, or AV)
- **First-order problems**: Full rule set including quantifier rules
- Detection is automatic based on whether the current subproblem contains quantifiers
- Updates dynamically as the proof progresses

## Usage

1. Open MacLogic2 and select or enter a problem
2. **Validity is checked automatically** - watch the indicator chip
3. If **Valid**: proceed with manual proof construction
4. If **Invalid**: a dialog appears with the countermodel - examine it to understand why
5. As you work through subproblems, each one is automatically checked

## Supported Logic

- **Propositional Logic**: All connectives (¬, ∧, ∨, →, ↔)
- **First-Order Logic**: Universal (∀) and existential (∃) quantifiers
- **Predicates**: Any arity (0-ary propositions, monadic predicates, binary relations, ternary+ relations)
- **Functions**: Function symbols with any arity
- **Constants**: Individual constants

## Test Formulas for Domain Sizes

Existential quantifiers do **not** require distinct witnesses—variables can be assigned to the same domain element. To force a specific minimum domain size, add asymmetry constraints.

**3-element formula** (no distinctness enforced):
```
(∃x)(∃y)(∃z)(∃u)(∃v)(Sxy & (Syz & (Szu & (Suv & (Svx & (~Sxx & (~Syy & (~Szz & (~Suu & ~Svv)))))))))
```
Satisfiable with x=α, y=β, z=γ, u=α, v=β (variables repeat).

**5-element formula** (asymmetry forces distinctness):
```
(∃x)(∃y)(∃z)(∃u)(∃v)(Sxy & (Syz & (Szu & (Suv & (Svx & (~Syx & (~Szy & (~Suz & (~Svu & (~Sxv & (~Sxx & (~Syy & (~Szz & (~Suu & ~Svv))))))))))))))
```
The no-back-edges constraints (`~Syx`, `~Szy`, etc.) make any variable collision produce a contradiction, requiring exactly 5 distinct domain elements.

## Technical Notes

- Timeout: 10 seconds default - shows "possibly invalid" if validity cannot be determined (some formulas require infinite countermodels)
- **Session caching**: Validity results are cached per-session; if a problem timed out once, subsequent checks return immediately without re-running the proof search
- The prover runs asynchronously to keep the UI responsive
- **Greek letter domain**: Countermodels display domain elements as α, β, γ, δ, ... (mapped based on which constants denote them)
- **Standard constant interpretation**: Constants a, b, c, ... are guaranteed to denote α, β, γ, ... respectively. This is enforced by automatically adding inequality constraints (a≠b, a≠c, b≠c, etc.) as premises when checking validity.
- **Distinct constants**: All individual constants in a formula are required to denote distinct objects. The prover extracts constants from the AST and generates `¬(a = b)` premises for each pair.
- Modal logic support is available in TPG but not yet exposed in the UI
- **Absurd handling**: The falsum symbol ⋏ is converted to a contradiction `(Zfalsum ∧ ¬Zfalsum)` so TPG correctly identifies sequents with ⋏ in assumptions as valid (ex falso quodlibet)
- **Minimal countermodels**: The DPLL-based modelfinder finds the smallest domain that falsifies the sequent through iterative deepening (starts at domain size 1, expands only when necessary)
- **Fast modelfinder convergence**: The modelfinder runs 100 steps per prover step for faster model discovery, especially for formulas with many constants
- **Extended modelfinder search**: For complex formulas, the modelfinder continues searching for minimal models even after the tableau step limit (50,000) is reached
- **Tableau completion check**: The prover only returns "possibly invalid" when both the tableau has completed (no more expansion possible) and the modelfinder has exhausted its search space; this prevents valid formulas from being incorrectly flagged
- **ES Module compatibility**: Uses explicit `arrayToString()` helper for consistent array formatting across module environments
- **Robust countermodel extraction**: `getExtensions()` handles multiple internal data formats to ensure predicates display correctly
- **DPLL-only countermodels**: Only countermodels produced by the DPLL modelfinder are trusted; if DPLL cannot find a finite model, the result is shown as "possibly invalid" (unknown) instead of "Invalid"

## Deployment

The app is configured to deploy to `fitelson.org/ml2/`.

**Build:**
```bash
NODE_OPTIONS=--openssl-legacy-provider npx quasar build
```

**Upload:**
Manual upload by user (do not attempt automated rsync/scp deployment).

The build outputs to the `ml2/` folder (configured via `distDir` in `quasar.conf.js`).

## Dependencies

- Vue 3 with Composition API
- Quasar Framework
- TypeScript
- Coastline library (for AST manipulation)
- Parsimmon (for input parsing)

## Credits

- **MacLogic**: Educational proof assistant
- **TPG (Tree Proof Generator)**: Automated tableau prover by Wolfgang Schwarz
