# Roc language support for CodeMirror

![NPM Version](https://img.shields.io/npm/v/@exercism/codemirror-lang-roc)

This package gives the CodeMirror 6 editor a Lezer grammar for Roc, with highlighting, indentation, folding and autocompletion.
Exercism uses it in the in-browser editor for the Roc track.

It reads the syntax of the current Roc compiler, which is the one the Exercism track uses. This includes `|x|` lambdas, `match x { ... }`, `if a b else c`, method calls such as `list.map(f)`, type modules such as `Leap :: {}.{ ... }`, `var $x`, `for` and `while` loops, and `?` for errors.
It doesn't read the older syntax with `\x ->` lambdas, `when ... is` and `module [...]` headers.

⚠️ To keep the package working on the Exercism website, don't change the versions of these packages:

```json
"@codemirror/language": "^6.10.1",
"@lezer/highlight": "^1.2.0",
"@lezer/lr": "^1.4.0"
```

## Install

- NPM: `npm install @exercism/codemirror-lang-roc`
- Yarn: `yarn add @exercism/codemirror-lang-roc`
- Bun: `bun add @exercism/codemirror-lang-roc`

## Usage

```js
import { EditorView, basicSetup } from "codemirror";
import { roc } from "@exercism/codemirror-lang-roc";

new EditorView({
  extensions: [basicSetup, roc()],
  parent: document.body,
});
```

## What it does

- It highlights keywords, strings, characters, numbers, comments, definitions, function and method calls, types, tags, record fields and operators.
- It indents new lines inside `{ }`, `[ ]` and `( )`, and after a line that leaves an expression unfinished. It folds blocks, records, `match` bodies, type modules, lists and tag unions.
- Its autocompletion offers:
  - keywords, and snippets for a function with its annotation, a lambda, `match`, `if`, `for`, `while`, `var`, a type module, a nominal type, `expect` and an import.
  - the builtin types and tags, such as `List`, `U64`, `Ok` and `True`.
  - a builtin module's functions after its name and a dot, such as `List.map`, `Str.split_on` or `Dict.insert`. This covers `Str`, `List`, `Dict`, `Set`, `Try` (and `Result`), `Bool`, `Box`, `Iter`, `Stream`, `Hasher`, `Num` and each number type.
  - the functions of a type defined in the file after its name, such as `Clock.create`.
  - after a value and a dot, the record fields written in the file and then the builtin functions that can be called as methods. After a string or a list, it offers only that type's functions.
  - the names declared in the file that are in scope at the cursor: functions and values, `var` variables, types and their tags, imported names, lambda parameters, and the names bound by `match`, `for` and destructuring.

`src/builtins.ts` lists the builtin functions. They come from `src/build/roc/Builtin.roc` in the Roc compiler, and the comment at the top of the file names the commit.

## How the grammar reads spaces

Roc ends a statement at the point where its expression can't go on, so the grammar treats new lines as spaces.
Spaces matter in a few places, and the external tokenizer in `src/tokens.ts` handles them:

- `f(x)` calls `f`, and `f (x)` is `f` followed by `(x)`.
- `a - 1` and `a-1` subtract, and `a -1` and `[-1]` start a negative number. This lets a `match` arm such as `-1 => 9` follow another arm.
- `x?` returns the error early, and `x ? |e| Other(e)` changes the error first.
- A capitalised name followed by a dot and a name, as in `List.map`, is a module or type name.

`{ x }` could be a block or a record. The parser tries both and keeps the record when both fit.

## Prerequisites

- [Bun](https://bun.sh/)

## Setup

Run `bun install` to install all dependencies.

## Developing

To help with development, run `bun run dev`.
This starts a [Vite](https://vite.dev/) dev server (usually at http://localhost:5173/) that renders `index.html` with some sample Roc code.

The grammar is in `src/syntax.grammar`, the external tokenizer is in `src/tokens.ts`, and the completion is in `src/complete.ts` and `src/builtins.ts`.

## Building

Run `bun run prepare` to build the package into `dist/`.
It runs Rollup under Bun's runtime, because one of the Rollup plugins doesn't load in recent versions of Node.

## Testing

Run `bun run test`. It builds the package and then runs the tests in `test/`.

- `test/cases/*.txt` hold the grammar tests, in [Lezer's test format](https://lezer.codemirror.net/docs/guide/#running-the-grammar).
- `test/completion.test.ts` checks what the completion offers at a given position.
- `test/editor.test.ts` checks highlighting, indentation and folding.

## Resources

- [CodeMirror](https://codemirror.net/docs/)
- [Lezer](https://lezer.codemirror.net/docs/guide/)

## Publishing

To publish a new version, set `version` in `package.json` and commit it.
Then push a tag made of `v` followed by that version, for example `v1.0.0`.
The tag starts the Publish workflow, which builds and tests the package and publishes it to npm.
If the tag differs from `version`, the workflow stops before it publishes.
