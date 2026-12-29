// Builds packaging/dist/app: everything the exhibit needs, in one folder that
// runs on a computer with nothing installed. Run `pnpm build` first, then:
//
//   pnpm package [version]
//
// The folder is laid out like the repository, so the code finds its files the
// same way in both:
//
//   runtime/node(.exe)          the Node running this script
//   runtime/python/             a complete Python with vision's packages
//   ops/dist, server/dist       our TypeScript, bundled into single files
//   game/dist, panel/dist       the built pages
//   vision/src, contract/       copied as they are
//   VERSION
//
// packaging/windows/installer.iss turns the folder into an installer.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DIST = join(REPO, "packaging", "dist");
const APP = join(DIST, "app");
const WINDOWS = process.platform === "win32";
const version = process.argv[2] ?? "0.0.0";
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" isn't a version like 1.2.3`);

const run = (command: string, args: string[]) =>
  execFileSync(command, args, {
    cwd: REPO,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
const copy = (path: string, to = path) =>
  cpSync(join(REPO, path), join(APP, to), {
    recursive: true,
    filter: (source) => !source.includes("__pycache__"),
  });

for (const page of ["game", "panel"]) {
  if (!existsSync(join(REPO, page, "dist", "index.html")))
    throw new Error("Run `pnpm build` first");
}
rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(APP, "runtime"), { recursive: true });

// Our own code. Node can't run TypeScript from inside node_modules, and the
// workspace links there don't survive being copied, so we bundle instead.
await build({
  absWorkingDir: REPO,
  entryPoints: {
    "ops/dist/main": "ops/src/main.ts",
    "ops/dist/close": "ops/src/close.ts",
    "server/dist/index": "server/src/index.ts",
    "server/dist/choose-camera": "server/src/choose-camera.ts",
  },
  outdir: APP,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Some packages (ws) still use require(), which ES modules don't have.
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});
for (const path of ["game/dist", "panel/dist", "vision/src", "contract/schemas"]) copy(path);
for (const path of ["contract/defaults", "ops/exhibit.env.example", "LICENSE", "NOTICE"])
  copy(path);
writeFileSync(join(APP, "VERSION"), `${version}\n`);

// Node: the very program that ran the tests.
cpSync(process.execPath, join(APP, "runtime", WINDOWS ? "node.exe" : "node"));

// Python: uv's builds run from any folder. A fresh copy, never the shared one.
const pythons = join(DIST, "python");
const pythonVersion = readFileSync(join(REPO, "vision", ".python-version"), "utf8").trim();
run("uv", ["python", "install", pythonVersion, "--install-dir", pythons, "--no-bin"]);
const found = readdirSync(pythons, { withFileTypes: true }).find(
  (entry) => entry.isDirectory() && entry.name.startsWith("cpython-"),
);
if (!found) throw new Error("uv didn't install a Python");
const pythonDir = join(APP, "runtime", "python");
cpSync(join(pythons, found.name), pythonDir, { recursive: true, verbatimSymlinks: true });
const python = WINDOWS ? join(pythonDir, "python.exe") : join(pythonDir, "bin", "python3");

// Exactly the packages in vision/uv.lock, checked against their hashes.
const requirements = join(DIST, "requirements.txt");
const lock = ["--directory", "vision", "--locked", "--no-dev", "--no-emit-project"];
run("uv", ["export", ...lock, "--output-file", requirements, "--quiet"]);
const target = ["--python", python, "--break-system-packages", "--link-mode", "copy"];
run("uv", ["pip", "install", ...target, "--require-hashes", "-r", requirements]);
// Compile now: staff can't write to Program Files, so Python would otherwise
// compile everything again at every start. Python's own tests don't all compile.
const compile = ["-m", "compileall", "-q", "--invalidation-mode", "unchecked-hash"];
run(python, [
  ...compile,
  "-x",
  "[\\\\/](tests?|lib2to3)[\\\\/]",
  join(pythonDir, WINDOWS ? "Lib" : "lib"),
  join(APP, "vision", "src"),
]);

writeFileSync(join(APP, "THIRD-PARTY-LICENSES.txt"), nodeLicences());
console.log(`Built ${APP}, version ${version}`);

/** The licences of the npm packages we ship. Python's come with its packages. */
function nodeLicences(): string {
  type Listed = Record<string, { name: string; versions: string[]; paths: string[] }[]>;
  // pnpm is a script on Windows, which needs a shell to run.
  const listed = JSON.parse(
    execFileSync("pnpm licenses list --prod --recursive --json", {
      cwd: REPO,
      encoding: "utf8",
      shell: true,
    } as never),
  ) as Listed;
  const texts = Object.entries(listed).flatMap(([licence, packages]) =>
    packages.map(({ name, versions, paths }) => {
      const file = readdirSync(paths[0]!).find((entry) => /^licen[cs]e/i.test(entry));
      const text = file ? readFileSync(join(paths[0]!, file), "utf8") : "(no licence file)";
      return `${name} ${versions.join(", ")} (${licence})\n\n${text.trim()}\n`;
    }),
  );
  const intro = "Node.js: https://github.com/nodejs/node/blob/main/LICENSE\n";
  return [intro, ...texts].join(`\n${"-".repeat(70)}\n\n`);
}
