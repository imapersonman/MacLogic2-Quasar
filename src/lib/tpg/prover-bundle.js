/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-this-alias, @typescript-eslint/no-unused-vars, @typescript-eslint/restrict-plus-operands, quotes, @typescript-eslint/no-empty-function */
// TPG Prover Bundle - Combined prover and modelfinder as ES module
// Original: https://www.umsu.de/trees by Wolfgang Schwarz
// This file bundles the prover and modelfinder into a single ES module

import './array.js';
import { log } from './utils.js';
import { AtomicFormula, BinaryFormula, NegatedFormula, QuantifiedFormula, Formula } from './formula.js';

// Helper function to format arrays with brackets consistently
// This ensures "[0,1]" format even if Array.prototype.toString override doesn't take effect
function arrayToString(arr) {
    if (arr && arr.isArray) {
        return '[' + arr.map(function(x) {
            return (x && x.isArray) ? arrayToString(x) : String(x);
        }).join(',') + ']';
    }
    return String(arr);
}

// ============================================================================
// NODE CLASS
// ============================================================================

function Node(formula, fromRule, fromNodes) {
    if (!formula) return;
    this.formula = formula;
    this.type = formula.type;
    this.id = Node.counter++;
    this.fromRule = fromRule || null;
    this.fromNodes = fromNodes || [];
    this.used = '';
}
Node.counter = 0;

Node.prototype.getExpansionTask = function() {
    var todo = {
        nextRule: Prover[this.type],
        priority: Prover[this.type].priority,
        args: [this]
    }
    if (this.type == 'gamma' && this.formula.string.includes('∃')) {
        todo.priority -= 0.5;
    }
    else if (this.type == 'modalGamma' && this.formula.string.includes('◇')) {
        todo.priority -= 0.5;
    }
    return todo;
}

Node.prototype.copy = function() {
    var res = new Node();
    res.formula = this.formula;
    res.fromRule = this.fromRule;
    res.fromNodes = this.fromNodes.copy();
    res.type = this.type;
    res.id = this.id;
    res.used = this.used;
    return res;
}

Node.prototype.toString = function() {
    return this.formula.toString();
}

// ============================================================================
// BRANCH CLASS
// ============================================================================

function Branch(tree, nodes, literals, freeVariables, todoList, closed) {
    this.tree = tree;
    this.nodes = nodes || [];
    this.literals = literals || [];
    this.freeVariables = freeVariables || [];
    this.todoList = todoList || [];
    this.closed = closed || false;
    this.id = 'b'+(Branch.counter++)+'.';
    this.string = '';
}
Branch.counter = 0;

Branch.prototype.newVariable = function(isWorldTerm) {
    var sym = isWorldTerm ? 'ζ' : 'ξ';
    var res = sym+'1';
    for (var i=this.freeVariables.length-1; i>=0; i--) {
        if (this.freeVariables[i][0] == sym) {
            res = sym+(this.freeVariables[i].substr(1)*1+1);
            break;
        }
    }
    this.freeVariables.push(res);
    return res;
}

Branch.prototype.tryClose = function(node, dontPrune) {
    log('checking if branch can be closed with '+node);
    var complFormula = (node.formula.operator == '¬') ? node.formula.sub : node.formula.negate();
    var complNode;
    for (var i=0; i<this.nodes.length; i++) {
        if (this.nodes[i].formula.equals(complFormula)) {
            if (this.nodes[i].used || !complNode) {
                complNode = this.nodes[i];
                if (complNode.used) break;
            }
        }
    }
    if (complNode) {
        log("+++ branch closed +++");
        this.tree.closeBranch(this, node, complNode);
        if (!dontPrune) {
            this.tree.prover.pruneAlternatives(this.tree);
        }
        return true;
    }
    return false;
}

Branch.prototype.unifierAffectsOtherBranches = function(unifier) {
    for (var j=0; j<this.tree.openBranches.length; j++) {
        var branch = this.tree.openBranches[j];
        if (branch == this) continue;
        for (var i=0; i<unifier.length; i+=2) {
            if (branch.freeVariables.includes(unifier[i])) return true;
        }
    }
    return false;
}

Branch.prototype.copy = function() {
    var res = new Branch(this.tree,
                         this.nodes.copy(),
                         this.literals.copy(),
                         this.freeVariables.copy(),
                         this.todoList.copy(),
                         this.closed);
    res.string = this.string;
    return res;
}

Branch.prototype.addNode = function(node, dontSkip) {
    var addToTodo = true;
    if (this.containsFormula(node.formula)) {
        if (dontSkip) addToTodo = false;
        else return null;
    }
    this.nodes.push(node);
    this.string += (this.string ? ',' : '')+node.formula.string;
    this.tree.string = this.tree.openBranches.map(function(b) { return b.string }).join('|');
    this.tree.numNodes++;
    if (node.type == 'literal') {
        this.literals.push(node);
    }
    if (!this.closed && addToTodo) {
        this.expandTodoList(node);
    }
    node.expansionStep = this.tree.prover.step;
    log(this.tree);
    return node;
}

Branch.prototype.containsFormula = function(formula) {
    for (var i=0; i<this.nodes.length; i++) {
        if (this.nodes[i].formula.string == formula.string) return true;
    }
    return false;
}

Branch.prototype.expandTodoList = function(node) {
    var todo = node.getExpansionTask();
    if (todo.nextRule == Prover.literal &&
        this.todoList[0] && this.todoList[0].nextRule == Prover.literal) {
        this.todoList[0].args.push(node);
    }
    else {
        for (var i=0; i<this.todoList.length; i++) {
            if (todo.priority <= this.todoList[i].priority) break;
        }
        this.todoList.insert(todo, i);
    }

    if (this.tree.parser.isModal) {
        if (this.nodes.length == 1) {
            this.addAccessibilityRuleApplications();
        }
        else if (node.formula.predicate == this.tree.parser.R) {
            this.addAccessibilityRuleApplications(node);
        }
    }
}

Branch.prototype.addAccessibilityRuleApplications = function(node) {
    for (var i=0; i<this.tree.prover.accessibilityRules.length; i++) {
        var rule = this.tree.prover.accessibilityRules[i];
        var pos = this.todoList.length;
        while (pos > 0 && this.todoList[pos-1].priority >= rule.priority) pos--;
        if (node) {
            if (node.formula.terms[0] != node.formula.terms[1]
                || rule.premiseCanBeReflexive) {
                this.todoList.insert(Prover.makeTodoItem(rule, [node]), pos);
            }
        }
        else {
            if (!rule.needsPremise) {
                this.todoList.insert(Prover.makeTodoItem(rule, []), pos);
            }
        }
    }
}

Branch.prototype.getClosingUnifiers = function(node) {
    log("checking if "+node+" can be made complementary with other node on the branch");
    var nodeAtom = node.formula.sub || node.formula;
    var unifiersHash = {};
    for (var i=this.literals.length-1; i>=0; i--) {
        var otherNode = this.literals[i];
        if (otherNode == node) continue;
        if (!otherNode.formula.sub == !node.formula.sub) continue;
        var otherAtom = otherNode.formula.sub || otherNode.formula;
        if (otherAtom.predicate != nodeAtom.predicate) continue;
        var u = Formula.unifyTerms(nodeAtom.terms, otherAtom.terms);
        log("unification with "+otherNode+" "+(u===false ? "impossible" : "possible: "+u));
        if (u.isArray) {
            unifiersHash[u.toString()] = u;
        }
    }

    if (nodeAtom.predicate == '=' && node.formula.sub) {
        log("checking if "+node+" can be turned into ¬(Φ=Φ)");
        var u = Formula.unifyTerms([nodeAtom.terms[0]], [nodeAtom.terms[1]]);
        if (u.isArray) {
            log("yes: "+u);
            unifiersHash[u.toString()] = u;
        }
    }
    return Object.values(unifiersHash);
}

