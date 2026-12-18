// Modified by Skeezad: consent-based GitHub release updates.
#pragma once
#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <thread>
namespace wsm::runtime {
int compare_versions(const std::string& a, const std::string& b);
struct UpdateState {
    std::string current, latest, title, notes, release_url, published_at;
    std::string installer_url, installer_sha256;
    uint64_t installer_size = 0, downloaded = 0;
    bool available = false, installable = false, checking = false, installing = false;
    bool no_release = false;
    std::string phase, error;
    int64_t checked_at = 0;
};
bool parse_update_release(const std::string& json, UpdateState& state, std::string& error);
class Updater {
public:
    explicit Updater(std::string root);
    ~Updater();
    UpdateState state() const;
    std::string state_json() const;
    void check_async();
    void tick(); // metadata only; never installs a build
    bool install(std::string& error); // asynchronous; caller must require a stopped VM
private:
    void check_now();
    void install_now(UpdateState release);
    void fail(const std::string& error);
    std::string root_;
    mutable std::mutex mu_;
    UpdateState st_;
    std::thread worker_;
    std::atomic<bool> busy_{false};
};
}
