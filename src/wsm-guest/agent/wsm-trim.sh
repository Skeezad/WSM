#!/bin/zsh
# Runtime profile: gives the machine to the user's apps, not to macOS.
# Runs inside the runtime (as the runtime user, passwordless sudo). Idempotent and versioned:
# services are disabled persistently (launchd override database on the Data volume) and stopped
# now. Nothing on the sealed system volume is touched.
#
# Kept on purpose, because apps rely on them: accountsd, cloudd (CloudKit), contactsd, quicklook,
# talagent (window restoration), usernoted, coreaudiod, networking, mobileassetd (fonts),
# keychain/security, WindowServer/Dock/Finder, wallpaper and desktop widgets.
VERSION=11
STAMP=${WSM_TRIM_STAMP:-/Library/WSM/trim-version}
U=$(id -u)
# Migrate the old app-only profile once, then leave desktop preferences alone.
# Never restore a complete preferences domain: that would erase user choices.
DESKTOP_STAMP=~/Library/WSM/desktop-preferences-preserved-v1
if [[ ! -f $DESKTOP_STAMP ]]; then
    old_version=$(cat $STAMP 2>/dev/null)
    if [[ -n "$old_version" && "$old_version" -lt 11 ]]; then
        if [[ "$(defaults read com.apple.dock autohide-delay 2>/dev/null)" == 86400 ]]; then
            defaults delete com.apple.dock autohide-delay 2>/dev/null
            defaults delete com.apple.dock autohide-time-modifier 2>/dev/null
        fi
        defaults write com.apple.WindowManager StandardHideWidgets -bool false
        defaults write com.apple.WindowManager StageManagerHideWidgets -bool false
        defaults write com.apple.finder CreateDesktop -bool true
        desktop_jobs=(com.apple.chronod com.apple.notificationcenterui.agent com.apple.weatherd
                      com.apple.newsd com.apple.geod com.apple.CoreLocationAgent com.apple.navd)
        for j in $desktop_jobs; do
            launchctl enable gui/$U/$j 2>/dev/null
            sudo -n launchctl enable user/$U/$j 2>/dev/null
            launchctl kickstart gui/$U/$j 2>/dev/null
        done
        # Refresh the migrated settings once; never restart these on reconnect.
        killall Dock Finder 2>/dev/null
    fi
    mkdir -p ~/Library/WSM && touch $DESKTOP_STAMP && sync
fi
# MiniBuddy (Setup Assistant -MiniBuddyYes: "what's new", Apple Account, analytics after an
# update or new system components) would cover the session. Mark the running version as seen on
# every connect, so updates never bring it back. Never kill it: ending Setup Assistant while it
# runs in the session logs the user out (seen 2026-12-05: back at the login window).
SA_V=$(sw_vers -productVersion 2>/dev/null); SA_B=$(sw_vers -buildVersion 2>/dev/null)
if [[ -n "$SA_V" && -n "$SA_B" && "$(defaults read com.apple.SetupAssistant LastSeenBuddyBuildVersion 2>/dev/null)" != "$SA_B" ]]; then
    for k in LastSeenCloudProductVersion LastSeenSyncProductVersion LastSeenDiagnosticsProductVersion \
             LastSeenSiriProductVersion LastSeenAgeRangeSelectionProductVersion DidSeeNewFeaturesProductVersion; do
        defaults write com.apple.SetupAssistant $k -string "$SA_V"
    done
    defaults write com.apple.SetupAssistant LastSeenBuddyBuildVersion -string "$SA_B"
    defaults write com.apple.SetupAssistant MiniBuddyLaunchReason -int 0
    defaults write com.apple.SetupAssistant MiniBuddyShouldLaunchToResumeSetup -bool false
    sudo -n defaults write /Library/Preferences/com.apple.SetupAssistant LastPreLoginTasksPerformedVersion -string "$SA_V" 2>/dev/null
    sudo -n defaults write /Library/Preferences/com.apple.SetupAssistant LastPreLoginTasksPerformedBuild -string "$SA_B" 2>/dev/null
