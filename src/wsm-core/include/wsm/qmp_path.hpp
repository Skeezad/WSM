#pragma once
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <iomanip>
#include <sstream>
#include <stdexcept>
#include <string>

namespace wsm::core {
// AF_UNIX's 108-byte name limit also applies to QEMU on Windows. The VM's images
// remain in the chosen folder. Only long socket names use a short per-user directory.
inline std::string qmp_socket_path(const std::string& original) {
    if (original.size() < 104) return original;
    std::string normalized=original;
    for(char& c:normalized) { if(c=='\\') c='/'; if(c>='A'&&c<='Z')c=static_cast<char>(c-'A'+'a'); }
    const auto full=std::filesystem::path(normalized).lexically_normal();
    const auto parent=full.parent_path().generic_string(),name=full.filename().generic_string();
    uint64_t hash=14695981039346656037ull;
    for(unsigned char c:parent){hash^=c;hash*=1099511628211ull;}
    std::ostringstream label;label<<std::hex<<std::setw(16)<<std::setfill('0')<<hash;
    for(const char* variable:{"LOCALAPPDATA","TEMP","TMP"}) {
        const char* base=std::getenv(variable);if(!base||!*base)continue;
        const auto directory=std::filesystem::path(base)/"WSM"/"qmp"/label.str();
        const auto result=(directory/name).generic_string();
        if(result.size()>=104)continue;
        std::error_code ec;std::filesystem::create_directories(directory,ec);
        if(!ec)return result;
    }
    throw std::runtime_error("No writable short directory for WSM's QMP sockets.");
}
}
