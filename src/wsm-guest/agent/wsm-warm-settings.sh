#!/bin/zsh
# Warm a bounded set of Settings icon/executable pages at background I/O priority.
# No application is opened, no preference is changed and no network is used.
setopt NULL_GLOB
boot=$(sysctl -n kern.bootsessionuuid 2>/dev/null)
stamp=/tmp/wsm-settings-warmed
[[ -z $boot || "$(cat $stamp 2>/dev/null)" == "$boot" ]] && exit 0
# Defer warming on a busy boot; user interaction keeps the disk and CPU first.
for attempt in {1..6}; do
    sysctl -n vm.loadavg | awk '$2 > 6 {exit 1}' && break
    (( attempt == 6 )) && exit 0
    sleep 5
done
print -r -- "$boot" > $stamp
files=(
  /System/Applications/System\ Settings.app/Contents/MacOS/System\ Settings
  /System/Applications/System\ Settings.app/Contents/Resources/Assets.car
  /System/Library/ExtensionKit/Extensions/*.appex/Contents/Resources/Assets.car
)
existing=()
for file in $files; do [[ -f $file ]] && existing+=("$file"); done
(( ${#existing} )) || exit 0
cat -- "${existing[@]}" 2>/dev/null | head -c 67108864 >/dev/null
exit 0
