#pragma once
#include <chrono>
#include <condition_variable>
#include <deque>
#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace wsm::runtime {
class AppLaunchQueue {
public:
    struct Status {std::string state="idle",error;uint64_t elapsed_ms=0,finished_at=0;};
    using Dispatch=std::function<bool(const std::string&,std::string&)>;
    explicit AppLaunchQueue(Dispatch dispatch):dispatch_(std::move(dispatch)){for(int i=0;i<2;++i)workers_.emplace_back([this]{run();});}
    ~AppLaunchQueue(){stop();}
    bool enqueue(const std::string& id){
        std::lock_guard<std::mutex> lock(mutex_);
        if(stopping_||id.empty())return false;
        auto found=status_.find(id);
        if(found!=status_.end()&&(found->second.state=="queued"||found->second.state=="starting"))return false;
        if(status_.size()>128)for(auto it=status_.begin();it!=status_.end();){
            if(it->second.state=="failed"||it->second.state=="dispatched")it=status_.erase(it);else ++it;
        }
        status_[id]={"queued",{},0,0};pending_.push_back(id);ready_.notify_one();return true;
    }
    Status status(const std::string& id)const{std::lock_guard<std::mutex> lock(mutex_);auto it=status_.find(id);return it==status_.end()?Status{}:it->second;}
    void stop(){ {std::lock_guard<std::mutex> lock(mutex_);stopping_=true;pending_.clear();}ready_.notify_all();for(auto& worker:workers_)if(worker.joinable())worker.join(); }
private:
    static uint64_t now(){return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
    void run(){
        for(;;){
            std::string id;
            {std::unique_lock<std::mutex> lock(mutex_);ready_.wait(lock,[&]{return stopping_||!pending_.empty();});if(stopping_)return;
             id=std::move(pending_.front());pending_.pop_front();status_[id].state="starting";}
            const auto start=now();std::string error;bool ok=false;
            try{ok=dispatch_(id,error);}catch(const std::exception& e){error=e.what();}catch(...){error="The app launch failed.";}
            {std::lock_guard<std::mutex> lock(mutex_);status_[id]={ok?"dispatched":"failed",error,now()-start,now()};}
        }
    }
    Dispatch dispatch_;mutable std::mutex mutex_;std::condition_variable ready_;bool stopping_=false;
    std::map<std::string,Status> status_;std::deque<std::string> pending_;std::vector<std::thread> workers_;
};
}
