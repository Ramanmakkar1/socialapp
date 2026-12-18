#!/bin/zsh
# WP6 browser smoke, main actions: composer (channel pick, thread part with a delay, weekly repeat, save
# draft, reopen), channel preferences (rename, customer, time slots, off/on), Settings preferences (time
# zone + week start honoured by the calendar) and Insights filters. Checks the local DB after each step
# and removes what it created. Needs a logged-in session and at least one Bluesky channel on the login
# (run `npx tsx scripts/e2e/smoke-accounts.ts` when the seeded channels have no token).
#   AGENT_BROWSER_SESSION=wp6 scripts/e2e/smoke-actions.sh [base-url]
export AGENT_BROWSER_SESSION=${AGENT_BROWSER_SESSION:-wp6}
B=${1:-http://localhost:4400}
EMAIL=${SMOKE_EMAIL:-local@poskoo.test}
P() { /opt/homebrew/bin/psql -h 127.0.0.1 -p 55440 -U poskoo -d poskoo_parity -Atc "$1" 2>&1 }
ab() { agent-browser "$@" >/dev/null 2>&1 }
go() { ab open "$B$1"; ab wait --load networkidle }
ref() { agent-browser snapshot -i 2>&1 | grep -F -- "$1" | head -1 | sed -E 's/.*ref=(e[0-9]+).*/\1/' }
bad=0
check() { # check "<what>" "<actual>" "<expected pattern>"
  if [[ "$2" == ${~3} ]]; then echo "[ok]   $1"; else echo "[FAIL] $1: got '$2'"; bad=$((bad+1)); fi
}
clean() { # no page errors / console errors since the last clear
  local e="$(agent-browser errors 2>&1 | grep -v '^✓' | head -2)$(agent-browser console 2>&1 | grep -E '^\[error' | grep -v 'same key' | head -2)"
  check "$1: no page or console errors" "${e:-none}" "none"
  ab errors --clear; ab console --clear
}
TAG="WP6 action smoke $(date +%s)"
ab errors --clear; ab console --clear

# 1. Composer: Bluesky only, caption, one thread part 5 minutes later, weekly repeat, save as draft.
go "/app/publish?compose=1"
r=$(ref 'button "Remove Instagram"'); [ -n "$r" ] && ab click $r
r=$(ref 'button "Add Bluesky"'); [ -n "$r" ] && ab click $r
ab fill $(ref 'textbox "Caption"') "$TAG root https://example.com/some/long/link"
ab click $(ref 'button "Add a thread part"')
ab fill $(ref 'textbox "PART 2"') "$TAG part two"
ab select $(ref 'combobox "When part 2 goes out') "5 minutes later"
ab select $(ref 'combobox "Repeat (optional)"') "Weekly"
ab click $(ref 'button "Save draft"'); sleep 2; ab wait --load networkidle
row=$(P "select p.status||':'||coalesce(p.thread->0->>'delayMinutes','-')||':'||coalesce(p.repeat_rule->>'every','-')||':'||(select string_agg(platform,',') from socialapp.post_targets t where t.post_id=p.id)||':'||(select count(*) from socialapp.post_target_followups f join socialapp.post_targets t on t.id=f.target_id where t.post_id=p.id) from socialapp.scheduled_posts p where caption like '$TAG%'")
check "composer: draft saved with thread part, delay, repeat and follow-up row" "$row" "draft:5:week:bluesky:1"
clean "composer"
id=$(P "select id from socialapp.scheduled_posts where caption like '$TAG%'")
go "/app/publish?draft=$id"
snap=$(agent-browser snapshot -i 2>&1)
check "composer: reopened draft keeps part 2" "$(echo $snap | grep -c "$TAG part two")" "[1-9]*"
check "composer: reopened draft keeps the delay" "$(echo $snap | grep -c 'goes out.*: 5 minutes later')" "[1-9]*"
check "composer: reopened draft keeps the repeat" "$(echo $snap | grep -c 'Repeat (optional)".*: Weekly')" "[1-9]*"
clean "composer reopen"
P "delete from socialapp.scheduled_posts where caption like '$TAG%'" >/dev/null

# 2. Channel preferences on the first channel in the sidebar.
slug=$(agent-browser eval '[...document.querySelectorAll("a[href^=\"/app/channels/\"]")][0]?.getAttribute("href").split("#")[0]' 2>/dev/null | tr -d '"')
acct="(select a.id from socialapp.social_accounts a join socialapp.users u on u.id=a.user_id where u.email='$EMAIL' and '$slug' like '%'||a.platform||'-%' order by a.created_at limit 1)"
before=$(P "select coalesce(display_name,'') from socialapp.social_accounts where id=$acct")
go "$slug"
ab fill $(ref 'textbox "Channel name"') "WP6 QA name"; ab click $(ref 'button "Save name"'); sleep 1.5
check "channel: rename saved" "$(P "select count(*) from socialapp.social_accounts a join socialapp.users u on u.id=a.user_id where u.email='$EMAIL' and display_name='WP6 QA name'")" "1"
check "channel: page heading shows the new name" "$(agent-browser eval 'document.querySelector("h1").innerText' 2>/dev/null)" "*WP6 QA name*"
ab select $(ref 'combobox "Customer"') "+ New customer…"; ab fill $(ref 'textbox "New customer name"') "WP6 QA customer"; ab click $(ref 'button "Save customer"'); sleep 1.5
check "channel: new customer created and assigned" "$(P "select count(*) from socialapp.customers c join socialapp.social_accounts a on a.customer_id=c.id where c.name='WP6 QA customer'")" "1"
ab click $(ref 'button "Save time slots"'); sleep 1.5
check "channel: per-account time slots saved" "$(P "select count(*) from socialapp.posting_schedules s join socialapp.social_accounts a on a.id=s.social_account_id where a.display_name='WP6 QA name'")" "[1-9]*"
ab click $(ref 'button "Turn channel off"'); sleep 1.5
check "channel: turned off" "$(P "select count(*) from socialapp.social_accounts where display_name='WP6 QA name' and disabled_at is not null")" "1"
go "/app/publish?customer=$(P "select id from socialapp.customers where name='WP6 QA customer'")"
check "calendar: customer filter loads" "$(agent-browser eval 'document.querySelector("h1").innerText' 2>/dev/null)" "*Publish*"
go "$slug"
ab click $(ref 'button "Turn channel on"'); sleep 1.5
check "channel: turned on again" "$(P "select count(*) from socialapp.social_accounts where display_name='WP6 QA name' and disabled_at is null")" "1"
r=$(ref 'button "Use the platform schedule"'); [ -n "$r" ] && ab click $r; sleep 1
clean "channel preferences"
P "delete from socialapp.posting_schedules s using socialapp.social_accounts a where a.id=s.social_account_id and a.display_name='WP6 QA name'" >/dev/null
P "update socialapp.social_accounts set display_name=nullif('$before',''), customer_id=null where display_name='WP6 QA name'" >/dev/null
P "delete from socialapp.customers where name='WP6 QA customer'" >/dev/null

# 3. Settings -> Preferences: time zone + week start, honoured by the week calendar.
prefs=$(P "select coalesce(timezone,'')||'|'||week_start from socialapp.users where email='$EMAIL'")
go "/app/settings#preferences"
ab select $(ref 'combobox "Calendar time zone"') "Europe/London"; ab click $(ref 'radio "Monday"'); ab click $(ref 'button "Save preferences"'); sleep 2
check "settings: time zone and week start saved" "$(P "select timezone||':'||week_start from socialapp.users where email='$EMAIL'")" "Europe/London:1"
go "/app/publish?view=week"
check "calendar: week starts on Monday" "$(agent-browser eval '[...document.querySelectorAll("[role=columnheader]")][1]?.innerText.slice(0,3)' 2>/dev/null)" "*MON*"
check "calendar: shows the Settings time zone" "$(agent-browser eval '[...document.querySelectorAll("select")].map(s=>s.selectedOptions[0]?.innerText).join(",")' 2>/dev/null)" "*Europe/London*"
clean "settings preferences"
P "update socialapp.users set timezone=nullif('${prefs%%|*}',''), week_start=${prefs##*|} where email='$EMAIL'" >/dev/null

# 4. Insights: platform and channel filter, report page.
go "/app/insights"
ab click $(ref 'link "Bluesky"'); ab wait --load networkidle
check "insights: platform filter" "$(agent-browser get url 2>&1)" "*platform=bluesky*"
r=$(agent-browser snapshot -i 2>&1 | grep -E 'link ".*· Bluesky"' | head -1 | sed -E 's/.*ref=(e[0-9]+).*/\1/'); ab click $r; ab wait --load networkidle
check "insights: channel filter" "$(agent-browser get url 2>&1)" "*account=*"
go "/app/insights/report?platform=bluesky"
check "insights: filtered report" "$(agent-browser eval 'document.querySelector("h1").innerText' 2>/dev/null)" "*Post performance*"
clean "insights"

echo "action smoke: $bad problem(s)"
[ $bad -eq 0 ]
