import { mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { fileExists } from './fs-utils.mjs';

// `exec` (rather than `execFile`) so that `npm` resolves to `npm.cmd` on
// Windows. The command is built only from paths derived by this script.
const execAsync = promisify(exec);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const libraryDir = resolve(scriptDir, '..');
const monorepoRoot = resolve(libraryDir, '../..');

const packageDir = resolve(monorepoRoot, 'dist/packages/nestjs-dynamodb');
const archiveDir = resolve(monorepoRoot, 'dist/packages/archives');

/** Strip a leading "./" so manifest paths match npm's tarball paths. */
function toArchivePath(path) {
  return path.replace(/^\.\//, '');
}

async function validatePreparedPackage() {
  const packageJsonPath = resolve(packageDir, 'package.json');

  if (!(await fileExists(packageJsonPath))) {
    throw new Error(
      `Prepared package manifest not found: ${packageJsonPath}\n` +
        'Run the package preparation step first.',
    );
  }

  let packageJson;

  try {
    packageJson = JSON.parse(await readFile(packageJsonPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Unable to read prepared package manifest: ${error.message}`,
    );
  }

  if (typeof packageJson.name !== 'string' || !packageJson.name.trim()) {
    throw new Error('Prepared package has an invalid package name.');
  }

  if (typeof packageJson.version !== 'string' || !packageJson.version.trim()) {
    throw new Error('Prepared package has an invalid version.');
  }

  if (packageJson.type !== 'module') {
    throw new Error('Prepared package must have type "module".');
  }

  return packageJson;
}

/**
 * `npm pack --json` output differs between npm versions: older versions print
 * an array of reports, newer ones print an object keyed by package name.
 */
function extractPackReport(parsed) {
  if (Array.isArray(parsed)) {
    return parsed[0];
  }

  if (parsed?.filename) {
    return parsed;
  }

  return Object.values(parsed ?? {})[0];
}

async function runNpmPack() {
  let stdout;
  let stderr;

  try {
    ({ stdout, stderr } = await execAsync(
      `npm pack "${packageDir}" --pack-destination "${archiveDir}" --json --ignore-scripts`,
      {
        cwd: monorepoRoot,
        windowsHide: true,
      },
    ));
  } catch (error) {
    const details = error.stderr?.trim() || error.message;

    throw new Error(`npm pack failed:\n${details}`);
  }

  // npm writes notices and warnings to stderr; the JSON report is on stdout.
  if (stderr?.trim()) {
    console.warn(stderr.trim());
  }

  let report;

  try {
    report = extractPackReport(JSON.parse(stdout));
  } catch {
    throw new Error(`Unable to parse npm pack output:\n${stdout}`);
  }

  if (!report?.filename || !Array.isArray(report.files)) {
    throw new Error(`Unexpected npm pack output:\n${stdout}`);
  }

  return report;
}

function validateArchiveContents(report, packageJson) {
  const runtimeEntry = packageJson.exports?.['.']?.import;
  const typesEntry = packageJson.exports?.['.']?.types ?? packageJson.types;

  const required = ['package.json', 'LICENSE', 'README.md'];

  if (runtimeEntry) {
    required.push(
      toArchivePath(runtimeEntry),
      `${toArchivePath(runtimeEntry)}.map`,
    );
  }

  if (typesEntry) {
    required.push(toArchivePath(typesEntry));
  }

  const packed = new Set(report.files.map((file) => file.path));
  const missing = required.filter((path) => !packed.has(path));

  if (missing.length > 0) {
    throw new Error(
      `Archive is missing expected files:\n${missing
        .map((path) => `- ${path}`)
        .join('\n')}`,
    );
  }
}

async function packPackage() {
  const packageJson = await validatePreparedPackage();

  await mkdir(archiveDir, { recursive: true });

  // `npm pack` overwrites an existing archive of the same name.
  const report = await runNpmPack();

  const archivePath = resolve(archiveDir, report.filename);

  if (!(await fileExists(archivePath))) {
    throw new Error(`Expected archive was not created: ${archivePath}`);
  }

  try {
    validateArchiveContents(report, packageJson);
  } catch (error) {
    await rm(archivePath, { force: true });
    throw error;
  }

  console.log(
    `Archive validated: ${report.files.length} files, ` +
      `${report.unpackedSize} bytes unpacked`,
  );

  console.log(`Archive created at: ${archivePath}`);
}

await packPackage();