Branch.prototype.toString = function() {
    return this.string;
}

// ============================================================================
// TREE CLASS
// ============================================================================

function Tree(prover) {
    if (!prover) return;
    this.prover = prover;
    this.parser = prover.parser;
    this.openBranches = [new Branch(this)];
    this.closedBranches = [];
    this.numNodes = 0;
    this.skolemSymbols = [];
    this.string = "";
    this.priority = 0;
}

Tree.prototype.addInitNodes = function(initFormulasNNF) {
    var initBranch = this.openBranches[0];
    for (var i=0; i<initFormulasNNF.length; i++) {
        var node = new Node(initFormulasNNF[i]);
        initBranch.addNode(node, 'evenIfDuplicate');
        initBranch.tryClose(node);
    }
}

Tree.prototype.closeBranch = function(branch, complementary1, complementary2) {
    log('closing branch '+branch)
    branch.closed = true;
    branch.todoList = [];
    this.markUsedNodes(branch, complementary1, complementary2);
    this.openBranches.remove(branch);
    this.closedBranches.push(branch);
    log(this);
    this.pruneBranch(branch, complementary1, complementary2);
    this.string = this.openBranches.map(function(b) { return b.string }).join('|');
    var priorityBoost = Math.min(1, (this.numNodes-this.priority)/30);
    this.priority += priorityBoost*Math.max(1, 4-this.openBranches.length);
    log(this);
}

Tree.prototype.markUsedNodes = function(branch, complementary1, complementary2) {
    var ancestors = [complementary1, complementary2];
    var n;
    while ((n = ancestors.shift())) {
        if (n.used.indexOf(branch.id) == -1) {
            n.used += branch.id;
            for (var i=0; i<n.fromNodes.length; i++) {
                ancestors.push(n.fromNodes[i]);
            }
        }
    }
}

Tree.prototype.pruneBranch = function(branch, complementary1, complementary2) {
    log("pruning tree after closing branch.");
    var obranches = this.openBranches.concat(this.closedBranches);
    obranches.remove(branch);
    for (var i=branch.nodes.length-1; i>0; i--) {
        for (var j=0; j<obranches.length; j++) {
            if (obranches[j].nodes[i] &&
                obranches[j].nodes[i] != branch.nodes[i] &&
                obranches[j].nodes[i].expansionStep == branch.nodes[i].expansionStep) {
                if (branch.nodes[i].used) {
                    if (!obranches[j].closed) return;
                }
                else {
                    log("removing branch "+obranches[j].id);
                    if (obranches[j].closed) {
                        this.closedBranches.remove(obranches[j]);
                        for (var k=0; k<i; k++) {
                            branch.nodes[k].used = branch.nodes[k].used.replace(obranches[j].id, '');
                        }
                    }
                    else {
                        this.openBranches.remove(obranches[j]);
                        obranches[j].removed = true;
                    }
                    this.numNodes -= (obranches[j].nodes.length - i);
                    log(this);
                }
            }
        }
        log("checking "+branch.nodes[i]);
        if (!this.nodeIsUsed(branch.nodes[i])) {
            this.removeNode(branch, i);
        }
    }
}

Tree.prototype.nodeIsUsed = function(node) {
    if (node.used) return true;
    var branches = this.openBranches.concat(this.closedBranches);
    for (var i=0; i<branches.length; i++) {
        for (var j=0; j<branches[i].nodes.length; j++) {
            if (branches[i].nodes[j].expansionStep == node.expansionStep
                && branches[i].nodes[j].used) {
                return true;
            }
        }
    }
    return false;
}

Tree.prototype.removeNode = function(branch, index) {
    log("removing node "+branch.nodes[index]);
    var node = branch.nodes[index];
    var branches = this.openBranches.concat(this.closedBranches);
    for (var i=0; i<branches.length; i++) {
        if (branches[i].nodes[index] == node) {
            branches[i].nodes.splice(index,1);
        }
        if (node.type == 'literal') {
            branches[i].literals.remove(node);
        }
    }
    this.numNodes--;
}

Tree.prototype.closeCloseableBranches = function() {
    log('checking for branches that can be closed without unification');
    var openBranches = this.openBranches.copy();
    for (var k=0; k<openBranches.length; k++) {
        var branch = openBranches[k];
        if (branch.removed) continue;
        N1LOOP:
        for (var i=branch.nodes.length-1; i>=0; i--) {
            var n1 = branch.nodes[i];
            if (n1.formula.sub && n1.formula.sub.predicate == '='
                && [n1.formula.sub.terms[0]].equals([n1.formula.sub.terms[1]])) {
                this.closeBranch(branch, n1, n1);
                break N1LOOP;
            }
            var n1negated = (n1.formula.operator == '¬');
            for (var j=i-1; j>=0; j--) {
                var n2 = branch.nodes[j];
                if (n2.formula.operator == '¬') {
                    if (n2.formula.sub.equals(n1.formula)) {
                        this.closeBranch(branch, n1, n2);
                        break N1LOOP;
                    }
                }
                else if (n1negated && n1.formula.sub.equals(n2.formula)) {
                    this.closeBranch(branch, n1, n2);
                    break N1LOOP;
                }
            }
        }
    }
}

Tree.prototype.getNumNodes = function() {
    try {
        return this.openBranches[0].todoList[0].args.newNodes.length +
            this.numNodes;
    }
    catch {
        return this.numNodes;
    }
}

Tree.prototype.copy = function() {
    var ntree = new Tree();
    var nodemap = {}
    ntree.prover = this.prover;
    ntree.parser = this.parser;
    ntree.numNodes = this.numNodes;
    ntree.skolemSymbols = this.skolemSymbols.copy();
    ntree.openBranches = [];
    for (var i=0; i<this.openBranches.length; i++) {
        ntree.openBranches.push(copyBranch(this.openBranches[i]));
    }
    ntree.closedBranches = [];
    for (var i=0; i<this.closedBranches.length; i++) {
        ntree.closedBranches.push(copyBranch(this.closedBranches[i]));
    }
    ntree.string = this.string;
    ntree.priority = this.priority;
    return ntree;

    function copyBranch(orig) {
        var nodes = [];
        var literals = [];
        var todoList = [];
        for (var i=0; i<orig.nodes.length; i++) {
            nodes.push(copyNode(orig.nodes[i]));
        }
        for (var i=0; i<orig.literals.length; i++) {
            literals.push(nodemap[orig.literals[i].id]);
        }
        for (var i=0; i<orig.todoList.length; i++) {
            var todo = {
                nextRule: orig.todoList[i].nextRule,
                priority: orig.todoList[i].priority
            };
            todo.args = orig.todoList[i].args.map(function(n) { return nodemap[n.id] });
            todoList.push(todo);
        }
        var b = new Branch(ntree, nodes, literals,
                           orig.freeVariables.copy(),
                           todoList, orig.closed);
        b.id = orig.id;
        b.string = orig.string;
        return b;
    }

    function copyNode(orig) {
        if (nodemap[orig.id]) return nodemap[orig.id];
        var n = new Node();
        n.formula = orig.formula;
        n.fromRule = orig.fromRule;
        n.fromNodes = [];
        for (var i=0; i<orig.fromNodes.length; i++) {
            n.fromNodes.push(nodemap[orig.fromNodes[i].id]);
        }
        n.type = orig.type;
        n.expansionStep = orig.expansionStep;
        n.used = orig.used;
        n.id = orig.id;
        n.instanceTerm = orig.instanceTerm;
        nodemap[orig.id] = n;
        return n;
    }
}

