#include "wsm/command_channel.hpp"
#include "wsm/app_launch_queue.hpp"
#include "wsm/child_processes.hpp"
#include "wsm/runtime_desktop.hpp"
#include "wsm/ssh_tools.hpp"
#include "wsm/ssh_port.hpp"
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>

#define CHECK(x) do{if(!(x)){std::cerr<<"Launch pipeline failed at "<<__LINE__<<": " #x "\n";return 1;}}while(0)
namespace fs=std::filesystem;
bool wait_file(const fs::path& path){for(int i=0;i<1000;++i){if(fs::exists(path))return true;Sleep(5);}return false;}
int main(int argc,char** argv){
    if(argc>1&&std::string(argv[1])=="--shell-fixture"){
        for(std::string line;std::getline(std::cin,line);){
            int rc=line.find("rc7")!=std::string::npos?7:0;
            auto block=line.find("block|");
            if(block!=std::string::npos){
                auto end=line.find('|',block+6);const fs::path gate=line.substr(block+6,end-block-6);
                {std::ofstream started(gate.string()+".started");started<<"started";}
                if(!wait_file(gate))rc=7;
            }
            if(line.find("pid")!=std::string::npos)std::cout<<GetCurrentProcessId()<<"\n";
            if(line.find("noise")!=std::string::npos)std::cout<<"__WSM_FOREGROUND_000__ 9\n";
            auto begin=line.find("__WSM_FOREGROUND_");auto end=line.find("%d",begin);
            if(begin!=std::string::npos&&end!=std::string::npos)std::cout<<line.substr(begin,end-begin)<<rc<<"\n"<<std::flush;
        }return 0;
    }
    CHECK(wsm::runtime::initialize_child_processes());
    if(argc==3&&std::string(argv[1])=="--guest"){
        const std::string root=argv[2];
        wsm::runtime::CommandChannel channel([&]{return wsm::runtime::ssh_tool_command("ssh")+" -i \""+root+"\\runtime\\config\\guest\\id_ed25519\" -p "+std::to_string(wsm::runtime::runtime_ssh_port(root))+" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o LogLevel=ERROR -o ConnectTimeout=5 wsm@127.0.0.1 \"exec /bin/zsh -s\"";});
        CHECK(channel.execute(":",nullptr,15000)==0);
        uint64_t total=0;
        for(int i=0;i<5;++i){auto start=GetTickCount64();CHECK(channel.execute(":",nullptr,10000)==0);total+=GetTickCount64()-start;}
        auto start=GetTickCount64();CHECK(channel.execute(wsm::runtime::gui_open_command("/System/Applications/Calculator.app",true),nullptr,10000)==0);
        std::cout<<"Warm foreground SSH RTT average: "<<total/5.0<<" ms; existing Calculator open dispatch: "<<GetTickCount64()-start<<" ms\n";
        return 0;
    }
    const auto root=fs::temp_directory_path()/("wsm-launch-pipeline-"+std::to_string(GetCurrentProcessId()));
    CHECK(!fs::exists(root));fs::create_directories(root);
    const auto self=fs::absolute(argv[0]).string();std::atomic<int> connections{0};
    auto factory=[&]{++connections;return "\""+self+"\" --shell-fixture";};
    wsm::runtime::CommandChannel background(factory),foreground(factory);
    std::string first,second;
    CHECK(foreground.execute("pid",&first,5000)==0&&foreground.execute("pid",&second,5000)==0&&first==second);
    CHECK(connections==1);CHECK(foreground.execute("noise",nullptr,5000)==0);CHECK(foreground.execute("rc7",nullptr,5000)==7);
    const auto gate=root/"release";
    auto slow=std::async(std::launch::async,[&]{return background.execute("block|"+gate.string()+"|",nullptr,10000);});
    CHECK(wait_file(gate.string()+".started"));
    CHECK(foreground.execute(":",nullptr,5000)==0);
    CHECK(slow.wait_for(std::chrono::milliseconds(0))!=std::future_status::ready);
    {std::ofstream release(gate);release<<"release";}CHECK(slow.get()==0);
    const auto cancel_gate=root/"cancel";
    auto cancelled=std::async(std::launch::async,[&]{return background.execute("block|"+cancel_gate.string()+"|",nullptr,10000);});
    CHECK(wait_file(cancel_gate.string()+".started"));background.stop();CHECK(cancelled.get()==-1);
    std::promise<void> release_job,started;auto release_future=release_job.get_future().share();std::atomic<int> calls{0};
    wsm::runtime::AppLaunchQueue queue([&](const std::string& id,std::string& error){
        if(id=="slow"){++calls;started.set_value();release_future.wait();return true;}
        error="Fixture launch failure";return false;
    });
    CHECK(queue.enqueue("slow"));started.get_future().wait();CHECK(!queue.enqueue("slow"));CHECK(queue.enqueue("bad"));
    for(int i=0;i<1000&&queue.status("bad").state!="failed";++i)Sleep(5);
    CHECK(queue.status("bad").error=="Fixture launch failure");CHECK(queue.status("slow").state=="starting");
    release_job.set_value();for(int i=0;i<1000&&queue.status("slow").state!="dispatched";++i)Sleep(5);
    CHECK(calls==1&&queue.status("slow").state=="dispatched");queue.stop();foreground.stop();fs::remove_all(root);
    std::cout<<"Independent foreground channel, connection reuse, cancellation, launch coalescing and concurrent failure reporting passed\n";
}
