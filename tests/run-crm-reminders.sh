#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

pg_bin=${PG_BIN:+$PG_BIN/}
live_ses=false
case "${1:-}" in
  "") set -- ;;
  --ses) live_ses=true; set -- --test-name-pattern="^live SES" ;;
  *) echo "Usage: bash tests/run-crm-reminders.sh [--ses]" >&2; exit 2 ;;
esac
test_dir=$(mktemp -d /tmp/srca-crm-test.XXXXXX)
"$pg_bin"initdb -D "$test_dir/data" -U srca_test -A trust --no-locale >/dev/null
"$pg_bin"pg_ctl -D "$test_dir/data" -l "$test_dir/postgres.log" -o "-h '' -k $test_dir" -w start
trap '"$pg_bin"pg_ctl -D "$test_dir/data" -m fast -w stop' EXIT

sed '1s/^﻿//' database/sql/setup.sql | "$pg_bin"psql -X -h "$test_dir" -p 5432 -U srca_test -d postgres \
  -v ON_ERROR_STOP=1 -q -f - -f database/sql/add-lite-crm.sql \
  -f database/sql/add-admin-operational-settings.sql -f database/sql/add-crm-overdue-reminders.sql

CRM_TEST_SOCKET="$test_dir" CRM_TEST_LIVE_SES="$live_ses" \
  node --test "$@" tests/crmOverdueReminders.test.js