Tree.prototype.applySubstitution = function(sub) {
    var branches = this.openBranches.concat(this.closedBranches);
    for (var i=0; i<sub.length; i+=2) {
        var nodeProcessed = {};
        for (var b=0; b<branches.length; b++) {
            for (var n=branches[b].nodes.length-1; n>=0; n--) {
                var node = branches[b].nodes[n];
                if (nodeProcessed[node.id]) break;
                node.formula = node.formula.substitute(sub[i], sub[i+1]);
                if (node.instanceTerm) {
                    node.instanceTerm = Formula.substituteInTerm(node.instanceTerm, sub[i], sub[i+1]);
                }
                nodeProcessed[node.id] = true;
            }
            branches[b].freeVariables.remove(sub[i]);
            branches[b].freeVariables.extendNoDuplicates(collectFreeVariables(sub[i+1]));
        }
    }
    for (var b=0; b<this.openBranches.length; b++) {
        this.openBranches[b].string = this.openBranches[b].nodes.map(function(n){
            return n.formula.string
        }).join(',');
    }
    this.string = this.openBranches.map(function(b) { return b.string }).join('|');

    function collectFreeVariables(term) {
        if (typeof term === 'string') {
            return (term[0] === 'ξ' || term[0] === 'ζ') ? [term] : [];
        }
        return term.reduce((res, t) => res.concat(collectFreeVariables(t)), []);
    }
}

Tree.prototype.newFunctionSymbol = function(isWorldTerm) {
    var sym = isWorldTerm ? 'ω' : 'φ';
    var res = sym+'1';
    for (var i=this.skolemSymbols.length-1; i>=0; i--) {
        if (this.skolemSymbols[i][0] == sym) {
            res = sym+(this.skolemSymbols[i].substr(1)*1+1);
            break;
        }
    }
    this.skolemSymbols.push(res);
    return res;
}

Tree.prototype.newWorldName = function() {
    return this.newFunctionSymbol(true);
}

Tree.prototype.toString = function() {
    return "[Tree with "+this.openBranches.length+" open branches]";
}

// ============================================================================
// MODELFINDER CLASS (Simplified)
// ============================================================================

function ModelFinder(initFormulas, parser, accessibilityConstraints, s5) {
    log("*** creating ModelFinder");
    this.parser = parser;
    this.s5 = s5;

    if (s5) {
        accessibilityConstraints = [];
        initFormulas = initFormulas.map(function(f) {
            return parser.stripAccessibilityClauses(f);
        });
    }

    this.predicates = parser.getSymbols('predicate');
    if (s5) this.predicates.remove(parser.R);
    this.constants = parser.getSymbols('individual constant');
    this.funcSymbols = parser.getSymbols('function symbol');
    if (parser.isModal) {
        this.constants.unshift(parser.w);
    }

    initFormulas = initFormulas.concat(accessibilityConstraints || []);
    this.clauses = this.getClauses(initFormulas);

    var numIndividuals = 1;
    var numWorlds = this.parser.isModal ? 1 : 0;
    this.model = new Model(this, numIndividuals, numWorlds);
    this.alternativeModels = [];
    this.domainLimitReached = false;
}

ModelFinder.prototype.getClauses = function(formulas) {
    var res = [];
    for (var i=0; i<formulas.length; i++) {
        var formula = formulas[i];
        log('getting clauses from '+formula);
        var distinctVars = this.makeVariablesDistinct(formula);
        var skolemized = this.skolemize(distinctVars);
        var quantifiersRemoved = skolemized.removeQuantifiers();
        var clauses = this.cnf(quantifiersRemoved);
        res.extendNoDuplicates(clauses);
    }
    res.sort(function(a,b){ return a.length - b.length; });
    res = this.simplifyClauses(res);
    return res;
}

ModelFinder.prototype.makeVariablesDistinct = function(formula) {
    var usedVariables = arguments[1] || [];
    var parser = this.parser;
    if (formula.matrix) {
        var nmatrix = formula.matrix;
        var nvar = formula.variable;
        if (usedVariables.includes(formula.variable)) {
            nvar = parser.expressionType[nvar] == 'world variable' ?
                parser.getNewWorldVariable() : parser.getNewVariable();
            nmatrix = nmatrix.substitute(formula.variable, nvar);
        }
        usedVariables.push(nvar);
        nmatrix = this.makeVariablesDistinct(nmatrix, usedVariables);
        if (nmatrix == formula.matrix) return formula;
        return new QuantifiedFormula(formula.quantifier, nvar, nmatrix, formula.overWorlds);
    }
    if (formula.sub1) {
        var nsub1 = this.makeVariablesDistinct(formula.sub1, usedVariables);
        var nsub2 = this.makeVariablesDistinct(formula.sub2, usedVariables);
        if (formula.sub1 == nsub1 && formula.sub2 == nsub2) return formula;
        return new BinaryFormula(formula.operator, nsub1, nsub2);
    }
    return formula;
}

ModelFinder.prototype.skolemize = function(formula) {
    log('skolemizing '+formula);
    var boundVars = arguments[1] ? arguments[1].copy() : [];
    var parser = this.parser;
    if (formula.quantifier == '∃') {
        var skolemVars = [];
        boundVars.forEach(function(v) {
            if (formula.matrix.string.indexOf(v) > -1) skolemVars.push(v);
        });
        var isWorldType = parser.expressionType[formula.variable] == 'world variable';
        var skolemTerm;
        if (skolemVars.length > 0) {
            var funcSymbol = parser.getNewFunctionSymbol(skolemVars.length, isWorldType);
            skolemTerm = skolemVars;
            skolemTerm.unshift(funcSymbol);
        }
        else skolemTerm = isWorldType ? parser.getNewWorldName() : parser.getNewConstant();
        var nmatrix = formula.matrix.substitute(formula.variable, skolemTerm);
        nmatrix = this.skolemize(nmatrix, boundVars);
        return nmatrix;
    }
    if (formula.quantifier) {
        boundVars.push(formula.variable);
        var nmatrix = this.skolemize(formula.matrix, boundVars);
        if (nmatrix == formula.matrix) return formula;
        return new QuantifiedFormula(formula.quantifier, formula.variable, nmatrix,
                                     formula.overWorlds);
    }
    if (formula.sub1) {
        var nsub1 = this.skolemize(formula.sub1, boundVars);
        var nsub2 = this.skolemize(formula.sub2, boundVars);
        if (formula.sub1 == nsub1 && formula.sub2 == nsub2) return formula;
        return new BinaryFormula(formula.operator, nsub1, nsub2);
    }
    return formula;
}

