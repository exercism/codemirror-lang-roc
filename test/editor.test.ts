// The grammar tests check the tree. These check what the tree is for: that the
// highlighter tags the right nodes, that new lines are indented, and that
// blocks fold.

import { expect, test } from "bun:test";
import { highlightTree, tagHighlighter, tags as t } from "@lezer/highlight";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, foldable, getIndentation, indentUnit } from "@codemirror/language";
import { roc, rocLanguage } from "../dist/index.js";

const probe = tagHighlighter([
  { tag: t.moduleKeyword, class: "module" },
  { tag: t.definitionKeyword, class: "definition" },
  { tag: t.controlKeyword, class: "control" },
  { tag: t.operatorKeyword, class: "operatorKeyword" },
  { tag: t.number, class: "number" },
  { tag: t.string, class: "string" },
  { tag: t.character, class: "char" },
  { tag: t.lineComment, class: "comment" },
  { tag: t.docComment, class: "doc" },
  { tag: t.namespace, class: "namespace" },
  { tag: t.definition(t.variableName), class: "defVariable" },
  { tag: t.function(t.variableName), class: "call" },
  { tag: t.function(t.propertyName), class: "method" },
  { tag: t.special(t.variableName), class: "mutable" },
  { tag: t.variableName, class: "variable" },
  { tag: t.definition(t.typeName), class: "defType" },
  { tag: t.typeName, class: "type" },
  { tag: t.className, class: "tag" },
  { tag: t.propertyName, class: "property" },
  { tag: t.operator, class: "operator" },
  { tag: t.definitionOperator, class: "defOperator" },
  { tag: t.typeOperator, class: "typeOperator" },
]);

function classes(code: string) {
  const tree = rocLanguage.parser.parse(code);
  const found: { [text: string]: string } = {};
  highlightTree(tree, probe, (from, to, cls) => {
    // The first use of each piece of text decides its class.
    found[code.slice(from, to)] ??= cls;
  });
  return found;
}

function stateOf(doc: string) {
  const created = EditorState.create({ doc, extensions: [roc(), indentUnit.of("\t")] });
  ensureSyntaxTree(created, doc.length, 5000);
  return created.update({}).state;
}

test("the highlighter tags each kind of token", () => {
  const found = classes(
    [
      "import Leap exposing [is_leap_year]",
      "",
      "## The clock.",
      "Clock :: { minute : U8 }.{",
      "\tcreate : U8 -> Clock",
      "\tcreate = |hour| {",
      "\t\tvar $total = 'a'",
      "\t\tused = elsewhere",
      '\t\tname = "x${hour}"',
      "\t\tif hour > 1 and True Ok(List.len(hour.to_str())) else Err(Bad) # done",
      "\t}",
      "}",
    ].join("\n")
  );
  expect(found["import"]).toBe("module");
  expect(found["Leap"]).toBe("namespace");
  expect(found["## The clock."]).toBe("doc");
  expect(found["Clock"]).toBe("defType");
  expect(found["::"]).toBe("typeOperator");
  expect(found["U8"]).toBe("type");
  expect(found["minute"]).toBe("property");
  expect(found["hour"]).toBe("defVariable");
  expect(found["elsewhere"]).toBe("variable");
  expect(found["create"]).toBe("defVariable");
  expect(found["var"]).toBe("definition");
  expect(found["$total"]).toBe("defVariable");
  expect(found["'a'"]).toBe("char");
  expect(found["name"]).toBe("defVariable");
  expect(found["if"]).toBe("control");
  expect(found["and"]).toBe("operatorKeyword");
  expect(found[">"]).toBe("operator");
  expect(found["1"]).toBe("number");
  expect(found["True"]).toBe("tag");
  expect(found["List"]).toBe("namespace");
  expect(found["len"]).toBe("call");
  expect(found["to_str"]).toBe("method");
  expect(found["# done"]).toBe("comment");
  expect(found["="]).toBe("defOperator");
});

test("new lines are indented inside blocks and after an unfinished line", () => {
  const indentAt = (doc: string) => {
    const pos = doc.indexOf("‸");
    const state = stateOf(doc.slice(0, pos) + doc.slice(pos + 1));
    return getIndentation(state, pos);
  };
  expect(indentAt("f = |x| {\n‸\n}")).toBe(4);
  expect(indentAt("f = |x| {\n\ty = match x {\n‸\n\t}\n}")).toBe(8);
  expect(indentAt("f = |x| {\n\tx\n‸}")).toBe(0);
  expect(indentAt("f = |x|\n‸")).toBe(4);
  expect(indentAt("xs = [\n‸\n]")).toBe(4);
});

test("blocks, records and match bodies fold", () => {
  const doc = "f = |x| {\n\tmatch x {\n\t\t1 => 2\n\t\t_ => 3\n\t}\n}\n";
  const state = stateOf(doc);
  expect(foldable(state, 0, doc.indexOf("\n"))).not.toBeNull();
  const line2 = state.doc.line(2);
  expect(foldable(state, line2.from, line2.to)).not.toBeNull();
});
