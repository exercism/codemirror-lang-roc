import { parser } from "./syntax.grammar";
import {
  LRLanguage,
  LanguageSupport,
  continuedIndent,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
} from "@codemirror/language";
import { styleTags, tags as t } from "@lezer/highlight";
import {
  fieldCompletionSource,
  localCompletionSource,
  moduleCompletionSource,
  rocCompletion,
  snippets,
} from "./complete";

export const rocLanguage = LRLanguage.define({
  name: "roc",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        "Block Record NominalRecord MatchBody MethodsBlock RecordType RecordPattern PackageList":
          delimitedIndent({ closing: "}" }),
        "List ListPattern TagUnionType ExposingList WhereClause": delimitedIndent({ closing: "]" }),
        "ArgList ParenExpression NominalValue TupleType TuplePattern TypeArgs":
          delimitedIndent({ closing: ")" }),
        // A line that carries on an expression, such as `|> List.map(f)` or a
        // branch of an `if` without braces, sits one step in.
        "Assignment TypeAnnotation MatchArm Lambda": continuedIndent(),
        IfExpression: continuedIndent({ except: /^\s*else\b/ }),
      }),
      foldNodeProp.add({
        "Block Record NominalRecord MatchBody MethodsBlock RecordType PackageList": foldInside,
        "List TagUnionType ExposingList ArgList": foldInside,
      }),
      styleTags({
        "import exposing as app module package platform": t.moduleKeyword,
        "var where": t.definitionKeyword,
        "if else match for for! in while return crash break continue": t.controlKeyword,
        "expect dbg": t.keyword,
        "and or": t.operatorKeyword,
        Number: t.number,
        "String MultilineStringLine": t.string,
        Char: t.character,
        Escape: t.escape,
        "InterpolationStart Interpolation/}": t.special(t.brace),
        LineComment: t.lineComment,
        DocComment: t.docComment,
        Wildcard: t.atom,
        "Qualifier ModuleName PackageName": t.namespace,
        VariableName: t.variableName,
        MutableName: t.special(t.variableName),
        "AnnotationName VariableDefinition PatternVariable": t.definition(t.variableName),
        "AssignTarget/VariableName AssignTarget/Record/VariableName": t.definition(t.variableName),
        "AssignTarget/Record/RecordField/VariableName": t.definition(t.variableName),
        "AssignTarget/ParenExpression/VariableName": t.definition(t.variableName),
        "AssignTarget/MutableName": t.definition(t.special(t.variableName)),
        "CallExpression/VariableName CallExpression/ScopedName/VariableName":
          t.function(t.variableName),
        "CallExpression/MemberExpression/PropertyName": t.function(t.propertyName),
        "FieldName PropertyName": t.propertyName,
        "Tag TagName": t.className,
        TypeDefName: t.definition(t.typeName),
        "TypeName TypeVariable": t.typeName,
        "ArithOp/... CompareOp/... RangeOp/... PipeOp/... DefaultOp/... LogicOp/...": t.operator,
        '"?"': t.operator,
        '"=" ":="': t.definitionOperator,
        '":" "::"': t.typeOperator,
        '"->" "=>" "|" "||"': t.punctuation,
        '".." "." ".?" ".{" ".("': t.derefOperator,
        ",": t.separator,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "#" },
    closeBrackets: { brackets: ["(", "[", "{", '"', "'"] },
    indentOnInput: /^\s*([\}\]\)]|else\b)$/,
  },
});

/// Roc language support, with completion for keywords, snippets, the builtin
/// modules and the names declared in the file.
export function roc() {
  return new LanguageSupport(rocLanguage, [
    rocLanguage.data.of({ autocomplete: rocCompletion }),
    rocLanguage.data.of({ autocomplete: moduleCompletionSource }),
    rocLanguage.data.of({ autocomplete: fieldCompletionSource }),
    rocLanguage.data.of({ autocomplete: localCompletionSource }),
  ]);
}

export { parser, snippets, rocCompletion, moduleCompletionSource, fieldCompletionSource, localCompletionSource };