ModelFinder.prototype.cnf = function(formula) {
    if (formula.type == 'literal') {
        return [[formula]];
    }
    var con, dis;
    switch (formula.operator) {
    case '∧': {
        con = [this.cnf(formula.sub1), this.cnf(formula.sub2)];
        break;
    }
    case '∨': {
        dis = [this.cnf(formula.sub1), this.cnf(formula.sub2)];
        break;
    }
    case '→': {
        dis = [this.cnf(formula.sub1.negate()), this.cnf(formula.sub2)];
        break;
    }
    case '↔' : {
        var con1 = this.cnf(new BinaryFormula('→', formula.sub1, formula.sub2));
        var con2 = this.cnf(new BinaryFormula('→', formula.sub2, formula.sub1));
        con = [con1, con2];
        break;
    }
    case '¬' : {
        var sub = formula.sub;
        switch (sub.operator) {
        case '∧': {
            dis = [this.cnf(sub.sub1.negate()), this.cnf(sub.sub2.negate())];
            break;
        }
        case '∨': {
            con = [this.cnf(sub.sub1.negate()), this.cnf(sub.sub2.negate())];
            break;
        }
        case '→': {
            con = [this.cnf(sub.sub1), this.cnf(sub.sub2.negate())];
            break;
        }
        case '↔' : {
            var con1 = this.cnf(new BinaryFormula('∨', sub.sub1, sub.sub2));
            var con2 = this.cnf(new BinaryFormula('∨', sub.sub1.negate(), sub.sub2.negate()));
            con = [con1, con2];
            break;
        }
        case '¬' : {
            return this.cnf(sub.sub);
        }
        }
    }
    }
    var res = [];
    if (con) {
        res = con[0].concatNoDuplicates(con[1]);
    }
    else if (dis) {
        for (var i=0; i<dis[0].length; i++) {
            for (var j=0; j<dis[1].length; j++) {
                res.push(dis[0][i].concatNoDuplicates(dis[1][j]).sort());
            }
        }
    }
    res.sort(function(a,b){ return a.length - b.length });
    return res;
}

ModelFinder.prototype.simplifyClauses = function(clauseList) {
    var nl = clauseList.filter(function(clause) {
        for (var i=0; i<clause.length; i++) {
            for (var j=i+1; j<clause.length; j++) {
                if (clause[i].sub && clause[i].sub.string == clause[j].string ||
                    clause[j].sub && clause[j].sub.string == clause[i].string) {
                    return false;
                }
            }
        }
        return true;
    });
    return nl;
}

ModelFinder.prototype.nextStep = function() {
    /**
     * DPLL-based model finding. Each call tries to extend the interpretation
     * function of this.model so that it satisfies the first literal in the
     * first clause from this.model.clauses.
     */
    log("** modelfinder: "+this.model.clauses);
    log("D: "+this.model.domain+"/"+this.model.worlds);
    if (this.model.clauses.length == 0) {
        log('modelfinder done - found model');
        return true;
    }
    var literal = this.model.clauses[0][0];
    if (!literal) {
        // First clause contains no more literals - can't be satisfied; backtrack
        this.backtrack();
        return false;
    }
    while (this.model.clauses[0].length == 1 && literal.string && literal.string.indexOf('$') > -1) {
        log('applying unit resolution to '+literal);
        this.model.unitResolve(literal);
        if (this.model.clauses.length == 0) return true;
        literal = this.model.clauses[0][0];
        if (!literal) {
            this.backtrack();
            return false;
        }
    }

    log("trying to satisfy "+literal);

    if (!this.model.termValues) {
        this.model.initTermValues(literal);
    }
    else {
        if (!this.model.iterateTermValues()) {
            log("no more term interpretations to try: giving up");
            this.model.clauses[0].shift();
            this.model.termValues = null;
            return false;
        }
    }

    while (true) {
        var atom = literal.sub || literal;
        var nterms = this.model.reduceTerms(atom.terms);
        var redAtom = atom.predicate+arrayToString(nterms);
        if (this.model.getCurInt(redAtom) === (atom != literal)) {
            log("literal is false on present term interpretation");
            if (!this.model.iterateTermValues()) {
                log("no more term interpretations to try: giving up");
                this.model.clauses[0].shift();
                this.model.termValues = null;
                return false;
            }
        }
        else {
            this.alternativeModels.push(this.model.copy());
            if (this.model.getCurInt(redAtom) === undefined) {
                log('setting value for '+redAtom+' to '+(atom==literal));
                this.model.curInt[redAtom] = (atom==literal);
            }
            log("literal is satisfied: "+redAtom+" -> "+this.model.getCurInt(redAtom));
            this.model.interpretation = this.model.curInt;
            this.model.termValues = null;
            this.model.clauses.shift();
            this.model.simplifyRemainingClauses();
            return false;
        }
    }
}

ModelFinder.prototype.backtrack = function() {
    log("backtracking");
    if (this.alternativeModels.length == 0) {
        log("no more models to backtrack; initializing larger model");
        var numWorlds = this.model.worlds.length;
        var numIndividuals = this.model.domain.length;
        if (numWorlds) {
            if (this.parser.isPropositional) {
                numWorlds++;
            }
            else {
                if (numIndividuals > 1) {
                    numIndividuals -= 1;
                    numWorlds += 1;
                }
                else {
                    var total = numWorlds + numIndividuals + 1;
                    numWorlds = 1;
                    numIndividuals = total - 1;
                }
            }
        }
        else {
            numIndividuals++;
        }
        if (numIndividuals > 10) {
            log("domain limit reached");
            this.domainLimitReached = true;
            return;
        }
        this.model = new Model(this, numIndividuals, numWorlds);
    }
    else {
        this.model = this.alternativeModels.pop();
        this.model.curInt = {};
        for (var p in this.model.interpretation) {
            this.model.curInt[p] = this.model.interpretation[p];
        }
        var tvs = this.model.termValues;
        if (tvs) {
            for (var i=0; i<tvs.length; i++) {
                var redTerm = arrayToString(this.model.reduceArguments(tvs[i][0]));
                if (tvs[i][2] !== null) {
                    this.model.curInt[redTerm] = tvs[i][2];
                }
            }
        }
    }
}

// ============================================================================
// MODEL CLASS (Full DPLL Implementation)
// ============================================================================

function Model(modelfinder, numIndividuals, numWorlds) {
    if (!modelfinder) return;

    this.modelfinder = modelfinder;
    this.parser = modelfinder.parser;

    this.domain = Array.getArrayOfNumbers(numIndividuals);
    this.worlds = Array.getArrayOfNumbers(numWorlds);
    this.isModal = numWorlds > 0;
    log('model domain '+this.domain+', worlds '+this.worlds);

    this.interpretation = {};
    this.clauses = this.getDomainClauses();
    log(this.clauses.length+" clauses");

    var terms = this.getTerms();
    this.indivTerms = terms[0];
    this.worldTerms = terms[1];

    this.termValues = null;
    this.curInt = {};
}

Model.prototype.getTerms = function() {
    var indivTerms = [];
    var worldTerms = this.parser.isModal ? [this.parser.w] : [];
    for (var i=0; i<this.parser.symbols.length; i++) {
        var s = this.parser.symbols[i];
        var stype = this.parser.expressionType[s];
        if (stype == 'individual constant') {
            indivTerms.push(s);
        }
        else if (stype && stype.indexOf('function symbol for world') > -1) {
            var arity = this.parser.arities[s];
            Model.getNTuples(arity, this.worlds.length-1).forEach(function(li) {
                li.unshift(s);
                worldTerms.push(arrayToString(li));
            });
        }
        else if (stype && stype.indexOf('function symbol') > -1) {
            var arity = this.parser.arities[s];
            Model.getNTuples(arity, this.domain.length-1).forEach(function(li) {
                li.unshift(s);
                indivTerms.push(arrayToString(li));
            });
        }
    }
    indivTerms.sort(function(a,b){ return a.length - b.length; });
    worldTerms.sort(function(a,b){ return a.length - b.length; });
    return [indivTerms, worldTerms];
}

