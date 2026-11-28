// These tests put the cursor at the `‸` in each snippet of code and ask every
// completion source the language provides what it would offer there.

import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { CompletionContext } from "@codemirror/autocomplete";
import type { CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { roc } from "../dist/index.js";

async function labelsAt(code: string, explicit = false) {
  const pos = code.indexOf("‸");
  const doc = code.slice(0, pos) + code.slice(pos + 1);
  // A new state parses for a short time and then stops, which on a busy machine
  // leaves the tree unfinished. This finishes the parse, and the empty
  // transaction hands the finished tree to the state.
  const created = EditorState.create({ doc, extensions: [roc()] });
  ensureSyntaxTree(created, doc.length, 5000);
  const state = created.update({}).state;
  const context = new CompletionContext(state, pos, explicit);
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos);
  const labels: string[] = [];
  for (const source of sources) {
    const result = (await source(context)) as CompletionResult | null;
    if (result) for (const option of result.options) labels.push(option.label);
  }
  return labels;
}

async function offers(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).toContain(name);
}

async function withholds(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).not.toContain(name);
}

test("keywords, snippets and builtin names are offered", async () => {
  await offers("f = |x| ma‸", "match");
  await offers("f = |x| i‸", "if");
  await offers("fn‸", "fn");
  await offers("f = |x| {\n\tva‸\n}", "var");
  await offers("f = O‸", "Ok", "Err");
  await offers("f : L‸", "List", "U64", "Str");
});

test("module members are offered after the module name", async () => {
  await offers("f = List.‸", "map", "fold", "keep_if", "len");
  await offers("f = Str.sp‸", "split_on", "to_utf8");
  await offers("f = Num.‸", "U64", "Dec");
  await offers("f = Dict.‸", "empty", "insert", "get");
  await offers("f = Set.‸", "from_list", "contains");
  await offers("f = Result.‸", "map_ok", "map_err");
  await offers("f = Try.‸", "map_ok", "Ok");
  await offers("f = U64.‸", "to_str", "pow");
  await withholds("f = List.‸", "match", "Str", "with_ascii_lowercased");
  await withholds("f = Str.‸", "keep_if");
});

test("the functions of a type defined in the file are offered after its name", async () => {
  const code = "Clock :: { hour : U8 }.{\n\tcreate : U8 -> Clock\n\tcreate = |h| { hour: h }\n}\n\nc = Clock.‸";
  await offers(code, "create");
});

test("methods and fields are offered after a value and a dot", async () => {
  await offers("f = |r| r.‸", "map", "split_on");
  await offers('f = "abc".‸', "to_utf8");
  await withholds('f = "abc".‸', "keep_if");
  await offers("p = { name: 1 }\nf = |r| r.na‸", "name");
});

test("names declared in the file are offered where they are in scope", async () => {
  const code = [
    "Clock :: {}.{",
    "\tcreate : U8 -> U8",
    "\tcreate = |hour| {",
    "\t\tminutes = hour * 60",
    "\t\tvar $total = minutes",
    "\t\t‸",
    "\t}",
    "}",
    "",
    "helper = |x| x",
  ].join("\n");
  await offers(code.replace("‸", "m‸"), "minutes");
  await offers(code.replace("‸", "h‸"), "hour", "helper");
  await offers(code.replace("‸", "$‸"), "$total");
  await offers(code.replace("‸", "cr‸"), "create");
  await offers(code.replace("‸", "Cl‸"), "Clock");
});

test("names out of scope are withheld", async () => {
  const code = [
    "Clock :: {}.{",
    "\tcreate = |hour| {",
    "\t\tminutes = hour * 60",
    "\t\tminutes",
    "\t}",
    "}",
    "",
    "other = m‸",
  ].join("\n");
  await withholds(code, "minutes", "hour", "create");
  await offers(code, "match");
});

test("match patterns, destructuring and imports bind names", async () => {
  await offers("f = |x| match x {\n\tOk(value) => val‸\n}", "value");
  await offers("f = |s| {\n\t{ value: d1, state } = step(s)\n\td‸\n}", "d1", "state");
  await offers("f = |xs| {\n\tfor item in xs {\n\t\tit‸\n\t}\n}", "item");
  await offers("import Leap exposing [is_leap_year]\n\nf = is‸", "is_leap_year");
  await offers("Category := [Ones, Twos]\n\nf = O‸", "Ones");
});

test("nothing is offered in strings or comments, but code in a string's ${} is completed", async () => {
  await withholds('name = 1\nf = "na‸"', "name", "match");
  await withholds("name = 1\n# na‸", "name");
  await offers('name = 1\nf = "${na‸}"', "name");
});
