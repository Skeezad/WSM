#!/bin/zsh
# Execute the real profile with mocked macOS mutation commands in an isolated HOME.
set -eu
script=${1:?path to wsm-trim.sh}
fixture=$(mktemp -d /tmp/wsm-desktop-preserve.XXXXXX)
trap 'rm -rf -- "$fixture"' EXIT
mkdir -p "$fixture/bin" "$fixture/home/Library/WSM"
export WSM_TEST_LOG="$fixture/commands.log" WSM_TRIM_STAMP="$fixture/trim-version"
cat > "$fixture/bin/defaults" <<'SH'
#!/bin/sh
echo "defaults $*" >> "$WSM_TEST_LOG"
case "$*" in
  'read com.apple.dock autohide-delay') echo 86400;;
  'read com.apple.loginwindow MiniBuddyLaunch') exit 1;;
  read*) echo WSMTEST;;
esac
SH
cat > "$fixture/bin/launchctl" <<'SH'
#!/bin/sh
echo "launchctl $*" >> "$WSM_TEST_LOG"
if [ "$1" = print-disabled ]; then
  echo '"com.apple.tipsd" => disabled'
  echo '"com.apple.suggestd" => disabled'
fi
SH
cat > "$fixture/bin/sw_vers" <<'SH'
#!/bin/sh
echo WSMTEST
SH
for tool in sudo killall pkill sync sleep; do
  cat > "$fixture/bin/$tool" <<'SH'
#!/bin/sh
echo "$(basename "$0") $*" >> "$WSM_TEST_LOG"
exit 0
SH
done
chmod +x "$fixture/bin/"*
run_profile() { HOME="$fixture/home" PATH="$fixture/bin:/usr/bin:/bin:/usr/sbin:/sbin" zsh "$script" "$@" >/dev/null; }
check_preserved() {
  if grep -E 'defaults (write|delete) (com.apple.(dock|WindowManager|finder|universalaccess)|NSGlobalDomain)|killall (Dock|Finder|NotificationCenter|WindowManager)|ByHost.*delete' "$WSM_TEST_LOG"; then
    echo 'Profile changed desktop preferences after migration' >&2; exit 1
  fi
  if grep -E '(disable|bootout).*(com.apple.chronod|com.apple.notificationcenterui.agent|com.apple.weatherd)' "$WSM_TEST_LOG"; then
    echo 'Profile disabled widget dependencies' >&2; exit 1
  fi
}
echo 10 > "$WSM_TRIM_STAMP"
run_profile --force
test -f "$fixture/home/Library/WSM/desktop-preferences-preserved-v1"
grep -q 'defaults delete com.apple.dock autohide-delay' "$WSM_TEST_LOG"
grep -q 'defaults write com.apple.WindowManager StandardHideWidgets -bool false' "$WSM_TEST_LOG"
: > "$WSM_TEST_LOG"
run_profile --force
check_preserved
: > "$WSM_TEST_LOG"
echo 11 > "$WSM_TRIM_STAMP"
run_profile
run_profile
check_preserved
echo 'Desktop migration, repeat connections and forced profile updates preserve preferences and widget services'
