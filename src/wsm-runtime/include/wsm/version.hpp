#pragma once
// WSM's own version. packaging\build-release.ps1 -Version and packaging\WSM-Setup.iss use the
// same number; the updater compares it with the newest GitHub release.
#define WSM_VERSION_STRING "1.0.0"
#define WSM_VERSION_RESOURCE 1,0,0,0
#define WSM_CREATOR "Skeezad"
#ifndef RC_INVOKED
namespace wsm {
inline constexpr const char* kWsmVersion = WSM_VERSION_STRING;
inline constexpr const char* kWsmCreator = WSM_CREATOR;
}
#endif
