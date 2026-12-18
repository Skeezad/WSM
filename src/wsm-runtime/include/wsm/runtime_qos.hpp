#pragma once
#include <windows.h>

namespace wsm::runtime {
// QEMU is windowless; Windows cannot associate the visible macOS viewer with
// its CPU/timer work. Preserve its requested timer precision and opt out of
// background execution throttling without changing core count or affinity.
inline bool runtime_interactive_qos(DWORD verified_pid) {
    if (!verified_pid) return false;
    HANDLE process=OpenProcess(PROCESS_SET_INFORMATION,FALSE,verified_pid);
    if (!process) return false;
    PROCESS_POWER_THROTTLING_STATE policy{};
    policy.Version=PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    policy.ControlMask=PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
#ifdef PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION
    policy.ControlMask|=PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION;
#endif
    bool ok=SetProcessInformation(process,ProcessPowerThrottling,&policy,sizeof(policy))!=FALSE;
    if (!ok) { // Older Windows accepts execution QoS but not the newer timer flag.
        policy.ControlMask=PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
        ok=SetProcessInformation(process,ProcessPowerThrottling,&policy,sizeof(policy))!=FALSE;
    }
    CloseHandle(process);
    return ok;
}
}
