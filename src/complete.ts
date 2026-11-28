import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  snippetCompletion as snip,
} from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { EditorState, Text } from "@codemirror/state";
import { NodeWeakMap, SyntaxNode } from "@lezer/common";
import { ModuleMembers, modules } from "./builtins";

/// Snippets for the constructs people write most often in Roc.
export const snippets: readonly Completion[] = [
  snip("${name} : ${Arg} -> ${Result}\n${name} = |${arg}| {\n\t${}\n}", {
    label: "fn",
    detail: "function with annotation",
    type: "keyword",
  }),
  snip("|${x}| ${}", { label: "|", detail: "lambda", type: "keyword" }),
  snip("match ${value} {\n\t${pattern} => ${}\n\t_ => ${}\n}", {
    label: "match",
    detail: "{ pattern => }",
    type: "keyword",
  }),
  snip("if ${condition} {\n\t${}\n} else {\n\t${}\n}", {
    label: "if",
    detail: "{ } else { }",
    type: "keyword",
  }),
  snip("if ${condition} ${then} else ${}", { label: "if", detail: "inline", type: "keyword" }),
  snip("for ${item} in ${list} {\n\t${}\n}", { label: "for", detail: "in", type: "keyword" }),
  snip("while ${condition} {\n\t${}\n}", { label: "while", detail: "loop", type: "keyword" }),
  snip("var $${name} = ${}", { label: "var", detail: "mutable variable", type: "keyword" }),
  snip("${Name} :: {}.{\n\t${}\n}", { label: "::", detail: "type module", type: "keyword" }),
  snip("${Name} := [${First}, ${Second}]", { label: ":=", detail: "tag union type", type: "keyword" }),
  snip("${Name} := {\n\t${field} : ${Type},\n}", { label: ":=", detail: "record type", type: "keyword" }),
  snip("expect {\n\t${}\n}", { label: "expect", detail: "test", type: "keyword" }),
  snip("import ${Module} exposing [${names}]", { label: "import", detail: "exposing", type: "keyword" }),
];

const keywords = (
  "if else match for in while var return crash break continue expect dbg " +
  "import exposing as and or where app module package platform"
)
  .split(" ")
  .map((label) => ({ label, type: "keyword" }));

function membersToCompletions(members: ModuleMembers): Completion[] {
  return [
    ...members.values.map((label) => ({ label, type: "function" })),
    ...(members.types ?? []).map((label) => ({ label, type: "type" })),
    ...(members.tags ?? []).map((label) => ({ label, type: "enum" })),
  ];
}

const builtinNames: Completion[] = [
  ...Object.keys(modules).map((label) => ({ label, type: "type" })),
  ...["Ok", "Err", "True", "False"].map((label) => ({ label, type: "enum" })),
];

// Nodes whose text is not code. Inside a string, the code in `${...}` is code
// again, so completion works there.
const NotCode = new Set(["String", "MultilineString", "Char", "LineComment", "DocComment"]);

function inCode(state: EditorState, pos: number) {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name == "Interpolation" && pos > node.from + 1) return true;
    if (NotCode.has(node.name)) return false;
  }
  return true;
}

const Identifier = /^[\w$!]*$/;

// A word straight after a dot names a member of a module or a field, and the
// sources for bare names have nothing useful to say there.
function afterDot(context: CompletionContext) {
  const word = context.matchBefore(/[\w!]*/);
  const from = word ? word.from : context.pos;
  return from > 0 && context.state.sliceDoc(from - 1, from) == ".";
}

const fixedNames = completeFromList([...snippets, ...keywords, ...builtinNames]);

/// Keywords, snippets and the builtin types and tags. It offers nothing inside
/// strings and comments, or after a dot.
export const rocCompletion: CompletionSource = (context) =>
  !inCode(context.state, context.pos) || afterDot(context) ? null : fixedNames(context);

// ── Modules and methods ───────────────────────────────────────────────────────