Model.prototype.getDomainClauses = function() {
    var res = [];
    log('creating clauses for current domain(s)');
    for (var c=0; c<this.modelfinder.clauses.length; c++) {
        var clause = this.modelfinder.clauses[c];
        var variables = [];
        for (var i=0; i<clause.length; i++) {
            variables.extendNoDuplicates(this.parser.getVariables(clause[i]));
        }
        if (variables.length == 0) {
            res.push(clause.copy());
            continue;
        }
        var interpretations = this.getVariableAssignments(variables);
        for (var i=0; i<interpretations.length; i++) {
            var interpretation = interpretations[i];
            var nclause = clause.map(function(formula) {
                var nformula = formula;
                for (var j=0; j<variables.length; j++) {
                    nformula = nformula.substitute(variables[j], interpretation[j]);
                }
                return nformula;
            });
            res.push(nclause);
        }
    }
    res = this.modelfinder.simplifyClauses(res);
    return res;
}

Model.prototype.getVariableAssignments = function(variables) {
    var res = [];
    var tuple = Array.getArrayOfZeroes(variables.length);
    res.push(tuple.copy());
    var maxValues = [];
    for (var i=0; i<variables.length; i++) {
        maxValues.push(this.parser.expressionType[variables[i]] == 'variable' ?
                       this.domain.length-1 : this.worlds.length-1);
    }
    while (Model.iterateTuple(tuple, maxValues)) {
        res.push(tuple.copy());
    }
    return res;
}

Model.iterateTuple = function(tuple, maxValues) {
    for (var i=tuple.length-1; i>=0; i--) {
        if (tuple[i] < maxValues[i]) {
            tuple[i]++;
            return true;
        }
        tuple[i] = 0;
    }
    return false;
}

Model.getNTuples = function(n, maxval) {
    if (n == 0) return [[]];
    var res = [];
    for (var i=0; i<=maxval; i++) {
        Model.getNTuples(n-1, maxval).forEach(function(li) {
            li.unshift(i);
            res.push(li);
        });
    }
    return res;
}

Model.prototype.initTermValues = function(literal) {
    log("initializing termValues in "+literal);
    var atom = literal.sub || literal;
    var termIsOld = {};
    var terms = [];

    for (var i=0; i<atom.terms.length; i++) {
        if (typeof atom.terms[i] == 'number') continue;
        var termStr = arrayToString(atom.terms[i]);
        if (termIsOld[termStr]) continue;
        termIsOld[termStr] = true;
        terms.push([atom.terms[i], termStr, null]);
    }

    for (var i=0; i<terms.length; i++) {
        if (terms[i][0].isArray) {
            for (var j=1; j<terms[i][0].length; j++) {
                var subTerm = terms[i][0][j];
                if (typeof subTerm == 'number') continue;
                var termStr = arrayToString(subTerm);
                if (termIsOld[termStr]) continue;
                termIsOld[termStr] = true;
                terms.push([subTerm, termStr, null]);
            }
        }
    }

    terms.sort(function(a,b){ return a[1].length - b[1].length; });

    this.curInt = {};
    for (var p in this.interpretation) {
        this.curInt[p] = this.interpretation[p];
    }
    for (var i=0; i<terms.length; i++) {
        var redTerm = arrayToString(this.reduceArguments(terms[i][0]));
        if (!(redTerm in this.curInt)) {
            terms[i][2] = 0;
            this.curInt[redTerm] = 0;
        }
    }

    this.termValues = terms;
}

Model.prototype.isWorldTerm = function(term) {
    if (!this.parser.isModal) return false;
    if (term.isArray) return this.isWorldTerm(term[0]);
    return (this.parser.expressionType[term] && this.parser.expressionType[term].indexOf("world") > -1);
}

Model.prototype.getMaxValue = function(term, termStr) {
    var isWorldTerm = this.isWorldTerm(term);
    var domain = isWorldTerm ? this.worlds : this.domain;
    var termList = isWorldTerm ? this.worldTerms : this.indivTerms;
    var maxValue = domain.length - 1;
    var index = termList.indexOf(termStr);
    if (index > -1 && index < maxValue) {
        maxValue = index;
        if (term.isArray) {
            for (var i=1; i<term.length; i++) {
                if (term[i] >= maxValue) {
                    maxValue = term[i] + 1;
                }
            }
        }
    }
    return maxValue;
}

Model.prototype.reduceArguments = function(term) {
    if (term.isArray) {
        var nterm = this.reduceTerms(term, 1);
        nterm.unshift(term[0]);
        return nterm;
    }
    return term;
}

Model.prototype.reduceTerms = function(terms, startIndex) {
    var res = [];
    for (var i=(startIndex || 0); i<terms.length; i++) {
        if (typeof terms[i] == 'number') {
            res.push(terms[i]);
        }
        else if (terms[i].isArray) {
            var nterm = this.reduceTerms(terms[i], 1);
            nterm.unshift(terms[i][0]);
            var ntermStr = arrayToString(nterm);
            if (ntermStr in this.curInt) {
                res.push(this.curInt[ntermStr]);
            }
            else {
                res.push(nterm);
            }
        }
        else {
            if (terms[i] in this.curInt) {
                res.push(this.curInt[terms[i]]);
            }
            else {
                res.push(terms[i]);
            }
        }
    }
    return res;
}

Model.prototype.iterateTermValues = function() {
    log("trying to iterate termValues");
    for (var i=this.termValues.length-1; i>=0; i--) {
        var tv = this.termValues[i];
        if (tv[2] === null) continue;
        var redTerm = this.reduceArguments(tv[0]);
        var redTermStr = arrayToString(redTerm);
        var maxValue = this.getMaxValue(redTerm, redTermStr);
        if (tv[2] == maxValue) {
            tv[2] = null;
            if (!this.interpretation[redTermStr]) {
                delete this.curInt[redTermStr];
            }
            continue;
        }
        tv[2]++;
        this.curInt[redTermStr] = tv[2];
        log('setting '+tv[1]+' (= '+redTermStr+') to '+tv[2]);

        for (var j=0; j<i; j++) {
            if (this.termValues[j][2] !== null) {
                var rt = arrayToString(this.reduceArguments(this.termValues[j][0]));
                this.curInt[rt] = this.termValues[j][2];
            }
        }
        for (var j=i+1; j<this.termValues.length; j++) {
            var rt = arrayToString(this.reduceArguments(this.termValues[j][0]));
            if (this.curInt[rt] === undefined) {
                this.termValues[j][2] = 0;
                this.curInt[rt] = 0;
            }
            else {
                this.termValues[j][2] = null;
            }
        }
        if (this.isRedundant()) {
            return this.iterateTermValues();
        }
        return true;
    }
    return false;
}

Model.prototype.isRedundant = function(checkWorldTerms) {
    var terms = arguments[0] ? this.worldTerms : this.indivTerms;
    var domain = arguments[0] ? this.worlds : this.domain;
    var unusedEls = domain.copy();

    for (var i=0; i<terms.length; i++) {
        var term = terms[i];
        if (term.indexOf('[') == 0) {
            var args = term.slice(1,-1).split(',');
            for (var j=1; j<args.length; j++) {
                unusedEls.remove(args[j]*1);
            }
            if (unusedEls.length == 0) break;
        }
        var val = this.curInt[term];
        if (!val || val == unusedEls[0]) {
            unusedEls.shift();
            if (unusedEls.length == 0) break;
        }
        if (val > unusedEls[0]) {
            log("interpretation should assign "+unusedEls[0]+" instead of "+val+" to "+term);
            return true;
        }
    }

    if (this.isModal && !arguments[0]) {
        return this.isRedundant(true);
    }
    return false;
}

