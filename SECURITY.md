# Security

Only the latest version is supported.

Please do not report vulnerabilities in a public issue. Use **Security → Report a vulnerability** on the GitHub repository (private vulnerability reporting). Include the version, your operating system and steps to reproduce. Remove tokens, paths and project names from logs.

Agent Paddock runs with your user's permissions: it starts local programs, sends text to agent terminals and edits the files listed in the README. Project settings in `.herdr/settings.json` can come from a repository you cloned; custom instructions are shown for approval before they are sent to an agent.
