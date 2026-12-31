// Compare paths and check for absolute paths using the supplied platform.

/** Normalize paths for comparison and pass the original paths to commands. */
export function normalizePathKey(path, platform) {
  if (platform !== "windows") return path.replace(/\/+/g, "/").replace(/(?<=.)\/$/, "");
  const plain = path.replace(/\//g, "\\");
  const unc = plain.startsWith("\\\\");
  let y = plain.replace(/\\+/g, "\\");
  if (unc) y = `\\${y}`;
  // Keep the slash at the Windows drive root.
  if (!/^([A-Za-z]:)?\\$/.test(y)) y = y.replace(/\\$/, "");
  return y.toLowerCase();
}

/** Unix accepts slash roots. Windows accepts drive roots and UNC paths. */
export function isAbsolutePath(path, platform) {
  if (platform !== "windows") return path.startsWith("/");
  return /^[A-Za-z]:[\\/]/.test(path) || /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(path);
}
