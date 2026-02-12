/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-this-alias, @typescript-eslint/restrict-plus-operands, quotes */
// TPG Parser - adapted as ES module
// Original: https://www.umsu.de/trees

import './array.js';
import { log } from './utils.js';
import { AtomicFormula, BinaryFormula, NegatedFormula, QuantifiedFormula, ModalFormula } from './formula.js';

export function Parser() {
    this.symbols = [];
    this.expressionType = {};
    this.arities = {};
    this.isModal = false;
    this.isPropositional = true;
    this.hasEquality = false;
}

Parser.prototype.copy = function() {
    var nparser = new Parser(true);
    nparser.symbols = this.symbols.copy();
    for (var i=0; i<this.symbols.length; i++) {
        var sym = this.symbols[i];
        nparser.expressionType[sym] = this.expressionType[sym];
        nparser.arities[sym] = this.arities[sym];
    }
    nparser.isModal = this.isModal;
    nparser.isPropositional = this.isPropositional;
    nparser.hasEquality = this.hasEquality;
    nparser.R = this.R;
    nparser.w = this.w;
    return nparser;
}

Parser.prototype.registerExpression = function(ex, exType, arity) {
    log('registering '+exType+' '+ex);
    if (!this.expressionType[ex]) this.symbols.push(ex);
    else if (this.expressionType[ex] != exType) {
        throw "Don't use '"+ex+"' as both "+this.expressionType[ex]+" and "+exType+".";
    }
    this.expressionType[ex] = exType;
    this.arities[ex] = arity;
}

Parser.prototype.getSymbols = function(expressionType) {
    var res = [];
    for (var i=0; i<this.symbols.length; i++) {
        var s = this.symbols[i];
        if (this.expressionType[s].indexOf(expressionType) > -1) res.push(s);
    }
    return res;
}

Parser.prototype.getNewSymbol = function(candidates, expressionType, arity) {
    var candidates = candidates.split('');
    for (var i=0; i<candidates.length; i++) {
        var sym = candidates[i];
        if (!this.expressionType[sym]) {
            this.registerExpression(sym, expressionType, arity);
            return sym;
        }
        candidates.push(candidates[0]+(i+2));
    }
}

Parser.prototype.getNewConstant = function() {
    return this.getNewSymbol('abcdefghijklmno', 'individual constant', 0);
}

Parser.prototype.getNewVariable = function() {
    return this.getNewSymbol('xyzwvutsr', 'variable', 0);
}

Parser.prototype.getNewFunctionSymbol = function(arity, isWorldFunction) {
    var stype = arity+"-ary function symbol"+(isWorldFunction ? " for worlds" : "");
    return this.getNewSymbol('fghijklmn', stype, arity);
}

Parser.prototype.getNewWorldVariable = function() {
    return this.getNewSymbol('wvutsr', 'world variable', 0);
}

Parser.prototype.getNewWorldName = function() {
    return this.getNewSymbol('vutsr', 'world constant', 0);
}

Parser.prototype.getVariables = function(formula) {
    const vars = new Set();

    const extractVariables = (formula) => {
        if (formula.sub) {
            extractVariables(formula.sub);
        }
        else if (formula.matrix) {
            extractVariables(formula.matrix);
        }
        else if (formula.sub1) {
            extractVariables(formula.sub1);
            extractVariables(formula.sub2);
        }
        else {
            var terms = formula.isArray ? formula : formula.terms;
            for (var i=0; i<terms.length; i++) {
                if (terms[i].isArray) {
                    extractVariables(terms[i]);
                }
                else if (this.expressionType[terms[i]] && this.expressionType[terms[i]].indexOf('variable') > -1) {
                    vars.add(terms[i]);
                }
            }
        }
    }

    extractVariables(formula);
    return Array.from(vars);
}

Parser.prototype.isTseitinLiteral = function(formula) {
    return this.expressionType[formula.predicate || formula.sub.predicate] == 'tseitin predicate';
}

Parser.prototype.initModality = function() {
    for (var i=0; i<this.symbols.length; i++) {
        var sym = this.symbols[i];
        if (this.expressionType[sym].indexOf('predicate') > -1) {
            this.arities[sym] += 1;
        }
    }
    this.R = this.getNewSymbol('Rrℜ', '2-ary predicate', 2);
    this.w = this.getNewSymbol('wvur', 'world constant', 0);
}

