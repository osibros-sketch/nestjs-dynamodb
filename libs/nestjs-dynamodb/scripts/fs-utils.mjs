import { stat } from 'node:fs/promises';

/**
 * Only "not found" style errors mean a path is absent. Anything else
 * (EACCES, EIO, EMFILE, ...) is a real problem and must not be hidden.
 */
function isMissingPathError(error) {
  return error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
}

/** True if the path exists (file, directory, or anything else). */
export async function pathExists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isMissingPathError(error)) {
      return false;
    }

    throw error;
  }
}

/** True only if the path exists and is a regular file. */
export async function fileExists(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch (error) {
    if (isMissingPathError(error)) {
      return false;
    }

    throw error;
  }
}

/** Throws if the path does not exist. Use for directories. */
export async function assertExists(path, description) {
  if (!(await pathExists(path))) {
    throw new Error(`${description} not found: ${path}`);
  }
}

/** Throws if the path is not an existing regular file. */
export async function assertFile(path, description) {
  if (!(await fileExists(path))) {
    throw new Error(`${description} not found or is not a file: ${path}`);
  }
}
