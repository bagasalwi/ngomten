import { describe, expect, test } from "bun:test";
import path from "node:path";
import ts from "typescript";

/**
 * 12 Nov 2026: every Reels Card render of a video failed with "Cannot access 'reelsSourceStart'
 * before initialization" because `let reelsSourceStart` sat below its first use in render.ts.
 * The renderer is never typechecked and the render tests call its helpers, not `render()`, so
 * nothing caught it. TypeScript flags a variable used before its declaration (TS2448 and friends);
 * this test asks it about the renderer and worker sources.
 */
const USED_BEFORE_DECLARATION = new Set([2448, 2449, 2450]);
const ROOT = path.resolve(import.meta.dir, "..");
const ENTRIES = ["apps/video-renderer/src/render.ts", "apps/video-renderer/src/index.ts", "apps/worker/src/index.ts"];

describe("renderer: no variable used before its declaration", () => {
  test("TypeScript finds no TS2448 / TS2449 / TS2450 in the renderer and worker", () => {
    const program = ts.createProgram(ENTRIES.map((file) => path.join(ROOT, file)), {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      esModuleInterop: true,
      resolveJsonModule: true,
      skipLibCheck: true,
      noEmit: true,
      types: [],
    });
    const found = program
      .getSourceFiles()
      .filter((file) => !file.isDeclarationFile && !file.fileName.includes("node_modules"))
      .flatMap((file) => program.getSemanticDiagnostics(file))
      .filter((d) => USED_BEFORE_DECLARATION.has(d.code))
      .map((d) => {
        const where = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start) : null;
        const file = d.file ? path.relative(ROOT, d.file.fileName) : "?";
        return `${file}:${where ? where.line + 1 : "?"} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
      });
    expect(found).toEqual([]);
  }, 120_000);
});