Parser.prototype.translateFromModal = function(formula, worldVariable) {
    log("translating modal formula "+formula);
    if (!worldVariable) {
        if (!this.w) this.initModality();
        worldVariable = this.w;
    }
    if (formula.terms) {
        var nterms = formula.terms.copyDeep();
        nterms.push(worldVariable);
        return new AtomicFormula(formula.predicate, nterms);
    }
    if (formula.quantifier) {
        var nmatrix = this.translateFromModal(formula.matrix, worldVariable);
        return new QuantifiedFormula(formula.quantifier, formula.variable, nmatrix);
    }
    if (formula.sub1) {
        var nsub1 = this.translateFromModal(formula.sub1, worldVariable);
        var nsub2 = this.translateFromModal(formula.sub2, worldVariable);
        return new BinaryFormula(formula.operator, nsub1, nsub2);
    }
    if (formula.operator == '¬') {
        var nsub = this.translateFromModal(formula.sub, worldVariable);
        return new NegatedFormula(nsub);
    }
    if (formula.operator == '□') {
        var newWorldVariable = this.getNewWorldVariable();
        var wRv = new AtomicFormula(this.R, [worldVariable, newWorldVariable])
        var nsub = this.translateFromModal(formula.sub, newWorldVariable);
        var nmatrix = new BinaryFormula('→', wRv, nsub);
        return new QuantifiedFormula('∀', newWorldVariable, nmatrix, true);
    }
    if (formula.operator == '◇') {
        var newWorldVariable = this.getNewWorldVariable();
        var wRv = new AtomicFormula(this.R, [worldVariable, newWorldVariable])
        var nsub = this.translateFromModal(formula.sub, newWorldVariable);
        var nmatrix = new BinaryFormula('∧', wRv, nsub);
        return new QuantifiedFormula('∃', newWorldVariable, nmatrix, true)
    }
}

Parser.prototype.stripAccessibilityClauses = function(formula) {
    log(formula);
    if (formula.quantifier) {
        var nmatrix = this.stripAccessibilityClauses(formula.matrix);
        if (nmatrix == formula.matrix) return formula;
        return new QuantifiedFormula(formula.quantifier, formula.variable, nmatrix);
    }
    if (formula.sub1) {
        if ((formula.sub1.sub && formula.sub1.sub.predicate == this.R) ||
            (formula.sub1.predicate == this.R)) {
            return this.stripAccessibilityClauses(formula.sub2);
        }
        var nsub1 = this.stripAccessibilityClauses(formula.sub1);
        var nsub2 = this.stripAccessibilityClauses(formula.sub2);
        if (formula.sub1 == nsub1 && formula.sub2 == nsub2) return formula;
        return new BinaryFormula(formula.operator, nsub1, nsub2);
    }
    if (formula.operator == '¬') {
        return formula;
    }
    else {
        return formula;
    }
}

Parser.prototype.translateToModal = function(formula) {
    log("translating "+formula+" into modal formula");
    if (formula.terms && formula.predicate == this.R) {
        return formula;
    }
    if (formula.terms) {
        var nterms = formula.terms.copyDeep();
        var worldlabel = nterms.pop();
        var res = new AtomicFormula(formula.predicate, nterms);
        res.world = worldlabel;
    }
    else if (formula.quantifier && this.expressionType[formula.variable] == 'world variable') {
        var prejacent = formula.matrix.sub2;
        var op = formula.quantifier == '∃' ? '◇' : '□';
        var res = new ModalFormula(op, this.translateToModal(prejacent));
        res.world = formula.matrix.sub1.terms[0];
    }
    else if (formula.quantifier) {
        var nmatrix = this.translateToModal(formula.matrix);
        var res = new QuantifiedFormula(formula.quantifier, formula.variable, nmatrix);
        res.world = nmatrix.world;
    }
    else if (formula.sub1) {
        var nsub1 = this.translateToModal(formula.sub1);
        var nsub2 = this.translateToModal(formula.sub2);
        var res = new BinaryFormula(formula.operator, nsub1, nsub2);
        res.world = nsub2.world;
    }
    else if (formula.operator == '¬') {
        var nsub = this.translateToModal(formula.sub);
        var res = new NegatedFormula(nsub);
        res.world = nsub.world;
    }
    return res;
}