/// The members of a builtin module after its name and a dot: `List.` offers
/// `map` and `walk`, and `Str.` offers `split_on`.
export const moduleCompletionSource: CompletionSource = (context) => {
  if (!inCode(context.state, context.pos)) return null;
  const match = context.matchBefore(/(?:^|[^\w.$])([A-Z]\w*)\.[\w!]*$/);
  if (!match) return null;
  const module = /([A-Z]\w*)\.[\w!]*$/.exec(match.text)![1];
  const from = match.to - /[\w!]*$/.exec(match.text)![0].length;
  const members = modules[module];
  if (members) return { from, options: membersToCompletions(members), validFor: Identifier };
  const own = typeMembers(context.state, module);
  return own.length ? { from, options: own, validFor: Identifier } : null;
};

/// The functions and types in the `.{ }` block of a type defined in the file,
/// such as `Clock :: { ... }.{ create = ... }`, for `Clock.`.
function typeMembers(state: EditorState, name: string): Completion[] {
  const doc = state.doc;
  const found: Completion[] = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name != "TypeDefinition") return;
      const defName = node.node.getChild("TypeDefName");
      const block = node.node.getChild("MethodsBlock");
      if (!defName || !block || doc.sliceString(defName.from, defName.to) != name) return;
      found.push(...getScope(doc, block));
      return false;
    },
  });
  return found;
}

// Every function of the builtin types, for a method call such as `list.map`.
// Roc picks the function from the value's type, which completion can't know,
// so all of them are offered after the field names.
const allMethods: Completion[] = (() => {
  const seen = new Set<string>();
  const found: Completion[] = [];
  for (const members of Object.values(modules))
    for (const label of members.values)
      if (!seen.has(label)) {
        seen.add(label);
        found.push({ label, type: "method", boost: -1 });
      }
  return found;
})();

// A value that ends with one of these is a string or a list, so only that
// type's functions are offered.
function receiverType(text: string) {
  if (/"$/.test(text)) return modules.Str;
  if (/\]$/.test(text)) return modules.List;
  return null;
}

/// After a value and a dot, as in `model.` or `"text".`: the field names
/// written in the file, then the builtin functions that can be called as
/// methods.
export const fieldCompletionSource: CompletionSource = (context) => {
  if (!inCode(context.state, context.pos)) return null;
  const match = context.matchBefore(/(?:[\w$!]+|[)\]}"])\.\??[\w!]*$/);
  if (!match) return null;
  // `List.` names a module, and `1.` starts a number.
  if (/^[A-Z0-9]/.test(match.text)) return null;
  const word = /[\w!]*$/.exec(match.text)![0];
  const from = match.to - word.length;
  const doc = context.state.doc;
  const seen = new Set<string>();
  const options: Completion[] = [];
  syntaxTree(context.state).iterate({
    enter(node) {
      if (node.name != "FieldName") return;
      const label = doc.sliceString(node.from, node.to);
      if (!label || seen.has(label) || node.to == context.pos) return;
      seen.add(label);
      options.push({ label, type: "property" });
    },
  });
  const known = receiverType(match.text.slice(0, match.text.lastIndexOf(".")));
  if (known) options.push(...known.values.map((label) => ({ label, type: "method" })));
  else options.push(...allMethods.filter((o) => !seen.has(o.label)));
  return { from, options, validFor: Identifier };
};

// ── Names declared in the file ────────────────────────────────────────────────

// Every node here opens a scope: the names it binds are visible inside it and
// nowhere else. The functions of a type module are visible inside its `.{ }`
// block, and elsewhere through the type's name, as in `Clock.create`.
const ScopeNodes = new Set(["Program", "MethodsBlock", "Block", "Lambda", "MatchArm", "ForStatement"]);

// A type of "auto" makes a capitalised name a type and any other a function.
type Def = (node: SyntaxNode, type: string) => void;

// The names a pattern binds. In `{ value: d1, state } = step(s)` the left side
// is read as an expression, so its variables are the names it binds.
function boundNames(node: SyntaxNode, def: Def) {
  if (node.name == "PatternVariable" || node.name == "VariableName" || node.name == "MutableName")
    def(node, "variable");
  else if (node.name == "FieldName" || node.name == "TagName") return;
  else for (let ch = node.firstChild; ch; ch = ch.nextSibling) boundNames(ch, def);
}

