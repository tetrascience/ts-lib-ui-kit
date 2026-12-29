/**
 * Source gate for UXT-484: motion the reduced-motion fallback cannot reach.
 *
 * `src/index.tailwind.css` suppresses animations and transitions under
 * `prefers-reduced-motion` for `[data-slot]` elements only — kit CSS may not
 * claim markup the kit does not own (AGENTS.md › Styling), so it cannot select
 * `.animate-spin` or every descendant of a kit component. The price is one
 * rule for contributors: **an element that animates or transitions carries
 * `data-slot` itself.** Nothing else in CI sees a violation: the element keeps
 * moving for a user who asked it not to, and axe cannot detect motion.
 *
 * This audit reads every component source file and fails on a JSX element whose
 * `className` contains a motion utility (`animate-*`, `transition*`) when that
 * element
 *
 *  - has no `data-slot` attribute of its own, or
 *  - applies the utility to its descendants through a child variant
 *    (`[&_svg]:transition-all`, `*:animate-spin`), where the element that
 *    moves is one this audit cannot see.
 *
 * A component imported from the kit, or declared in the same file, is trusted
 * to put the `className` it receives on a `data-slot` element; third-party
 * components (Radix primitives, lucide icons, `motion.div`) are not, because
 * they render whatever attributes they are given.
 *
 * The kit's own animated utilities (`ts-spin-pulse`, `ts-border-shimmer`, …)
 * need no `data-slot`: the fallback selects them by their kit-owned name.
 *
 * Class strings reached through an identifier (a `cva()` table, a helper that
 * returns classes) are out of this audit's sight. The Storybook suite covers
 * those from the other side: `.storybook/motion-audit.ts` checks the computed
 * style of every element each story renders.
 *
 * Run: `yarn check:reduced-motion`. Its unit test runs it over `src/`, so
 * `yarn test` fails on a violation too.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

export type MotionViolationKind =
  /** A motion utility on an element with no `data-slot` of its own. */
  | "missing-data-slot"
  /** A motion utility applied to descendants through a child variant. */
  | "descendant-variant";

export interface MotionViolation {
  file: string;
  line: number;
  /** The JSX tag, as written. */
  tag: string;
  /** The offending class tokens, as written. */
  tokens: string[];
  kind: MotionViolationKind;
}

/** Splits `data-[state=open]:before:animate-in` on the colons outside brackets. */
function splitVariants(token: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of token) {
    if (char === "[" || char === "(") depth += 1;
    if (char === "]" || char === ")") depth -= 1;
    if (char === ":" && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

/** Whether a utility (variants stripped) starts or carries motion. */
export function isMotionUtility(utility: string): boolean {
  const name = utility.replace(/^!|!$/gu, "");
  if (name === "transition") return true;
  if (name.startsWith("transition-")) return name !== "transition-none";
  if (name.startsWith("animate-")) return name !== "animate-none";
  return false;
}

/**
 * Whether a variant moves the utility onto other elements: `*:`, `**:`, or an
 * arbitrary variant with a combinator (`[&_svg]:`, `[&>svg]:`, `[&~*]:`).
 * `[&:hover]:` and `[&[data-open]]:` still style the element itself.
 */
export function isDescendantVariant(variant: string): boolean {
  if (variant === "*" || variant === "**") return true;
  const arbitrary = /^\[(.*)\]$/u.exec(variant);
  if (!arbitrary) return false;
  const selector = arbitrary[1];
  if (selector.startsWith("@")) return false;
  return /&\s*[_>+~\s]/u.test(selector) || /[_\s>+~]\s*&/u.test(selector);
}

interface MotionToken {
  token: string;
  onDescendant: boolean;
}

/** The motion utilities in a class string. */
export function motionTokens(classText: string): MotionToken[] {
  const found: MotionToken[] = [];
  for (const token of classText.split(/\s+/u)) {
    if (!token) continue;
    const parts = splitVariants(token);
    const utility = parts.pop() ?? "";
    if (!isMotionUtility(utility)) continue;
    found.push({ token, onDescendant: parts.some((variant) => isDescendantVariant(variant)) });
  }
  return found;
}

/** Every string a `className={…}` expression can contribute, however it is assembled. */
function classStrings(node: ts.Node, out: string[] = []): string[] {
  if (ts.isStringLiteralLike(node)) out.push(node.text);
  else if (ts.isTemplateExpression(node)) {
    out.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text));
  }
  // A block body: `forEachChild` stops at the first truthy return.
  ts.forEachChild(node, (child) => {
    classStrings(child, out);
  });
  return out;
}

const KIT_IMPORT = /^(?:@\/|\.{1,2}\/)/u;

