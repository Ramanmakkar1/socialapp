#!/bin/zsh
# WP6 browser smoke: opens every /app route in a logged-in agent-browser session and records the final
# URL, the h1, the dev error overlay, uncaught page errors and console errors. Local dev server only.
#   AGENT_BROWSER_SESSION=wp6 scripts/e2e/smoke-routes.sh [base-url]     (default http://localhost:4400)
# Log in first (once per session):
#   agent-browser open http://localhost:4400/login   -> fill the local login -> submit
# Exit code 1 when a route shows the error overlay, a page error, a console error or leaves /app.
export AGENT_BROWSER_SESSION=${AGENT_BROWSER_SESSION:-wp6}
B=${1:-http://localhost:4400}
PSQL=(/opt/homebrew/bin/psql -h 127.0.0.1 -p 55440 -U poskoo -d poskoo_parity -Atc)
EMAIL=${SMOKE_EMAIL:-local@poskoo.test}
# Dynamic routes: first lead magnet / product of the login, and its channel slugs from the sidebar.
LM=$($PSQL "select m.id from socialapp.lead_magnets m join socialapp.users u on u.id=m.user_id where u.email='$EMAIL' limit 1" 2>/dev/null)
PR=$($PSQL "select p.id from socialapp.products p join socialapp.users u on u.id=p.user_id where u.email='$EMAIL' limit 1" 2>/dev/null)
agent-browser open "$B/app" >/dev/null 2>&1; agent-browser wait --load networkidle >/dev/null 2>&1
case "$(agent-browser get url 2>&1)" in *"/app"*) ;; *) echo "not logged in (got $(agent-browser get url 2>&1)); log in first"; exit 2;; esac
channels=(${(f)"$(agent-browser eval '[...new Set([...document.querySelectorAll("a[href^=\"/app/channels/\"]")].map(a=>a.getAttribute("href").split("#")[0]))].join("\n")' 2>/dev/null | tr -d '"' | sed 's/\\n/\n/g')"})
routes=(/app /app/auto-dm /app/auto-dm/activity /app/bio $channels /app/channels/does-not-exist /app/contacts /app/content /app/create /app/inbox
  /app/insights "/app/insights?tab=dms" "/app/insights?tab=activity" "/app/insights?tab=audience" /app/insights/report /app/lead-magnets ${LM:+/app/lead-magnets/$LM} /app/lead-magnets/new /app/leads /app/media
  /app/orders /app/products ${PR:+/app/products/$PR} /app/products/new /app/publish "/app/publish?view=month" "/app/publish?view=list" "/app/publish?view=grid" "/app/publish?compose=1"
  /app/referrals /app/review-guide /app/rewind /app/settings /app/settings/billing /app/settings/instagram /app/settings/team /app/templates /app/trends)
bad=0
for r in $routes; do
  agent-browser console --clear >/dev/null 2>&1; agent-browser errors --clear >/dev/null 2>&1
  agent-browser open "$B$r" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1
  url=$(agent-browser get url 2>&1)
  h1=$(agent-browser eval 'document.querySelector("h1")?.innerText?.slice(0,60) ?? "(no h1)"' 2>&1 | tr -d '\n')
  overlay=$(agent-browser eval '!!document.querySelector("nextjs-portal") && document.querySelector("nextjs-portal").shadowRoot?.textContent?.includes("Error") ' 2>&1 | tr -d '\n')
  errs=$(agent-browser errors 2>&1 | grep -v '^✓' | head -5)
  cons=$(agent-browser console 2>&1 | grep -E '^\[error' | head -5)
  warn=$(agent-browser console 2>&1 | grep -E '^\[warn' | head -3)
  flag="ok"
  if [[ "$overlay" == "true" || -n "$errs" || -n "$cons" || "$url" != *"/app"* || "$h1" == *"(no h1)"* ]]; then flag="FAIL"; bad=$((bad+1)); fi
  echo "[$flag] $r -> ${url#$B} | h1: $h1 | overlay: $overlay"
  [ -n "$errs" ] && echo "    PAGE ERROR: $errs"
  [ -n "$cons" ] && echo "    CONSOLE: ${cons[1,300]}"
  [ -n "$warn" ] && echo "    warning: ${warn[1,200]}"
done
echo "smoke: ${#routes} routes, $bad with problems"
[ $bad -eq 0 ]