Parser.prototype.parseInput = function(str) {
    log("*** parsing input");
    this.input = str;
    var parts = str.split('|=');
    if (parts.length > 2) {
        throw "You can't use more than one turnstile.";
    }
    var premises = [];
    var conclusion = this.parseFormula(parts[parts.length-1]);
    if (conclusion.isArray) {
        throw parts[parts.length-1]+" looks like a list; use either conjunction or disjunction instead of the comma.";
    }
    log("=== conclusion "+conclusion);
    if (parts.length == 2 && parts[0] != '') {
        premises = this.parseFormula(parts[0]);
        if (!premises.isArray) premises = [premises];
        log("=== premises: "+premises);
    }
    if (this.isModal) this.initModality();
    return [premises, conclusion];
}

Parser.prototype.parseFormula = function(str) {
    var boundVars = arguments[1] ? arguments[1].slice() : [];
    log("parsing '"+str+"' (boundVars "+boundVars+")");

    if (!arguments[1]) {
        str = this.tidyFormula(str);
    }

    var temp = this.hideSubStringsInParens(str);
    var nstr = temp[0];
    var subStringsInParens = temp[1];
    log("   nstr = '"+nstr+"'; ");

    if (nstr == '%0') {
        log("trying again without surrounding parens");
        return this.parseFormula(str.replace(/^\((.*)\)$/, "$1"), arguments[1]);
    }

    var reTest = nstr.match(/,/) || nstr.match(/↔/) || nstr.match(/→/)  || nstr.match(/∨/) || nstr.match(/∧/);
    if (reTest) {
        var op = reTest[0];
        log("   string is complex (or list); main connective: "+op+"; ");
        if (op == ',') nstr = nstr.replace(/,/g, '%split');
        else nstr = nstr.replace(op, "%split");
        for (var i=0; i<subStringsInParens.length; i++) {
            nstr = nstr.replace("%"+i, subStringsInParens[i]);
        }
        var substrings = nstr.split("%split");
        if (!substrings[1]) {
            throw "argument missing for operator "+op+" in "+str+".";
        }
        log("   substrings: "+substrings);
        var subFormulas = [];
        for (var i=0; i<substrings.length; i++) {
            subFormulas.push(this.parseFormula(substrings[i], boundVars));
        }
        if (op == ',') {
            log("string is list of formulas");
            if (arguments[1]) {
                throw "I don't understand '"+str+"' (looks like a list of formulas).";
            }
            return subFormulas;
        }
        return new BinaryFormula(op, subFormulas[0], subFormulas[1]);
    }

    var reTest = nstr.match(/^(¬|□|◇)/);
    if (reTest) {
        log("   string is negated or modal; ");
        var op = reTest[1];
        var sub = this.parseFormula(str.substr(1), boundVars);
        if (op == '¬') return new NegatedFormula(sub);
        this.isModal = true;
        return new ModalFormula(op, sub);
    }

    reTest = /^(∀|∃)([^\d\(\),%]\d*)/.exec(str);
    if (reTest && reTest.index == 0) {
        log("   string is quantified (quantifier = '"+reTest[1]+"'); ");
        var quantifier = reTest[1];
        var variable = reTest[2];
        if (!str.substr(reTest[0].length)) {
            throw "There is nothing in the scope of "+str+".";
        }
        if (this.expressionType[variable] != 'world variable') {
            this.registerExpression(variable, 'variable', 0);
        }
        boundVars.push(variable);
        this.isPropositional = false;
        var sub = this.parseFormula(str.substr(reTest[0].length), boundVars);
        return new QuantifiedFormula(quantifier, variable, sub);
    }

    var m = str.match(/[□◇∃∀¬]/);
    if (m) {
        throw "I don't understand '"+m[0]+"' in '"+str+"'. Missing operator?";
    }

    var ostr = str;
    str = str.replace(/^(.+)=(.+)$/, '=$1$2');

    var predicateRE = this.readNumeralsAsSubscripts(str) ? /^=|^[\w$]\d*/ : /^[\w$=]/;
    reTest = predicateRE.exec(str);
    if (reTest && reTest.index == 0) {
        log("   string is atomic (predicate = '"+reTest[0]+"'); ");
        try {
            var predicate = reTest[0];
            var termstr = str.substr(predicate.length);
            var terms = this.parseTerms(termstr, boundVars) || [];
            if (termstr) {
                var predicateType = terms.length+"-ary predicate";
                if (predicate != this.R) this.isPropositional = false;
            }
            else {
                var predicateType = "proposition letter (0-ary predicate)";
            }
            if (predicate == '=') {
                this.hasEquality = true;
                if (terms.length != 2) {
                    throw "The identity predicate requires two arguments.";
                }
            }
            this.registerExpression(predicate, predicateType, terms.length);
            return new AtomicFormula(predicate, terms);
        }
        catch (e) {
            throw e+"\n(I'm assuming '"+ostr+"' is meant to be an atomic formula with predicate '"+predicate+"'.)";
        }
    }

    throw "Parse Error.\n'" + str + "' is not a well-formed formula.";
}