/**
 * Names this file can use as a JSX tag and trust to own a `data-slot` element:
 * components imported from the kit, and components declared here.
 */
function trustedComponents(source: ts.SourceFile): Set<string> {
  const trusted = new Set<string>();
  const isComponentInitializer = (init: ts.Expression): boolean => {
    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return true;
    // `withRef("X", X)`, `memo(X)`, `memo(withRef(…))` — wrappers around a component.
    return ts.isCallExpression(init) && /^(?:React\.)?(?:withRef|memo)$/u.test(init.expression.getText(source));
  };

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      if (!KIT_IMPORT.test(statement.moduleSpecifier.text)) continue;
      const clause = statement.importClause;
      if (clause?.name) trusted.add(clause.name.text);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) trusted.add(element.name.text);
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      trusted.add(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(declaration.name) &&
          declaration.initializer &&
          isComponentInitializer(declaration.initializer)
        )
          trusted.add(declaration.name.text);
      }
    }
  }
  return trusted;
}

function attribute(
  element: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  name: string,
): ts.JsxAttribute | undefined {
  return element.attributes.properties.find(
    (property): property is ts.JsxAttribute => ts.isJsxAttribute(property) && property.name.getText() === name,
  );
}

/**
 * `<CollapsibleTrigger asChild><button className="transition-colors" /></CollapsibleTrigger>`:
 * Radix `Slot` merges the parent's props, `data-slot` included, onto its only
 * child, so the child is covered whenever the `asChild` parent is.
 */
function inheritsSlot(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement, trusted: Set<string>): boolean {
  const element = ts.isJsxOpeningElement(node) ? node.parent : node;
  let parent: ts.Node = element.parent;
  // `{children ?? <button />}` and `{cond && <button />}` still render as the direct child.
  while (ts.isJsxExpression(parent) || ts.isBinaryExpression(parent) || ts.isParenthesizedExpression(parent)) {
    parent = parent.parent;
  }
  if (!ts.isJsxElement(parent)) return false;
  const opening = parent.openingElement;
  if (!attribute(opening, "asChild")) return false;
  return trusted.has(opening.tagName.getText()) || attribute(opening, "data-slot") !== undefined;
}

/** Audits one source file. `file` is only used to label the violations. */
export function auditSource(file: string, text: string): MotionViolation[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const trusted = trustedComponents(source);
  const violations: MotionViolation[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const className = attribute(node, "className");
      if (className?.initializer) {
        const tokens = classStrings(className.initializer).flatMap((value) => motionTokens(value));
        const tag = node.tagName.getText(source);
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        const onDescendants = tokens.filter((token) => token.onDescendant).map((token) => token.token);
        const onSelf = tokens.filter((token) => !token.onDescendant).map((token) => token.token);

        if (onDescendants.length > 0) {
          violations.push({ file, line, tag, tokens: onDescendants, kind: "descendant-variant" });
        }
        if (onSelf.length > 0 && !trusted.has(tag) && !attribute(node, "data-slot") && !inheritsSlot(node, trusted)) {
          violations.push({ file, line, tag, tokens: onSelf, kind: "missing-data-slot" });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  return violations;
}

const SKIPPED_FILE = /\.(?:stories|test|spec)\.tsx$/u;

function componentFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" || entry.name === "__fixtures__" ? [] : componentFiles(full);
    }
    return entry.name.endsWith(".tsx") && !SKIPPED_FILE.test(entry.name) ? [full] : [];
  });
}

/** Audits every component source file under `srcDir`. */
export function auditKit(srcDir: string): MotionViolation[] {
  return componentFiles(srcDir).flatMap((file) =>
    auditSource(path.relative(path.dirname(srcDir), file), fs.readFileSync(file, "utf8")),
  );
}

export function formatViolation(violation: MotionViolation): string {
  const where = `${violation.file}:${violation.line} <${violation.tag}>`;
  const tokens = violation.tokens.join(" ");
  return violation.kind === "descendant-variant"
    ? `${where} applies motion to its descendants (${tokens}). Put the class on the element that moves, with a data-slot.`
    : `${where} has motion (${tokens}) but no data-slot, so the prefers-reduced-motion fallback cannot reach it.`;
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");
  const violations = auditKit(srcDir);
  if (violations.length > 0) {
    console.error(`Reduced-motion audit: ${violations.length} element(s) outside the fallback's reach.\n`);
    for (const violation of violations) console.error(`  ${formatViolation(violation)}`);
    console.error("\nSee AGENTS.md › Reduced motion.");
    process.exit(1);
  }
  console.log("Reduced-motion audit: every animated element carries data-slot.");
}
