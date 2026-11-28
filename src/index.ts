import { parser } from "./syntax.grammar";
import { LRLanguage, LanguageSupport } from "@codemirror/language";

export const rocLanguage = LRLanguage.define({ name: "roc", parser });

export function roc() {
  return new LanguageSupport(rocLanguage);
}