Model.prototype.simplifyRemainingClauses = function() {
    log("simplifying remaining clauses");
    var nclauses = [];
    CLAUSELOOP:
    for (var i=0; i<this.clauses.length; i++) {
        var nclause = [];
        for (var j=0; j<this.clauses[i].length; j++) {
            var literal = this.clauses[i][j];
            var atom = literal.sub || literal;
            var nterms = this.reduceTerms(atom.terms);
            var redAtomStr = atom.predicate+arrayToString(nterms);
            if (redAtomStr in this.curInt) {
                if (this.curInt[redAtomStr] == (atom==literal)) {
                    continue CLAUSELOOP;
                }
                else {
                    continue;
                }
            }
            if (arrayToString(atom.terms) != arrayToString(nterms)) {
                var redAtom = new AtomicFormula(atom.predicate, nterms);
                var nlit = atom == literal ? redAtom : new NegatedFormula(redAtom);
                nclause.push(nlit);
            }
            else nclause.push(literal);
        }
        nclauses.push(nclause);
    }
    nclauses.sort(function(a,b) {
        if (a.length == 1 && b.length == 1) {
            return (b[0].string ? b[0].string.indexOf('$') : -1) - (a[0].string ? a[0].string.indexOf('$') : -1);
        }
        return a.length - b.length;
    });
    this.clauses = nclauses;
}

Model.prototype.unitResolve = function(literal) {
    var negLiteralString = (literal.sub && literal.sub.string) || '¬'+(literal.string || literal.toString());
    var nclauses = [];
    CLAUSELOOP:
    for (var i=1; i<this.clauses.length; i++) {
        var nclause = [];
        for (var j=0; j<this.clauses[i].length; j++) {
            var litStr = this.clauses[i][j].string || this.clauses[i][j].toString();
            if (litStr == (literal.string || literal.toString())) {
                continue CLAUSELOOP;
            }
            if (litStr != negLiteralString) {
                nclause.push(this.clauses[i][j]);
            }
        }
        nclauses.push(nclause);
    }
    nclauses.sort(function(a,b) {
        if (a.length == 1 && b.length == 1) {
            return (b[0].string ? b[0].string.indexOf('$') : -1) - (a[0].string ? a[0].string.indexOf('$') : -1);
        }
        return a.length - b.length;
    });
    this.clauses = nclauses;
}

Model.prototype.getCurInt = function(redAtom) {
    if (redAtom[0] == '=') {
        var terms = redAtom.slice(2,-1).split(',');
        if (!isNaN(terms[0]) && !isNaN(terms[1])) {
            return terms[0] == terms[1];
        }
    }
    return this.curInt[redAtom];
}

Model.prototype.copy = function() {
    var nmodel = new Model();
    nmodel.modelfinder = this.modelfinder;
    nmodel.parser = this.parser;
    nmodel.domain = this.domain;
    nmodel.worlds = this.worlds;
    nmodel.isModal = this.isModal;
    nmodel.interpretation = this.interpretation;
    nmodel.termValues = this.termValues;
    nmodel.clauses = this.clauses.copyDeep();
    nmodel.indivTerms = this.indivTerms;
    nmodel.worldTerms = this.worldTerms;
    return nmodel;
}

Model.prototype.toHTML = function() {
    var str = "<table>";
    if (this.parser.isModal) {
        function w(num) { return 'w<sub>'+num+'</sub>'; }
        str += "<tr><td>Worlds:</td><td>{ "+this.worlds.map(function(n){return w(n)}).join(", ")+" }</td></tr>";
        if (!this.parser.isPropositional) {
            str += "<tr><td>Individuals:</td><td>{ "+this.domain.join(", ")+" }</td></tr>";
        }
    }
    else if (!this.parser.isPropositional) {
        str += "<tr><td>Domain:</td><td>{ "+this.domain.join(", ")+" }</td></tr>";
    }
    var extensions = this.getExtensions();
    for (var i=0; i<this.modelfinder.constants.length; i++) {
        var sym = this.modelfinder.constants[i];
        var ext = extensions[sym];
        str += "<tr><td>"+sym+":</td><td>"+ext+"</td></tr>";
    }
    for (var i=0; i<this.modelfinder.predicates.length; i++) {
        var sym = this.modelfinder.predicates[i];
        if (sym == '=') continue;
        var ext = extensions[sym];
        var val;
        if (!ext || !ext.isArray) {
            val = ext;
        }
        else if (ext.length > 0 && !ext[0].isArray) {
            val = '{ '+ext.join(',')+' }';
        }
        else {
            val = '{ '+ext.map(function(tuple) {
                return '('+tuple.join(',')+')';
            }).join(', ')+' }';
        }
        str += "<tr><td>"+sym+":</td><td>"+val+"</td></tr>";
    }
    str += "</table>";
    return str;
}

Model.prototype.getExtensions = function() {
    var result = {};
    for (var i=0; i<this.modelfinder.constants.length; i++) {
        var cons = this.modelfinder.constants[i];
        result[cons] = this.interpretation[cons] || 0;
    }
    var interpretedStrings = Object.keys(this.interpretation);
    for (var i=0; i<this.modelfinder.funcSymbols.length; i++) {
        var f = this.modelfinder.funcSymbols[i];
        result[f] = [];
        for (var j=0; j<interpretedStrings.length; j++) {
            var expr = interpretedStrings[j];
            if (expr.indexOf('['+f+',') == 0) {
                var args = expr.slice(1,-1).split(',');
                args.shift();
                var val = this.interpretation[expr];
                result[f].push(args.concat([val]));
            }
        }
        result[f] = this.makeFunctionExtensionTotal(f, result[f]);
    }
    for (var i=0; i<this.modelfinder.predicates.length; i++) {
        var p = this.modelfinder.predicates[i];
        result[p] = (this.parser.arities[p] == 0) ? false : [];

        // Check if predicate was stored directly by buildFromBranch (format: "F" -> [[0], [1]])
        if (p in this.interpretation && Array.isArray(this.interpretation[p])) {
            var directVal = this.interpretation[p];
            // Convert from [[0], [1,2]] format to [0] or [[0], [1,2]] format
            for (var k = 0; k < directVal.length; k++) {
                var tuple = directVal[k];
                if (tuple.length == 1) {
                    result[p].push(tuple[0]);
                } else {
                    result[p].push(tuple);
                }
            }
            continue;
        }

        // Check DPLL format: "F[0]" -> true
        for (var j=0; j<interpretedStrings.length; j++) {
            var expr = interpretedStrings[j];
            if (expr.indexOf(p+'[') == 0) {
                var val = this.interpretation[expr];
                var args = expr.substr(p.length).slice(1,-1).split(',');
                if (args[0] == '') {
                    result[p] = val;
                }
                else {
                    if (!val) continue;
                    if (args.length == 1) {
                        result[p].push(args[0]*1);
                    }
                    else {
                        result[p].push(args.map(function(a) { return a*1; }));
                    }
                }
            }
        }
    }
    return result;
}

Model.prototype.makeFunctionExtensionTotal = function(f, extension) {
    var arity = this.parser.arities[f];
    var args = Array.getArrayOfZeroes(arity);
    var maxValue = this.domain.length - 1;
    var maxValues = args.map(function(){ return maxValue; });
    var res = [];
    ARGLOOP:
    do {
        for (var i=0; i<extension.length; i++) {
            if (extension[i].slice(0,-1).equals(args)) {
                res.push(extension[i]);
                continue ARGLOOP;
            }
        }
        res.push(args.concat([0]));
    } while (Model.iterateTuple(args, maxValues));
    return res;
}