Parser.prototype.hideSubStringsInParens = function(str) {
    var subStringsInParens = [];
    var parenDepth = 0;
    var storingAtIndex = -1;
    var nstr = "";
    for (var i=0; i<str.length; i++) {
        if (str.charAt(i) == "(") {
            parenDepth++;
            if (parenDepth == 1) {
                storingAtIndex = subStringsInParens.length;
                subStringsInParens[storingAtIndex] = "";
                nstr += "%" + storingAtIndex;
            }
        }
        if (storingAtIndex == -1) nstr += str.charAt(i);
        else subStringsInParens[storingAtIndex] += str.charAt(i);
        if (str.charAt(i) == ")") {
            parenDepth--;
            if (parenDepth == 0) storingAtIndex = -1;
        }
    }
    return [nstr, subStringsInParens];
}

Parser.prototype.tidyFormula = function(str) {
    str = str.replace(/\s/g, '');
    str = str.replace('[', '(').replace(']', ')');
    this.checkBalancedParentheses(str);
    str = str.replace(/\(([∀∃]\w\d*)\)/g, '$1');
    var m = str.match(/[^\w\d\(\)∀∃□◇♢∧↔∨¬→,=+\-*ξω$]/);
    if (m) throw("I don't understand the symbol '"+m[0]+"'.");
    log(str);
    return str;
}

Parser.prototype.checkBalancedParentheses = function(str) {
    var openings = str.split('(').length - 1;
    var closings = str.split(')').length - 1;
    if (openings != closings) {
        throw "unbalanced parentheses: "+openings+" opening parentheses, "+closings+" closing.";
    }
}

Parser.prototype.readNumeralsAsSubscripts = function(str) {
    if (this.input) str = this.input;
    if (str.search(/\d/) == -1) return true;
    return str.search(/[\wξω$]\d/) > -1 ? true : false;
}

Parser.prototype.parseAccessibilityFormula = function(str) {
    str = str.replace(/R/g, this.R);
    var matches = str.match(/[∀∃]./g);
    for (var i=0; i<matches.length; i++) {
        var v = matches[i][1];
        if (this.expressionType[v] && this.expressionType[v] != 'world variable') {
            var re = new RegExp(v, 'g');
            str = str.replace(re, this.getNewWorldVariable());
        }
        else {
            this.registerExpression(v, 'world variable', 0);
        }
    }
    var isPropositional = this.isPropositional;
    var formula = this.parseFormula(str);
    this.isPropositional = isPropositional;
    return formula;
}

Parser.prototype.parseTerms = function(str, boundVars) {
    log("parsing terms: "+str+" (boundVars "+boundVars+")");
    if (!str) return [];
    var result = [];
    str = str.replace(/^\((.+)\)$/, "$1");
    do {
        var termRE = this.readNumeralsAsSubscripts(str) ? /^[\wξω+*-]\d*/ : /^[\wξω+*-]/;
        var reTest = termRE.exec(str);
        if (!reTest || reTest.index != 0) {
            throw "I expected a (sequence of) term(s) instead of '" + str + "'.";
        }
        var nextTerm = reTest[0];
        str = str.substr(reTest[0].length);
        if (str.indexOf("(") == 0) {
            var args = "", openParens = 0, spos = 0;
            do {
                args += str.charAt(spos);
                if (str.charAt(spos) == "(") openParens++;
                else if (str.charAt(spos) == ")") openParens--;
                spos++;
            } while (openParens && spos < str.length);
            log("Arguments: "+args);
            nextTerm = [nextTerm].concat(this.parseTerms(args, boundVars));
            var arity = (nextTerm.length - 1);
            this.registerExpression(reTest[0], arity+"-ary function symbol", arity);
            str = str.substr(args.length);
        }
        else if (!boundVars.includes(nextTerm)) {
            this.registerExpression(nextTerm, 'individual constant', 0);
        }
        result.push(nextTerm);
        if (str.indexOf(",") == 0) str = str.substr(1);
    } while (str.length > 0);
    return result;
}
