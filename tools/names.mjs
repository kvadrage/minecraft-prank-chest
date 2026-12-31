// Names that don't exist, in the scripts that only a Bedrock server or a bot runs: there they show up after minutes, in the middle of a run.
// Nothing else is looked at (their types aren't checked): "cannot find name" and "has no such export".   node tools/names.mjs
import ts from "typescript";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
const R = fileURLToPath(new URL("..", import.meta.url)), SERVER = join(R, "tests/e2e/scripts"), BOTS = join(R, "tests/e2e/bot"), OURS = join(R, "src/behavior_pack/scripts");
const files = [SERVER, BOTS, join(R, "tests/e2e")].flatMap((d) => readdirSync(d).filter((f) => /\.m?js$/.test(f)).map((f) => join(d, f)));
const NODE = "process Buffer URL TextEncoder TextDecoder setTimeout clearTimeout setInterval clearInterval setImmediate structuredClone fetch performance".split(" ").map((n) => `declare const ${n}: any;`).join("\n");
const options = { allowJs: true, checkJs: true, noEmit: true, skipLibCheck: true, types: [], lib: ["lib.es2023.d.ts"], target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, moduleResolution: ts.ModuleResolutionKind.Bundler, rootDirs: [OURS, SERVER] };
const host = ts.createCompilerHost(options), extra = join(R, "tools/node-names.d.ts"), { getSourceFile, fileExists } = host;
host.fileExists = (f) => f === extra || fileExists.call(host, f);
host.getSourceFile = (f, ...a) => (f === extra ? ts.createSourceFile(f, NODE, a[0]) : getSourceFile.call(host, f, ...a));
const program = ts.createProgram([...files, join(R, "tools/console.d.ts"), extra], options, host);
const WRONG = new Set([2304, 2552, 2305, 2724, 2614]); // cannot find name (did you mean …), no exported member (did you mean …)
const found = files.flatMap((f) => { const s = program.getSourceFile(f); return s ? program.getSemanticDiagnostics(s).filter((d) => WRONG.has(d.code)).map((d) => `${relative(R, f)}:${s.getLineAndCharacterOfPosition(d.start).line + 1}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`) : [`${relative(R, f)}: not read`]; });
for (const f of found) console.error(f);
console.log(`names: ${files.length} files, ${found.length} wrong`);
process.exit(found.length ? 1 : 0);
