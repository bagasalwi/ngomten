/**
 * Deploy pre-check: no variable used before its declaration in the renderer and worker.
 *
 * 12 Nov 2026: every Reels Card render of a video failed with "Cannot access 'reelsSourceStart'
 * before initialization" because `let reelsSourceStart` sat below its first use in render.ts
 * (6ab2c50). The renderer is never typechecked and the render tests call its helpers, not
 * `renderVideo()`, so nothing caught it. TypeScript flags it as TS2448 (let/const), TS2449
 * (class) or TS2450 (enum); this asks for exactly those, since the rest of the renderer is not
 * type-clean. Run by ~/nkscripts/deploy-batch.sh; exits 1 and lists the places when any is found.
 * (A bun test did this first, but `bun test` runs every file in one process and the ffmpeg
 * render tests hung alongside it.)
 *
 *   bun scripts/check-declarations.ts
 */
import path from "node:path";
import ts from "typescript";

const USED_BEFORE_DECLARATION = new Set([2448, 2449, 2450]);
const ROOT = path.resolve(import.meta.dir, "..");
const ENTRIES = ["apps/video-renderer/src/render.ts", "apps/video-renderer/src/index.ts", "apps/worker/src/index.ts"];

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
if (found.length) {
  console.error(`Used before its declaration (would throw at run time):\n  ${found.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-declarations: OK (${program.getSourceFiles().filter((f) => !f.fileName.includes("node_modules")).length} files)`);
