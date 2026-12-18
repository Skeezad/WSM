#pragma once
#include <windows.h>
#include <atomic>
#include <functional>
#include <mutex>
#include <string>

namespace wsm::runtime {
// One reusable, cancellable shell connection. Foreground opens get an instance
// of their own instead of waiting behind clipboard, icon and maintenance work.
class CommandChannel {
public:
    explicit CommandChannel(std::function<std::string()> factory);
    ~CommandChannel();
    int execute(const std::string& command,std::string* output,uint32_t timeout_ms);
    void start();
    void stop();
private:
    bool connect();
    void close();
    std::function<std::string()> factory_;
    std::mutex mutex_;
    std::atomic<bool> stopped_{false};
    HANDLE cancel_=nullptr,timer_=nullptr,process_=nullptr,input_=nullptr,output_=nullptr;
    uint64_t sequence_=0;
};
}