function isFunctionType(node: SyntaxNode | null) {
  return node?.name == "FunctionType";
}

// What a statement adds to the scope around it. The walk doesn't go inside these
// statements, because any names bound inside them are in a scope of their own.
const gatherers: { [name: string]: (node: SyntaxNode, def: Def) => void } = {
  Assignment(node, def) {
    const target = node.firstChild?.firstChild;
    const value = node.firstChild?.nextSibling?.nextSibling;
    if (target?.name == "VariableName") def(target, value?.name == "Lambda" ? "function" : "variable");
    else if (target && target.name != "MutableName") boundNames(target, def);
  },
  TypeAnnotation(node, def) {
    const name = node.getChild("AnnotationName");
    if (name) def(name, isFunctionType(name.nextSibling?.nextSibling ?? null) ? "function" : "variable");
  },
  VarStatement(node, def) {
    const name = node.getChild("VariableDefinition");
    if (name) def(name, "variable");
  },
  TypeDefinition(node, def) {
    const name = node.getChild("TypeDefName");
    if (name) def(name, "type");
    const union = node.getChild("TagUnionType");
    if (union) for (const tag of union.getChildren("TagType")) if (tag.firstChild) def(tag.firstChild, "enum");
  },
  ImportStatement(node, def) {
    const names = node.getChildren("ModuleName");
    const name = names[names.length - 1];
    if (name) def(name, "namespace");
    const exposing = node.getChild("ExposingList");
    if (exposing)
      for (const item of exposing.getChildren("ExposedName"))
        def(item, "auto");
    const file = node.getChild("PatternVariable");
    if (file) def(file, "variable");
  },
};

// The names a scope node binds itself: a lambda's parameters, the variables in
// a `match` pattern and the item of a `for` loop.
function ownBindings(node: SyntaxNode, def: Def) {
  switch (node.name) {
    case "Lambda": {
      const params = node.getChild("ParamList");
      if (params) boundNames(params, def);
      break;
    }
    case "MatchArm":
      for (let ch = node.firstChild; ch && ch.name != "Guard" && ch.name != "=>"; ch = ch.nextSibling)
        boundNames(ch, def);
      break;
    case "ForStatement": {
      const item = node.firstChild?.nextSibling;
      if (item) boundNames(item, def);
      break;
    }
  }
}

const cache = new NodeWeakMap<readonly Completion[]>();

function getScope(doc: Text, node: SyntaxNode): readonly Completion[] {
  const cached = cache.get(node);
  if (cached) return cached;
  const completions: Completion[] = [];
  const seen = new Set<string>();
  const def: Def = (n, type) => {
    const label = doc.sliceString(n.from, n.to);
    if (!label || seen.has(label)) return;
    seen.add(label);
    completions.push({ label, type: type == "auto" ? (/^[A-Z]/.test(label) ? "type" : "function") : type });
  };
  ownBindings(node, def);
  const walk = (parent: SyntaxNode) => {
    for (let ch = parent.firstChild; ch; ch = ch.nextSibling) {
      const gather = gatherers[ch.name];
      if (gather) gather(ch, def);
      else if (!ScopeNodes.has(ch.name)) walk(ch);
    }
  };
  walk(node);
  cache.set(node, completions);
  return completions;
}

/// Completes the names declared in the file that are in scope at the cursor:
/// functions and values, types and their tags, imports, parameters, and the
/// names bound by `match`, `for` and `var`.
export const localCompletionSource: CompletionSource = (
  context: CompletionContext
): CompletionResult | null => {
  if (!inCode(context.state, context.pos) || afterDot(context)) return null;
  const word = context.matchBefore(/\$[\w!]*|[\w!]+/);
  if (!word && !context.explicit) return null;
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  let options: Completion[] = [];
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent)
    if (ScopeNodes.has(pos.name)) options = options.concat(getScope(context.state.doc, pos));
  // The name being typed is in the tree as a name of its own, and offering it
  // back as its own completion helps nobody.
  if (word) options = options.filter((o) => o.label != word.text);
  return { options, from: word ? word.from : context.pos, validFor: Identifier };
};
