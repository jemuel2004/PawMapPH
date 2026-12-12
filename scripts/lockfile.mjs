// Keeps package-lock.json installable on every platform, not only on the computer that wrote it.
//
// Packages with native code (sharp, lightningcss, Tailwind's oxide, the ESLint resolver) ship one build
// per platform as optional dependencies. npm can record only the Windows builds, for example when the
// lock file is rebuilt while node_modules exists (npm/cli#4828). Windows keeps working, but `npm ci` on
// GitHub Actions and in the Docker images (Linux) then installs no build at all and the checks fail.
//
//   npm run lockfile:check    lists the packages whose other builds are missing (exit code 1 if any)
//   npm run lockfile:repair   adds them, without changing anything already in the lock file
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const nameOf = (path) => path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);

/** Lock file entries whose optional dependencies have no entry to resolve to, with the names missing. */
function incomplete(lock) {
  const entries = lock.packages;
  const resolves = (from, name) => {
    // The same lookup as Node's: the package's own node_modules, then each one above it.
    for (let base = from; ; ) {
      if (entries[`${base ? `${base}/` : ""}node_modules/${name}`]) return true;
      if (!base) return false;
      const parent = base.lastIndexOf("/node_modules/");
      base = parent === -1 ? "" : base.slice(0, parent);
    }
  };
  const found = new Map();
  for (const [path, entry] of Object.entries(entries)) {
    const missing = Object.keys(entry.optionalDependencies ?? {}).filter((name) => !resolves(path, name));
    if (missing.length) found.set(path, missing);
  }
  return found;
}

function check(lock) {
  const gaps = incomplete(lock);
  if (!gaps.size) {
    console.log("package-lock.json has the builds for every platform.");
    return 0;
  }
  console.error("package-lock.json is missing other platforms' builds of:");
  for (const [path, names] of gaps) console.error(`  ${nameOf(path)}@${lock.packages[path].version} (${names.length} builds)`);
  console.error("GitHub Actions and the Docker images run Linux, where `npm ci` would leave these packages without a build.");
  console.error("Fix it with: npm run lockfile:repair");
  return 1;
}

// npm looks up a package's optional dependencies again only when it resolves that package afresh, and it
// does that only for what the project asks for directly. So, in a scratch copy: drop the incomplete
// packages, ask for each of them directly at its locked version, rebuild the lock file, then take the
// requests away again and rebuild once more. Nothing is written unless every earlier entry is unchanged.
function repair(lock) {
  const gaps = incomplete(lock);
  if (!gaps.size) return check(lock);

  const work = mkdtempSync(join(tmpdir(), "lockfile-repair-"));
  try {
    const manifest = readJson(join(root, "package.json"));
    for (const file of ["package.json", ...(manifest.workspaces ?? []).map((dir) => `${dir}/package.json`)]) {
      mkdirSync(dirname(join(work, file)), { recursive: true });
      copyFileSync(join(root, file), join(work, file));
    }

    const copy = structuredClone(lock);
    const asked = {};
    for (const [path, names] of gaps) {
      const name = nameOf(path);
      if (path !== `node_modules/${name}`) {
        throw new Error(`${path} sits inside another package, which this repair doesn't handle. ` +
          "Delete node_modules and package-lock.json, then run npm install (this may update versions within their ranges).");
      }
      asked[name] = lock.packages[path].version;
      delete copy.packages[path];
      for (const build of Object.keys(lock.packages[path].optionalDependencies)) {
        if (!names.includes(build)) delete copy.packages[`node_modules/${build}`];
      }
    }
    writeJson(join(work, "package-lock.json"), copy);
    writeJson(join(work, "package.json"), { ...manifest, devDependencies: { ...manifest.devDependencies, ...asked } });

    // The npm that runs this script (npm_execpath), aimed explicitly at the scratch copy.
    const npm = process.env.npm_execpath;
    const args = ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund", "--prefix", work];
    const install = () => npm && /\.[cm]?js$/.test(npm)
      ? execFileSync(process.execPath, [npm, ...args], { cwd: work, stdio: "inherit" })
      : execFileSync("npm", args, { cwd: work, stdio: "inherit", shell: process.platform === "win32" });
    install();
    copyFileSync(join(root, "package.json"), join(work, "package.json"));
    install();

    const repaired = readJson(join(work, "package-lock.json"));
    for (const [path, entry] of Object.entries(lock.packages)) {
      if (!isDeepStrictEqual(repaired.packages[path], entry)) {
        throw new Error(`the rebuild changed ${path || "the project's own entry"}, so package-lock.json was left as it was.`);
      }
    }
    const left = incomplete(repaired);
    if (left.size) throw new Error(`still missing builds of ${[...left.keys()].map(nameOf).join(", ")}; package-lock.json was left as it was.`);

    copyFileSync(join(work, "package-lock.json"), join(root, "package-lock.json"));
    const added = Object.keys(repaired.packages).length - Object.keys(lock.packages).length;
    console.log(`Added ${added} entries to package-lock.json (the missing builds and their helpers). No version changed.`);
    return 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const mode = process.argv[2];
if (mode !== "check" && mode !== "repair") {
  console.error("Usage: node scripts/lockfile.mjs check|repair");
  process.exit(2);
}
const lock = readJson(join(root, "package-lock.json"));
try {
  process.exitCode = mode === "check" ? check(lock) : repair(lock);
} catch (error) {
  console.error(`lockfile ${mode}: ${error.message}`);
  process.exitCode = 1;
}