fi
# loginwindow starts MiniBuddy at every login while com.apple.loginwindow MiniBuddyLaunch is set,
# and only a completed MiniBuddy clears it (seen: MiniBuddyLaunchCount 16). Clear it every connect.
defaults read com.apple.loginwindow MiniBuddyLaunch >/dev/null 2>&1 && defaults delete com.apple.loginwindow MiniBuddyLaunch
# "Install macOS updates" on, while checks and downloads stay off: nothing is ever downloaded,
# so nothing installs. With it off, Tahoe's MiniBuddy ran its "Update Mac Automatically" upsell
# (MBTargetUserAutoUpdateEnrollmentUpsell) at every login, covering the session.
if [[ "$(defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticallyInstallMacOSUpdates 2>/dev/null)" != 1 ||
      "$(defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticDownload 2>/dev/null)" != 0 ||
      "$(defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticCheckEnabled 2>/dev/null)" != 0 ]]; then
    sudo -n defaults write /Library/Preferences/com.apple.SoftwareUpdate AutomaticCheckEnabled -bool false
    sudo -n defaults write /Library/Preferences/com.apple.SoftwareUpdate AutomaticDownload -bool false
    sudo -n defaults write /Library/Preferences/com.apple.SoftwareUpdate AutomaticallyInstallMacOSUpdates -bool true
fi
# The stamp alone isn't proof: launchd writes its override database lazily, so a runtime that
# was powered off right after trimming kept the stamp but lost the disables (seen: 10 of ~140).
# Re-apply whenever a sentinel job is no longer disabled.
applied() { launchctl print-disabled gui/$U 2>/dev/null | grep -q '"com.apple.tipsd" => disabled' &&
            launchctl print-disabled gui/$U 2>/dev/null | grep -q '"com.apple.suggestd" => disabled'; }
# Scroll like Windows (#173): macOS' "natural" scrolling turns the wheel and touchpad the other
# way round. Set once, so a user who turns it back on in macOS keeps it; activateSettings makes
# it apply now instead of at the next login.
if [[ ! -f ~/Library/WSM/scroll-direction-set ]]; then
    defaults write -g com.apple.swipescrolldirection -bool false
    /System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u 2>/dev/null
    mkdir -p ~/Library/WSM && touch ~/Library/WSM/scroll-direction-set
fi
[[ "$1" != "--force" && -f $STAMP && "$(cat $STAMP)" == "$VERSION" ]] && applied && { echo "trim: up to date (v$VERSION)"; exit 0; }

