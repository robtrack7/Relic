// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

/**
 * Words that belong in the specification, not in front of a GM.
 *
 * Each has a plain way to say it: an entity is a card, a proposal is a
 * suggestion, evidence is notes from play, a pending claim is not settled yet.
 * Pencil, Ink, Settled and Disputed are Relic's own words and are welcome.
 */
const SPEC = /\b(entit(?:y|ies)|assert(?:ion|ions|ed)|provenance|predicate|semantic|canonical|composition|maturity|proposals?|proposed|pending|awaiting|(?<!Microphone )unavailable|revision|workflow|reconcil\w*|evidence|metadata|instance|established?|autonomous|collaborative|(?:could not|couldn’t|unable to) confirm|unconfirmed|confirmation required|world (?:object|material)s?|in this workspace)\b/i;

const SHOWN = new Set(["aria-label", "title", "placeholder", "label", "alt", "hint", "description", "heading", "detail", "emptyMessage"]);
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const at = path.join(dir, entry.name);
  return entry.isDirectory() ? files(at) : /\.tsx?$/.test(entry.name) && !/stories|fixtures|harness|\.d\.ts/.test(entry.name) ? [at] : [];
});

/** Text a GM can read or hear in one file: words between tags, labels, and whole sentences held in strings. */
function shown(file: string): { line: number; text: string }[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { line: number; text: string }[] = [];
  const add = (node: ts.Node, text: string) => { found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: text.replace(/\s+/g, " ").trim() }); };
  const words = (node: ts.Node) => ts.isStringLiteralLike(node) ? node.text : ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map(span => "…" + span.literal.text).join("") : null;
  const visit = (node: ts.Node, label: boolean): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isTaggedTemplateExpression(node)) return;
    // Words for the developer: the console, and errors that name an argument.
    if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(source))) return;
    if (ts.isJsxText(node)) return add(node, node.text);
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(source), on = /^on[A-Z]/.test(name);
      if (node.initializer && (on || SHOWN.has(name) || !ts.isStringLiteral(node.initializer))) visit(node.initializer, SHOWN.has(name));
      return;
    }
    const text = words(node);
    if (text !== null && (label || /^[A-Z“][^A-Z]*[ .!?…]/.test(text) && / /.test(text) || /^[A-Z][a-z]+$/.test(text) || /^ [·a-z]/.test(text))) add(node, text);
    ts.forEachChild(node, child => visit(child, label && !ts.isBinaryExpression(node)));
  };
  visit(source, false);
  return found;
}

it("speaks to the GM in plain words, not the specification’s", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const heard = ["components", "app"].flatMap(dir => files(path.join(root, dir))).flatMap(file =>
    shown(file).filter(({ text }) => SPEC.test(text)).map(({ line, text }) => `${path.relative(root, file).replace(/\\/g, "/")}:${line} · ${text.slice(0, 140)}`));
  expect(heard).toEqual([]);
});

/** Words the GM crossed out in the design file. Each has a shorter one that says the state and stops. */
const CROSSED_OUT = /Now[ ,·]+after Session|nothing blocking|Enter Stage|\bIn Stage\b|Set it in ink|Flow only|Set aside on the shelf|Ask about this world|High confidence|Save & settle|^Differently$|\bcarriage\b|\bcollections?\b|Open Focus|\bGo inside\b|Bring in\b|goes in as ink|Throw(n)? away|no longer here|Relic could not|^(That|This|Your)\b.* could not be|Only you see this|Nothing is waiting|Couldn’t reach (the world|Relic)/;
it("doesn’t bring back the words the GM crossed out", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const heard = ["components", "app"].flatMap(dir => files(path.join(root, dir))).flatMap(file =>
    shown(file).filter(({ text }) => CROSSED_OUT.test(text)).map(({ line, text }) => `${path.relative(root, file).replace(/\\/g, "/")}:${line} · ${text.slice(0, 140)}`));
  expect(heard).toEqual([]);
});