// Fallback for building from branch when modelfinder doesn't find a model
Model.prototype.buildFromBranch = function(branch) {
    if (!branch || !branch.literals) return;
    var termToNumber = {};
    var nextNumber = 0;

    function getTermNumber(term) {
        if (typeof term === 'number') return term;
        var termStr = term.toString ? term.toString() : String(term);
        if (termStr in termToNumber) return termToNumber[termStr];
        termToNumber[termStr] = nextNumber;
        return nextNumber++;
    }

    for (var i = 0; i < branch.literals.length; i++) {
        var node = branch.literals[i];
        var formula = node.formula;
        if (!formula) continue;
        var atomicFormula = formula.operator === '¬' ? formula.sub : formula;
        if (atomicFormula && atomicFormula.terms) {
            for (var j = 0; j < atomicFormula.terms.length; j++) {
                getTermNumber(atomicFormula.terms[j]);
            }
        }
    }

    if (nextNumber > 0) this.domain = Array.getArrayOfNumbers(nextNumber);

    for (var i = 0; i < branch.literals.length; i++) {
        var node = branch.literals[i];
        var formula = node.formula;
        if (!formula) continue;
        var isNegated = formula.operator === '¬';
        var atomicFormula = isNegated ? formula.sub : formula;
        if (atomicFormula && atomicFormula.predicate) {
            var pred = atomicFormula.predicate;
            var arity = this.parser.arities[pred] || 0;
            if (arity === 0) {
                this.interpretation[pred] = !isNegated;
            } else if (atomicFormula.terms && !isNegated) {
                if (!this.interpretation[pred]) this.interpretation[pred] = [];
                var tuple = atomicFormula.terms.map(getTermNumber);
                this.interpretation[pred].push(tuple);
            }
        }
    }
}

// ============================================================================
// PROVER CLASS
// ============================================================================

export function Prover(initFormulas, parser, accessibilityConstraints) {
    log("*** initializing prover");

    parser = parser.copy();
    this.parser = parser;
    this.initFormulas = initFormulas;
    this.initFormulasNonModal = initFormulas;
    this.accessibilityRules = [];
    if (parser.isModal) {
        this.initFormulasNonModal = initFormulas.map(function(f) {
            return parser.translateFromModal(f);
        });
        if (accessibilityConstraints) {
            this.s5 = accessibilityConstraints.includes('universality');
            if (!this.s5) {
                this.accessibilityRules = accessibilityConstraints.map(function(s) {
                    return Prover[s];
                });
            }
        }
    }
    this.initFormulasNNF = this.initFormulasNonModal.map(function(f){
        return f.nnf();
    });
    log('initFormulas in NNF: '+this.initFormulasNNF);

    this.pauseLength = 5;
    this.computationLength = 20;
    this.step = 0;
    this.maxSteps = 50000;  // Higher limit to allow modelfinder to find minimal models
    this.tree = new Tree(this);
    this.depthLimit = 2;
    this.alternatives = [this.tree];
    this.curAlternativeIndex = 0;
    this.tree.addInitNodes(this.initFormulasNNF)

    log("initializing modelfinder")
    var mfParser = parser.copy();
    if (accessibilityConstraints) {
        var name2fla = {
            "universality": "∀v∀uRvu",
            "reflexivity": "∀vRvv",
            "symmetry": "∀v∀u(Rvu→Ruv)",
            "transitivity": "∀v∀u∀t(Rvu→(Rut→Rvt))",
            "euclidity": "∀v∀u∀t(Rvu→(Rvt→Rut))",
            "seriality": "∀v∃uRvu"
        };
        var accessibilityFormulas = accessibilityConstraints.map(function(s) {
            return mfParser.parseAccessibilityFormula(name2fla[s]).nnf();
        });
        this.modelfinder = new ModelFinder(
            this.initFormulasNNF,
            mfParser,
            accessibilityFormulas,
            this.s5
        );
    }
    else {
        this.modelfinder = new ModelFinder(this.initFormulasNNF, mfParser);
    }
    this.counterModel = null;

    this.start = function() {
        this.lastBreakTime = performance.now();
        this.nextStep();
    };

    this.stop = function() {
        this.stopTimeout = true;
    };

    this.onfinished = function(treeClosed) {};
    this.status = function(str) {};
}

Prover.prototype.nextStep = function() {
    this.step++;
    log('*** prover step '+this.step);

    if (this.tree.openBranches.length == 0) {
        log('tree closed');
        return this.onfinished(1);
    }

    this.status('step '+this.step);

    if (this.limitReached()) {
        log(" * limit "+this.depthLimit+" reached");
        if (this.curAlternativeIndex < this.alternatives.length-1) {
            this.curAlternativeIndex++;
        }
        else {
            this.depthLimit += 2 + Math.floor(this.step/500);
            this.curAlternativeIndex = 0;
        }
        this.tree = this.alternatives[this.curAlternativeIndex];
        return this.nextStep();
    }

    var todo = this.tree.openBranches[0].todoList.shift();
    if (todo) {
        log(this.step+'. Expanding '+todo.args);
        todo.nextRule(this.tree.openBranches[0], todo.args);
    }
    else if (this.alternatives.length > 1) {
        log("nothing left to do on this alternative, trying next");
        this.discardCurrentAlternative();
    }

    // Let modelfinder try to find a minimal model via DPLL with iterative deepening
    // Run multiple modelfinder steps per prover step for faster convergence
    for (var mfStep = 0; mfStep < 100; mfStep++) {
        if (this.modelfinder.nextStep()) {
            this.counterModel = this.modelfinder.model;
            return this.onfinished(0);
        }
        if (this.modelfinder.domainLimitReached) {
            break;
        }
    }

    // If tableau is complete (nothing to do, no alternatives) and modelfinder hasn't found
    // a model yet, check if we should give up
    if (!todo && this.alternatives.length <= 1) {
        if (this.modelfinder.domainLimitReached) {
            // Tableau complete AND modelfinder exhausted - no finite countermodel exists
            log("tableau complete and modelfinder domain limit reached - no finite countermodel");
            this.counterModel = null;
            return this.onfinished(0);
        }
        // Modelfinder is still searching - continue on next iteration
        log("tableau complete, continuing modelfinder search for minimal model");
    }
    // If modelfinder hit domain limit but tableau still has work, let tableau continue
    // (it might still close the tree for a valid formula)

    // Check if we've been stopped (e.g., by timeout)
    if (this.stopTimeout) {
        this.stopTimeout = false;
        log("prover stopped by timeout");
        // Don't return a model - let the wrapper handle this as timeout/unknown
        this.counterModel = null;
        return this.onfinished(0);
    }

    // Check maximum step limit (safety limit for complex FOL problems)
    // When limit is reached, continue modelfinder search instead of using branch extraction
    // The branch-based extraction produces non-minimal models
    if (this.step >= this.maxSteps) {
        log("prover reached max steps limit: " + this.maxSteps + ", continuing modelfinder only");
        var self = this;
        var modelfindSteps = 0;
        var maxModelfindSteps = 100000;

        var modelfindLoop = function() {
            // Run batch of steps before yielding
            for (var i = 0; i < 1000; i++) {
                modelfindSteps++;

                if (self.stopTimeout) {
                    self.stopTimeout = false;
                    log("modelfinder stopped by timeout");
                    // Don't use branch extraction - return unknown
                    self.counterModel = null;
                    return self.onfinished(0);
                }

                if (self.modelfinder.nextStep()) {
                    log("modelfinder found model after " + modelfindSteps + " extra steps");
                    self.counterModel = self.modelfinder.model;
                    return self.onfinished(0);
                }

                if (self.modelfinder.domainLimitReached || modelfindSteps >= maxModelfindSteps) {
                    log("modelfinder limit reached, no finite countermodel found");
                    // Don't use branch extraction - return unknown
                    self.counterModel = null;
                    return self.onfinished(0);
                }
            }
            // Yield to event loop
            setTimeout(modelfindLoop, 0);
        };

        setTimeout(modelfindLoop, 0);
        return;
    }

    var timeSinceBreak = performance.now() - this.lastBreakTime;
    // Always yield to event loop periodically to allow timeout to fire
    if (timeSinceBreak > this.computationLength) {
        setTimeout(function(){
            this.lastBreakTime = performance.now();
            this.nextStep();
        }.bind(this), 1);
    }
    else {
        this.nextStep();
    }
}