user_jobs=(
  # Siri, Apple Intelligence, suggestions, knowledge graph
  com.apple.assistantd com.apple.assistant_service com.apple.assistant_cdmd com.apple.siri.context.service
  com.apple.siriactionsd com.apple.siriinferenced com.apple.siriknowledged com.apple.sirittsd com.apple.SiriTTSTrainingAgent
  com.apple.intelligencecontextd com.apple.intelligenceflowd com.apple.intelligenceplatformd com.apple.intelligencetasksd
  com.apple.generativeexperiencesd com.apple.knowledge-agent com.apple.knowledgeconstructiond com.apple.suggestd
  com.apple.duetexpertd com.apple.parsecd com.apple.parsec-fbf com.apple.triald com.apple.mlhostd com.apple.translationd
  com.apple.spotlightknowledged com.apple.spotlightknowledged.importer com.apple.spotlightknowledged.updater
  com.apple.ContextStoreAgent com.apple.routined com.apple.CoreRoutine.helperservice com.apple.biomesyncd
  # Spotlight UI and indexing helpers
  com.apple.Spotlight com.apple.corespotlightd com.apple.managedcorespotlightd com.apple.metadata.mdbulkimport com.apple.helpd
  # Messages, FaceTime, calls, continuity, sharing
  com.apple.imagent com.apple.imcore.imtransferagent com.apple.imdpersistence.IMDPersistenceAgent
  com.apple.telephonyutilities.callservicesd com.apple.callhistoryd com.apple.CallHistoryPluginHelper com.apple.CallHistorySyncHelper
  com.apple.callintelligenced com.apple.sharingd com.apple.rapportd com.apple.RapportUIAgent com.apple.StatusKitAgent
  com.apple.sociallayerd com.apple.liveactivitiesd
  # Find My, family, Screen Time, device management
  com.apple.findmy.findmylocateagent com.apple.findmymacmessenger com.apple.icloud.findmydeviced.findmydevice-user-agent
  com.apple.icloud.searchpartyuseragent com.apple.familycircled com.apple.familynotificationd com.apple.FamilyControlsAgent
  com.apple.familycontrols.useragent com.apple.ScreenTimeAgent com.apple.ScreenTimeSettingsAgent com.apple.UsageTrackingAgent
  com.apple.dmd com.apple.AppSSOAgent
  # Photos, media, iCloud Drive, Music/TV libraries
  com.apple.photoanalysisd com.apple.photolibraryd com.apple.mediaanalysisd com.apple.cloudphotod com.apple.CloudPhotosConfiguration
  com.apple.amp.mediasharingd com.apple.AMPLibraryAgent com.apple.itunescloudd com.apple.bird
  # Ads, updates (the App Store and Apple ID stay on: see store_user below)
  com.apple.ap.adprivacyd com.apple.ap.promotedcontentd com.apple.SoftwareUpdateNotificationManager com.apple.financed
  # Optional background services; desktop/widget dependencies remain enabled.
  com.apple.tipsd com.apple.gamed com.apple.homed com.apple.passd
  # Contacts sync (contactsd itself stays), diagnostics, crash reporting, hardware we don't have
  com.apple.AddressBook.SourceSync com.apple.AddressBook.abd com.apple.AddressBook.AssistantService
  com.apple.metrickitd com.apple.diagnosticextensionsd com.apple.ReportCrash com.apple.spindump_agent
  com.apple.accessibility.heard com.apple.wifi.WiFiAgent com.apple.remindd com.apple.SafariBookmarksSyncAgent
  com.apple.tipsd com.apple.helpd
)
system_jobs=(
  com.apple.analyticsd com.apple.audioanalyticsd com.apple.ecosystemanalyticsd com.apple.wifianalyticsd
  com.apple.osanalytics.osanalyticshelper com.apple.systemstats.analysis com.apple.systemstats.daily
  com.apple.systemstats.microstackshot_periodic com.apple.spindump com.apple.metadata.mds.spindump
  com.apple.PerfPowerServices com.apple.PerfPowerServicesExtended com.apple.perfpowermetricd
  com.apple.triald.system com.apple.modelmanagerd com.apple.contextstored
  com.apple.softwareupdated com.apple.mobile.softwareupdated com.apple.managedappdistributiond
  com.apple.gamepolicyd com.apple.findmymacd com.apple.findmymacmessenger com.apple.findmy.findmybeaconingd
  com.apple.icloud.findmydeviced com.apple.icloud.searchpartyd com.apple.backupd com.apple.backupd-helper
  com.apple.InstallerDiagnostics.installerdiagd com.apple.InstallerDiagnostics.installerdiagwatcher
  com.apple.wifip2pd com.apple.wifivelocityd com.apple.biometrickitd com.apple.inputanalyticsd com.apple.mediaanalysisd
)

# The App Store and Apple ID: kept on (WSM offers the App Store), and switched back on for
# runtimes trimmed before v8, which had them off.
store_user=(com.apple.appstoreagent com.apple.appstorecomponentsd com.apple.commerce com.apple.amsaccountsd
            com.apple.amsengagementd com.apple.identityservicesd com.apple.followupd com.apple.FollowUpUI)
