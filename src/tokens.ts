import { ExternalTokenizer } from "@lezer/lr";
import { callParen, unaryMinus, minus, Qualifier, spacedQuestion } from "./syntax.grammar.terms";

const isLetter = (ch: number) =>
  (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch == 95;
const isIdentChar = (ch: number) => isLetter(ch) || (ch >= 48 && ch <= 57);
const isSpace = (ch: number) => ch == 32 || ch == 9 || ch == 10 || ch == 13 || ch < 0;

const OPEN_PAREN = 40,
  QUESTION = 63,
  MINUS = 45,
  GREATER = 62,
  DOT = 46;

// The characters that can end an expression. `(` straight after one of these
// calls it, as in `f(x)`, `Ok(1)`, `read!(n)` or `make()(x)`.
function endsExpression(ch: number) {
  return isIdentChar(ch) || ch == 33 /* ! */ || ch == 41 /* ) */ || ch == 93 /* ] */ ||
    ch == 125 /* } */ || ch == 39 /* ' */ || ch == 34 /* " */ || ch == 63 /* ? */;
}

export const tokens = new ExternalTokenizer((input, stack) => {
  const next = input.next;

  if (next == OPEN_PAREN) {
    if (endsExpression(input.peek(-1)) && stack.canShift(callParen)) input.acceptToken(callParen, 1);
    return;
  }

  // `a - 1` and `a-1` subtract, while `a -1` and `[-1]` start a negative number,
  // as they do in Roc. Where only one of them fits, that one is used.
  if (next == MINUS) {
    const after = input.peek(1);
    if (after == GREATER) return;
    const canUnary = stack.canShift(unaryMinus);
    const canBinary = stack.canShift(minus);
    if (!canUnary && !canBinary) return;
    const unary = canUnary && (!canBinary || (isSpace(input.peek(-1)) && !isSpace(after)));
    input.acceptToken(unary ? unaryMinus : minus, 1);
    return;
  }

  // `x?` returns the error early, and `x ? |e| Other(e)` or `x ? Str.inspect`
  // changes the error first. A space before the `?` tells them apart.
  if (next == QUESTION) {
    if (input.peek(1) != QUESTION && isSpace(input.peek(-1)) && stack.canShift(spacedQuestion))
      input.acceptToken(spacedQuestion, 1);
    return;
  }

  // `List.map`, `Str.Utf8Problem` and `Random.Generator(U8)` start with the name
  // of a module or a type. `Foo.{ ... }` is a nominal record, so it doesn't.
  if (next >= 65 && next <= 90) {
    let len = 1;
    while (isIdentChar(input.peek(len))) len++;
    if (input.peek(len) == DOT && isLetter(input.peek(len + 1)) && stack.canShift(Qualifier))
      input.acceptToken(Qualifier, len);
  }
}, { contextual: true });
