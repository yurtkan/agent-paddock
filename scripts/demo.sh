#!/bin/sh
# Load the prototype data into the trial instance: 3 projects, 12 tasks and 7 simulated agents.
# Start with `scripts/trial.sh open`.
# Usage: scripts/demo.sh FOLDER        (FOLDER must be empty or absent)
#        scripts/demo.sh close FOLDER  (close the spaces and agents created by this demo)
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export ROOT HERDR_APP_HOME="$ROOT/.trial" HC_SESSION=agent-paddock-trial HERDR_TELEMETRY=0 HERDR_APP_NO_UPDATE=1
unset HC_TERMINAL_ID

# Find space IDs for the folders created by this demo.
demo_spaces() {
  herdr-app ls | node -e 'const k=process.argv[1];const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
    for (const s of v.spaces) if ((s.folder??"").startsWith(k+"/")) console.log(s.id)' "$1"
}

if [ "${1:-}" = close ]; then
  K="$(cd "${2:?folder required}" && pwd -P)"
  [ -f "$K/.demo" ] || { echo "$K was not created by this script." >&2; exit 1; }
  # Addresses can be reused. Check that each registered agent still belongs to the demo.
  unknown=0
  while read -r kind id; do
    case "$kind" in
      agent)
        cwd="$(hc get "$id" --json 2>/dev/null | node -e 'try{console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).cwd??"")}catch{}' || true)"
        case "$cwd" in "$K"/*) hc kill "$id" >/dev/null 2>&1 || true ;; esac ;;
      space) ;;
      *) unknown=1 ;;
    esac
  done <"$K/.demo"
  active_spaces=" $(demo_spaces "$K" | tr '\n' ' ') "
  while read -r kind id; do
    [ "$kind" = space ] || continue
    case "$active_spaces" in
      *" $id "*) herdr-app do space.close "{\"id\":\"$id\",\"confirmed\":true}" >/dev/null </dev/null ;;
    esac
  done <"$K/.demo"
  [ "$unknown" = 0 ] || echo "Close any entries in the old demo format manually." >&2
  echo "Closed the demo. Files are in: $K"
  exit 0
fi

mkdir -p "${1:?Usage: scripts/demo.sh FOLDER | close FOLDER}"
K="$(cd "$1" && pwd -P)"
[ -z "$(ls -A "$K")" ] || { echo "$K is not empty. Choose a new folder." >&2; exit 1; }
herdr-app status >/dev/null || { echo "The trial window is closed. Run scripts/trial.sh open." >&2; exit 1; }
: >"$K/.demo"
mkdir "$K/.tools"

repo() { # name branch message minutes changed_files
  P="$K/$1"
  mkdir "$P"
  git -C "$P" init -q -b "$2"
  echo "sample" >"$P/README.md"
  git -C "$P" add README.md
  T="$(($(date +%s) - $4 * 60)) +0000"
  GIT_AUTHOR_DATE="$T" GIT_COMMITTER_DATE="$T" \
    git -C "$P" -c user.name=sample -c user.email=sample@example.invalid -c commit.gpgsign=false commit -q -m "$3"
  i=0
  while [ "$i" -lt "$5" ]; do i=$((i + 1)); echo "$i" >"$P/changed-$i.txt"; done
}
repo mobile-app offline-queue "Add queue record" 4 7
repo website menu-layout "Make the menu keyboard navigable" 18 4
repo api-service main "Add pagination tests" 11 0

# Report the simulated agent state via OSC 7501, print its transcript and echo replies.
cat >"$K/.tools/agent" <<'SIMULATED_AGENT'
#!/bin/sh
printf '\033]7501;state=%s:app=%s\033\\' "$2" "$1"
printf '%b\n' "$3"
while IFS= read -r line; do printf '› %s\n' "$line"; done
SIMULATED_AGENT
for tool in claude codex agy; do cp "$K/.tools/agent" "$K/.tools/$tool"; chmod +x "$K/.tools/$tool"; done

open_space() {
  herdr-app do space.new "{\"folder\":\"$K/$1\",\"focus\":false}" >/dev/null
  i=0
  while [ "$i" -lt 30 ]; do
    id="$(herdr-app ls | node -e 'const k=process.argv[1];const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
      console.log(v.spaces.find((s)=>s.folder===k)?.id??"")' "$K/$1")"
    [ -n "$id" ] && { echo "space $id" >>"$K/.demo"; echo "$id"; return; }
    i=$((i + 1)); sleep 0.3
  done
  echo "$1 could not be opened as a space." >&2; return 1
}
S_MOBILE="$(open_space mobile-app)"
S_WEB="$(open_space website)"
S_API="$(open_space api-service)"

agent() { # name tool status space project parent text
  parent_flag=""
  [ -z "$6" ] || parent_flag="--parent $6"
  # shellcheck disable=SC2086
  address="$(hc run --bg --json --name "$1" --cwd "$K/$5" $parent_flag --no-notify \
    --label "herdr.space=$4" --label "herdr.tab=demoTab$$$1" -- "$K/.tools/$2" "$2" "$3" "$7" |
    node -e 'const v=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(v.address??v.terminal?.address??"")')"
  [ -n "$address" ] || { echo "$1 could not be started." >&2; return 1; }
  echo "agent $address" >>"$K/.demo"
  echo "$address"
}
A="$(agent manager claude working "$S_MOBILE" mobile-app "" 'Plan approved, work packages assigned.\n\n● session-refresh       → writer-1 (Claude Sonnet)\n● offline-queue         → writer-2 (Codex Sol)\n● notification-settings → reviewer (Codex Sol)\n\nWaiting for agents…')"
WRITER_ONE="$(agent writer-1 claude working "$S_MOBILE" mobile-app "$A" '● Editing src/auth/session.ts\n  + const left = expiresAt - Date.now()\n  + if (left < THRESHOLD) await refresh()\n\n● npm test -- auth\n  ✓ refreshes an expired session\n  ✓ refreshes once for concurrent requests\n  … 6 more tests running')"
WRITER_TWO="$(agent writer-2 codex blocked "$S_MOBILE" mobile-app "$A" 'Wrote src/queue/store.ts.\n\nRun the migration that upgrades the local database?\n\n  npm run migrate:local')"
REVIEWER="$(agent reviewer codex working "$S_MOBILE" mobile-app "$A" '● git diff main...notification-settings\n  3 files reviewed\n\nReading the remaining files…')"
agent tester claude working "$S_MOBILE" mobile-app "$A" '● Measuring startup time\n  2 of 3 runs finished' >/dev/null
WEB="$(agent web-reviewer codex working "$S_WEB" website "$A" '● git diff main...menu-layout\n  4 files reviewed\n\nmedium | src/menu.tsx:48 | Esc does not close the menu\nlow    | src/menu.css:12 | unused rule')"
API="$(agent api-writer claude done "$S_API" api-service "$A" '✓ 24 tests passed\n\nPagination finished. Report written:\n  report/pagination.md')"

# Close each space's initial empty shell tab after opening the agent tabs.
sleep 1
herdr-app ls | node -e 'const ids=process.argv.slice(1);const v=JSON.parse(require("fs").readFileSync(0,"utf8"));
  for (const s of v.spaces) if (ids.includes(s.id)) console.log(s.tabs[0].id)' "$S_MOBILE" "$S_WEB" "$S_API" |
  while read -r tab; do herdr-app do tab.close "{\"id\":\"$tab\",\"confirmed\":true}" >/dev/null; done

K="$K" WRITER_ONE="$WRITER_ONE" WRITER_TWO="$WRITER_TWO" REVIEWER="$REVIEWER" WEB="$WEB" API="$API" node --input-type=module <<'BOARD'
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { parse, write } = await import(pathToFileURL(`${process.env.ROOT}/agent-paddock/mods/agent-paddock/core/board.js`));
const e = process.env;
const now = Date.now();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MODEL = { Opus: ["claude", "opus"], Sonnet: ["claude", "sonnet"], Sol: ["codex", "sol"], Luna: ["codex", "luna"], Hydrogen: ["agy", "hydrogen"] };
const toolFor = (name) => ({ tool: MODEL[name][0], model: MODEL[name][1] });
const task = (number, name, stage, writer, reviewer, extra = {}) => {
  const completedAt = stage === "done" ? now - (number % 6) * DAY - 60 * MINUTE : null;
  return {
    number, name, stage, writer: toolFor(writer), reviewer: toolFor(reviewer), writerAgent: null, reviewerAgent: null, dependsOn: [],
    criteria: [{ name: "Tests pass", completed: completedAt !== null }, { name: "No review findings left", completed: completedAt !== null }],
    question: null, previousStage: null, createdAt: now - 8 * DAY, changedAt: completedAt ?? now - 20 * MINUTE,
    ...(completedAt !== null && { completedAt: completedAt }), ...extra,
  };
};
const boards = {
  "mobile-app": [7, [
    task(1, "Refresh the session before it expires", "in-progress", "Sonnet", "Sol", { writerAgent: e.WRITER_ONE }),
    task(2, "Offline action queue", "waiting", "Sol", "Sonnet", {
      writerAgent: e.WRITER_TWO, dependsOn: [], previousStage: "in-progress",
      question: { text: "Run the migration that upgrades the local database?", description: "The queue code is written. Tests need the schema upgrade.",
        options: ["Yes, run it once", "No"], time: now - 4 * MINUTE, agent: e.WRITER_TWO },
    }),
    task(3, "Notification settings screen", "review", "Sonnet", "Sol", { reviewerAgent: e.REVIEWER }),
    task(4, "Profile photo upload", "plan", "Sol", "Sonnet", { dependsOn: [1] }),
    task(5, "Simplify error messages", "plan", "Luna", "Sonnet"),
    task(6, "Sign-in screen tests", "done", "Hydrogen", "Sol"),
    task(7, "Theme variables", "done", "Sonnet", "Sol"),
  ]],
  "website": [10, [
    task(8, "Keyboard navigable menu", "review", "Sonnet", "Sol", { reviewerAgent: e.WEB }),
    task(9, "Contact form validation", "plan", "Sol", "Sonnet"),
    task(10, "Compress images", "done", "Luna", "Sonnet"),
  ]],
  "api-service": [12, [
    task(11, "Paginate list endpoints", "waiting", "Sonnet", "Sol", {
      writerAgent: e.API, previousStage: "review",
      question: { text: "Pagination is finished. Do you approve?", description: "24 tests passed and the Codex review has no open findings.",
        options: ["Approve", "Send back"], time: now - 11 * MINUTE, agent: e.API },
    }),
    task(12, "Rate limit", "done", "Sonnet", "Sol"),
  ]],
};
for (const [project, [lastNumber, tasks]] of Object.entries(boards)) {
  const folder = `${e.K}/${project}/.herdr`;
  mkdirSync(folder);
  const text = write({ version: 1, lastNumber, tasks });
  parse(text);
  writeFileSync(`${folder}/board.json`, text, { flag: "wx" });
}
BOARD
echo "Demo created: $K"
echo "To close: scripts/demo.sh close $K"