for j in $store_user; do launchctl enable gui/$U/$j 2>/dev/null; sudo launchctl enable user/$U/$j 2>/dev/null; done
sudo launchctl enable system/com.apple.appstored 2>/dev/null

ok=0; refused=()
for j in $user_jobs; do
  launchctl disable gui/$U/$j 2>/dev/null; sudo launchctl disable user/$U/$j 2>/dev/null
  sudo launchctl bootout gui/$U/$j 2>/dev/null; sudo launchctl bootout user/$U/$j 2>/dev/null
  ok=$((ok + 1))
done
for j in $system_jobs; do
  if sudo launchctl disable system/$j 2>/dev/null; then ok=$((ok + 1)); else refused+=$j; fi
  sudo launchctl bootout system/$j 2>/dev/null
done

# Spotlight: stop indexing every volume (mds stays enabled for apps and UserAccountUpdater;
# re-enable it for runtimes provisioned before this fix had mds disabled).
sudo launchctl enable system/com.apple.mds 2>/dev/null
sudo mdutil -a -i off >/dev/null 2>&1
# Ensure loginwindow never re-runs UserAccountUpdater on future boots if an earlier build killed it.
VER=$(defaults read /System/Library/CoreServices/SystemVersion ProductVersion 2>/dev/null)
BLD=$(defaults read /System/Library/CoreServices/SystemVersion ProductBuildVersion 2>/dev/null)
if [[ -n "$VER" && -n "$BLD" ]]; then
    defaults write com.apple.loginwindow BuildVersionStampAsString -string "$BLD"
    defaults write com.apple.loginwindow SystemVersionStampAsString -string "$VER"
    defaults write com.apple.loginwindow lastUpdatedBuildVersion -string "$BLD"
    defaults write com.apple.loginwindow lastUpdatedSystemVersion -string "$VER"
    defaults write com.apple.UserAccountUpdater lastUpdatedBuildVersion -string "$BLD"
    defaults write com.apple.UserAccountUpdater lastUpdatedSystemVersion -string "$VER"
fi
# No automatic update checks or downloads, no Time Machine prompts.
sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate AutomaticCheckEnabled -bool false
sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate AutomaticDownload -bool false
sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate CriticalUpdateInstall -bool false
sudo defaults write /Library/Preferences/com.apple.SoftwareUpdate ConfigDataInstall -bool false
sudo defaults write /Library/Preferences/com.apple.commerce AutoUpdate -bool false
sudo defaults write /Library/Preferences/com.apple.TimeMachine DoNotOfferNewDisksForBackup -bool true 2>/dev/null
# Appearance, animations, Dock and accessibility settings belong to the user.
sudo pmset -a displaysleep 0 sleep 0 disksleep 0 powernap 0 >/dev/null 2>&1
# Unified logging back at its default level (it was left at INFO, which keeps diagnosticd busy:
# ~10 % of a core with the iOS Simulator running).
sudo log config --mode "level:default" >/dev/null 2>&1
# No startup chime when the runtime boots (OpenCore and macOS both honour StartupMute); app
# sound is unaffected.
sudo nvram StartupMute=%01 2>/dev/null

# Leave fullscreen shortcuts, login restoration and ByHost preferences untouched.
pkill -x Tips 2>/dev/null
killall tipsd Spotlight corespotlightd spotlightknowledged duetexpertd siriinferenced SoftwareUpdateNotificationManager photoanalysisd mediaanalysisd knowledge-agent suggestd triald SafariBookmarksSyncAgent 2>/dev/null

# Make the override database reach the disk before anything can power the runtime off.
sync; sleep 1; sync
on=$(launchctl print-disabled gui/$U 2>/dev/null | grep -c '=> disabled')
sudo mkdir -p /Library/WSM && echo $VERSION | sudo tee $STAMP >/dev/null && sync
echo "trim: v$VERSION applied ($ok jobs off, $on disabled in the session)"
(( ${#refused} )) && echo "trim: SIP kept: ${refused[*]}"
exit 0
