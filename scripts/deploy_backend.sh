#!/usr/bin/env bash
# Runs in GitHub Actions; updates the EC2 backend through AWS SSM (no SSH key needed).
set -euo pipefail
: "${INSTANCE_ID:?}" "${REPO_DIR:?}" "${SERVICE:?}" "${GITHUB_SHA:?}"

remote=$(cat <<SCRIPT
set -eu
cd '$REPO_DIR'
owner=\$(stat -c %U .)
run() { sudo -u "\$owner" -H "\$@"; }
test -x MF_Backend/.venv/bin/pip
old=\$(run git rev-parse HEAD)
run git fetch origin main
# Fast-forward only: stops, changing nothing, if the server copy has conflicting edits
run git merge --ff-only $GITHUB_SHA
if ! run MF_Backend/.venv/bin/pip install -q -r MF_Backend/requirements.txt; then
  echo 'Package install failed, rolling back the code'
  run git reset --keep "\$old"
  exit 1
fi
systemctl restart '$SERVICE'
sleep 10
if ! systemctl is-active --quiet '$SERVICE'; then
  echo 'New version failed to start, rolling back'
  run git reset --keep "\$old"
  systemctl restart '$SERVICE'
  exit 1
fi
echo Deployed
SCRIPT
)

params=$(jq -n --arg s "$remote" '{commands: ($s | split("\n"))}')
id=$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript \
  --parameters "$params" --query Command.CommandId --output text)
aws ssm wait command-executed --command-id "$id" --instance-id "$INSTANCE_ID" || true
result=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE_ID")
echo "$result" | jq -r '.StandardOutputContent, .StandardErrorContent'
[ "$(echo "$result" | jq -r .Status)" = "Success" ]
