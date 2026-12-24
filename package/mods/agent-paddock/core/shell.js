// Quote paths passed to agents in shell commands.
import { t } from "./language.js";

/** Use single quotes on Unix and double quotes for Windows shells. Reject paths that cannot be quoted safely. */
export function shellPath(path, platform) {
  if (platform !== "windows") return `'${path.replace(/'/g, "'\\''")}'`;
  if (/["%$`]/.test(path)) {
    throw new Error(t("This path cannot be safely written in a command: {path}. Remove the \" % $ ` characters from the folder name.", { path }));
  }
  // Double trailing backslashes before the closing quote.
  return `"${path.replace(/\\+$/, "$&$&")}"`;
}
