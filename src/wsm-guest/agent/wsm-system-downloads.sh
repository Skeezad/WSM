#!/bin/zsh
# Pause system-owned background transfers, keeping the user's URL sessions and
# application networking available. No queue, downloaded asset or database is deleted.
set -eu
mode=${1:-status}
state=/Library/WSM/system-downloads-paused
system_uid=$(id -u _nsurlsessiond)
downloaders() {
    ps -A -o uid=,pid=,comm= | awk -v uid="$system_uid" '$1 == uid && $3 == "/usr/libexec/nsurlsessiond" {print $2}'
}
case "$mode" in
  pause)
    if [[ ! -f $state ]]; then
        restore=enable
        if sudo -n launchctl print-disabled system | grep -q '"com.apple.assetsubscriptiond" => disabled'; then restore=keep; fi
        sudo -n mkdir -p /Library/WSM
        print -r -- "$restore" | sudo -n tee $state >/dev/null
    fi
    sudo -n launchctl disable system/com.apple.assetsubscriptiond
    for pid in $(downloaders); do sudo -n kill -STOP "$pid"; done
    echo 'System background downloads paused; app networking remains available.'
    ;;
  resume)
    if [[ -f $state ]]; then
        for pid in $(downloaders); do sudo -n kill -CONT "$pid"; done
        if [[ "$(cat $state)" == enable ]]; then
            sudo -n launchctl enable system/com.apple.assetsubscriptiond
        fi
        sudo -n rm -f $state
    fi
    echo 'System background downloads resumed.'
    ;;
  status)
    [[ -f $state ]] && echo paused || echo allowed
    ;;
  *) echo 'Usage: wsm-system-downloads.sh pause|resume|status' >&2; exit 2 ;;
esac