Prover.prototype.limitReached = function() {
    var complexity = this.tree.getNumNodes() - this.tree.priority;
    return complexity >= this.depthLimit;
}

Prover.prototype.useTree = function(tree, index) {
    if (index !== undefined) {
        this.alternatives.splice(index, 0, tree);
        this.curAlternativeIndex = index;
    }
    else {
        this.alternatives[this.curAlternativeIndex] = tree;
    }
    this.tree = tree
}

Prover.prototype.storeAlternatives = function(altTrees) {
    log("storing "+altTrees.length+" alternatives");
    var insertPosition = this.curAlternativeIndex+1;
    for (var i=0; i<altTrees.length; i++) {
        this.alternatives.splice(insertPosition, 0, altTrees[i]);
        this.pruneAlternatives(altTrees[i]);
        if (!altTrees[i].removed) {
            insertPosition++;
        }
    }
}

Prover.prototype.pruneAlternatives = function(tree) {
    // Simplified pruning
}

Prover.prototype.discardCurrentAlternative = function() {
    this.alternatives.splice(this.curAlternativeIndex, 1);
    if (this.curAlternativeIndex == this.alternatives.length) {
        this.curAlternativeIndex = 0;
    }
    if (this.alternatives.length) {
        this.tree = this.alternatives[this.curAlternativeIndex];
    }
}

// ============================================================================
// PROVER RULES
// ============================================================================

Prover.alpha = function(branch, nodeList) {
    log('alpha '+nodeList[0]);
    var node = nodeList[0];
    var subnode1 = new Node(node.formula.sub1, Prover.alpha, nodeList);
    var subnode2 = new Node(node.formula.sub2, Prover.alpha, nodeList);
    branch.addNode(subnode1, 'addEvenIfDuplicate');
    branch.addNode(subnode2, 'addEvenIfDuplicate');
    branch.tryClose(subnode1);
    if (!branch.closed) branch.tryClose(subnode2);
}
Prover.alpha.priority = 1;
Prover.alpha.toString = function() { return 'alpha' }

Prover.beta = function(branch, nodeList) {
    log('beta '+nodeList[0]);
    var node = nodeList[0];
    var newbranch = branch.copy();
    branch.tree.openBranches.unshift(newbranch);
    var subnode1 = new Node(node.formula.sub1, Prover.beta, nodeList);
    var subnode2 = new Node(node.formula.sub2, Prover.beta, nodeList);
    branch.addNode(subnode1, 'addEvenIfDuplicate');
    newbranch.addNode(subnode2, 'addEvenIfDuplicate');
    branch.tryClose(subnode1, 'dontPruneAlternatives');
    newbranch.tryClose(subnode2);
}
Prover.beta.priority = 9;
Prover.beta.toString = function() { return 'beta' }

Prover.gamma = function(branch, nodeList, matrix) {
    log('gamma '+nodeList[0]);
    var fromModalGamma = (matrix != undefined);
    var node = nodeList[0];
    var newVariable = branch.newVariable(matrix);
    var matrix = matrix || node.formula.matrix;
    var newFormula = matrix.substitute(node.formula.variable, newVariable);
    var newNode = new Node(newFormula, Prover.gamma, nodeList);
    newNode.instanceTerm = newVariable;
    branch.addNode(newNode);
    branch.tryClose(newNode);
    if (!fromModalGamma && newNode.type != 'gamma') {
        var outer = node;
        while (outer.fromRule == Prover.gamma) outer = outer.fromNodes[0];
        var priority = 9;
        branch.todoList.push(Prover.makeTodoItem(Prover.gamma, [outer], priority));
    }
}
Prover.gamma.priority = 8;
Prover.gamma.toString = function() { return 'gamma' }

Prover.delta = function(branch, nodeList, matrix) {
    log('delta '+nodeList[0]);
    var node = nodeList[0];
    var funcSymbol = branch.tree.newFunctionSymbol(matrix);
    if (branch.freeVariables.length > 0) {
        if (branch.tree.prover.s5) {
            var skolemTerm = branch.freeVariables.filter(function(v) {
                return v[0] == (matrix ? 'ζ' : 'ξ');
            });
        }
        else {
            var skolemTerm = branch.freeVariables.copy();
        }
        skolemTerm.unshift(funcSymbol);
    }
    else {
        var skolemTerm = funcSymbol;
    }
    var matrix = matrix || node.formula.matrix;
    var newFormula = matrix.substitute(node.formula.variable, skolemTerm);
    var newNode = new Node(newFormula, Prover.delta, nodeList);
    newNode.instanceTerm = skolemTerm;
    branch.addNode(newNode);
    branch.tryClose(newNode);
}
Prover.delta.priority = 2;
Prover.delta.toString = function() { return 'delta' }

Prover.literal = function(branch, nodeList) {
    var tree = branch.tree;
    var prover = tree.prover;
    var unifiers = [];
    for (var i=0; i<nodeList.length; i++) {
        unifiers.extendNoDuplicates(branch.getClosingUnifiers(nodeList[i]));
    }
    var altTrees = [];
    var localTree = null;
    for (var i=0; i<unifiers.length; i++) {
        log("processing unifier on new tree: "+unifiers[i]);
        var altTree = tree.copy();
        altTree.applySubstitution(unifiers[i]);
        altTree.closeCloseableBranches();
        if (altTree.openBranches.length == 0) {
            log('tree closes, stopping proof search');
            prover.useTree(altTree);
            return;
        }
        if (!localTree) {
            if (!branch.unifierAffectsOtherBranches(unifiers[i])) {
                log("That unifier didn't affect other branches.");
                localTree = altTree;
            }
            else {
                altTrees.push(altTree);
            }
        }
    }
    if (localTree) {
        log("continuing with unifier that doesn't affect other branches");
        prover.useTree(localTree);
        prover.pruneAlternatives(localTree);
        return;
    }
    if (!altTrees.length) {
        return;
    }
    if (branch.todoList.length) {
        log("unifier applied on new tree; saving original tree as alternative");
        altTrees.push(tree);
    }
    var curTreeIndex = prover.curAlternativeIndex;
    prover.alternatives.splice(curTreeIndex, 1);
    if (altTrees.length) {
        do {
            var newTree = altTrees.shift();
            prover.useTree(newTree, curTreeIndex);
            prover.pruneAlternatives(newTree);
        } while (newTree.removed && altTrees.length);
        if (altTrees.length) {
            prover.storeAlternatives(altTrees);
        }
    }
}
Prover.literal.priority = 0;
Prover.literal.toString = function() { return 'literal' };

Prover.makeTodoItem = function(nextRule, args, priority) {
    return {
        nextRule: nextRule,
        priority: priority || nextRule.priority,
        args: args
    }
}

// Export Model and ModelFinder for access
export { Model, ModelFinder, Tree, Branch, Node };
