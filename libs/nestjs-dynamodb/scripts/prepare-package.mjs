import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertExists, assertFile, fileExists } from './fs-utils.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const libraryDir = resolve(scriptDir, '..');
const monorepoRoot = resolve(libraryDir, '../..');

const buildDir = resolve(monorepoRoot, 'dist/libs/nestjs-dynamodb');
const packageDir = resolve(monorepoRoot, 'dist/packages/nestjs-dynamodb');

const sourcePackageJson = resolve(libraryDir, 'package.json');
const licenseFile = resolve(monorepoRoot, 'LICENSE');
const readmeFile = resolve(libraryDir, 'README.md');

const runtimeDir = resolve(buildDir, 'src');
const typesDir = resolve(buildDir, 'types');

const runtimeEntry = 'src/index.js';
const typesEntry = 'types/index.d.ts';

function validateMetadata(packageMetadata) {
  const requiredFields = [
    'name',
    'version',
    'description',
    'author',
    'license',
    'type',
  ];

  for (const field of requiredFields) {
    if (!packageMetadata[field]) {
      throw new Error(`Missing required package metadata: ${field}`);
    }
  }

  if (
    !Array.isArray(packageMetadata.keywords) ||
    packageMetadata.keywords.length === 0
  ) {
    throw new Error('Package keywords must be a non-empty array.');
  }

  if (
    !packageMetadata.keywords.every(
      (keyword) => typeof keyword === 'string' && keyword.trim() !== '',
    )
  ) {
    throw new Error('Package keywords must be non-empty strings.');
  }
}

async function validateBuildArtifacts() {
  // Validate runtime and declaration output directories.
  await assertExists(runtimeDir, 'Runtime build output');
  await assertExists(typesDir, 'Type declaration output');

  // Validate entry points.
  await assertFile(resolve(buildDir, runtimeEntry), 'Runtime entry point');

  await assertFile(
    resolve(buildDir, typesEntry),
    'Type declaration entry point',
  );

  // Validate runtime source map.
  await assertFile(
    resolve(buildDir, `${runtimeEntry}.map`),
    'Runtime source map',
  );

  // Validate license.
  await assertFile(licenseFile, 'License file');

  // Validate README.
  await assertFile(readmeFile, 'README file');
}

async function validatePreparedPackage(packageJson) {
  const errors = [];

  if (!packageJson.name) {
    errors.push('Package name is missing.');
  }

  if (!packageJson.version) {
    errors.push('Package version is missing.');
  }

  if (packageJson.type !== 'module') {
    errors.push('Package type must be "module".');
  }

  if (!packageJson.exports?.['.']) {
    errors.push('Package root export "." is missing.');
  }

  if (!packageJson.exports?.['./package.json']) {
    errors.push('Package root export "./package.json" is missing.');
  }

  if (!packageJson.engines?.node) {
    errors.push('Package engines.node is missing.');
  }

  if (!packageJson.publishConfig?.access) {
    errors.push('Package publishConfig.access is missing.');
  }

  // Validate runtime entry point.
  const packageRuntimeEntry = packageJson.exports?.['.']?.import;

  if (!packageRuntimeEntry) {
    errors.push('Package root import entry is missing.');
  } else if (!(await fileExists(resolve(packageDir, packageRuntimeEntry)))) {
    errors.push(`Runtime entry point not found: ${packageRuntimeEntry}`);
  }

  // Validate declaration entry point.
  const packageTypesEntry =
    packageJson.exports?.['.']?.types ?? packageJson.types;

  if (!packageTypesEntry) {
    errors.push('Type declaration entry point is missing.');
  } else if (!(await fileExists(resolve(packageDir, packageTypesEntry)))) {
    errors.push(`Type declaration entry point not found: ${packageTypesEntry}`);
  }

  // Validate LICENSE.
  if (!(await fileExists(resolve(packageDir, 'LICENSE')))) {
    errors.push('LICENSE file is missing.');
  }

  // Validate README.
  if (!(await fileExists(resolve(packageDir, 'README.md')))) {
    errors.push('README.md file is missing.');
  }

  // Validate runtime source map.
  if (packageRuntimeEntry) {
    const runtimeMap = `${packageRuntimeEntry}.map`;

    if (!(await fileExists(resolve(packageDir, runtimeMap)))) {
      errors.push(`Runtime source map not found: ${runtimeMap}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Package validation failed:\n${errors.map((error) => `- ${error}`).join('\n')}`,
    );
  }
}

async function preparePackage() {
  const packageMetadata = JSON.parse(await readFile(sourcePackageJson, 'utf8'));

  // Validate source package metadata.
  validateMetadata(packageMetadata);

  // Validate build artifacts before assembling the package.
  await validateBuildArtifacts();

  // Start with a clean staging directory.
  await rm(packageDir, { recursive: true, force: true });
  await mkdir(packageDir, { recursive: true });

  // Copy runtime output, including source maps.
  await cp(runtimeDir, resolve(packageDir, 'src'), {
    recursive: true,
  });

  // Copy declaration output.
  await cp(typesDir, resolve(packageDir, 'types'), {
    recursive: true,
  });

  // Copy license.
  await cp(licenseFile, resolve(packageDir, 'LICENSE'));

  // Copy README.
  await cp(readmeFile, resolve(packageDir, 'README.md'));

  // Construct the publishable package manifest.
  const preparedPackageJson = {
    name: packageMetadata.name,
    version: packageMetadata.version,
    description: packageMetadata.description,
    author: packageMetadata.author,
    license: packageMetadata.license,
    type: packageMetadata.type,
    main: './src/index.js',
    types: './types/index.d.ts',
    exports: {
      '.': {
        types: './types/index.d.ts',
        import: './src/index.js',
      },
      './package.json': './package.json',
    },
    engines: {
      node: '>=22',
    },
    publishConfig: {
      access: 'public',
    },
    files: ['src', 'types', 'LICENSE', 'README.md'],
    keywords: packageMetadata.keywords,
    ...(packageMetadata.dependencies && {
      dependencies: packageMetadata.dependencies,
    }),
    ...(packageMetadata.peerDependencies && {
      peerDependencies: packageMetadata.peerDependencies,
    }),
  };

  const packageJsonPath = resolve(packageDir, 'package.json');

  await writeFile(
    packageJsonPath,
    `${JSON.stringify(preparedPackageJson, null, 2)}\n`,
    'utf8',
  );

  // Validate the assembled package.
  await validatePreparedPackage(preparedPackageJson);

  console.log(
    `Package preparation and validation passed: ${preparedPackageJson.name}@${preparedPackageJson.version}`,
  );

  console.log(`Package prepared at: ${packageDir}`);
}

await preparePackage();
