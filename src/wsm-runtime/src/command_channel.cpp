#include "wsm/command_channel.hpp"
#include "wsm/child_processes.hpp"
#include <cstdlib>

namespace wsm::runtime {
CommandChannel::CommandChannel(std::function<std::string()> factory):factory_(std::move(factory)) {
    cancel_=CreateEventW(nullptr,TRUE,FALSE,nullptr);
    timer_=CreateWaitableTimerExW(nullptr,nullptr,CREATE_WAITABLE_TIMER_HIGH_RESOLUTION,TIMER_ALL_ACCESS);
}
CommandChannel::~CommandChannel(){stop();if(timer_)CloseHandle(timer_);if(cancel_)CloseHandle(cancel_);}
void CommandChannel::close(){
    if(process_){if(WaitForSingleObject(process_,0)==WAIT_TIMEOUT)TerminateProcess(process_,0);CloseHandle(process_);}
    if(input_)CloseHandle(input_);if(output_)CloseHandle(output_);
    process_=input_=output_=nullptr;
}
void CommandChannel::start(){std::lock_guard<std::mutex> lock(mutex_);stopped_=false;if(cancel_)ResetEvent(cancel_);}
void CommandChannel::stop(){stopped_=true;if(cancel_)SetEvent(cancel_);std::lock_guard<std::mutex> lock(mutex_);close();}
bool CommandChannel::connect(){
    close();SECURITY_ATTRIBUTES security{sizeof(security),nullptr,TRUE};
    HANDLE input_read=nullptr,output_write=nullptr;
    if(!CreatePipe(&input_read,&input_,&security,0))return false;
    if(!CreatePipe(&output_,&output_write,&security,0)){CloseHandle(input_read);close();return false;}
    SetHandleInformation(input_,HANDLE_FLAG_INHERIT,0);SetHandleInformation(output_,HANDLE_FLAG_INHERIT,0);
    STARTUPINFOA startup{};startup.cb=sizeof(startup);startup.dwFlags=STARTF_USESTDHANDLES|STARTF_USESHOWWINDOW;
    startup.wShowWindow=SW_HIDE;startup.hStdInput=input_read;startup.hStdOutput=output_write;startup.hStdError=output_write;
    PROCESS_INFORMATION process{};auto line=factory_();
    const bool ok=create_owned_process_a(nullptr,line.data(),nullptr,nullptr,TRUE,CREATE_NO_WINDOW,nullptr,nullptr,&startup,&process)!=FALSE;
    CloseHandle(input_read);CloseHandle(output_write);
    if(!ok){close();return false;}
    CloseHandle(process.hThread);process_=process.hProcess;return true;
}
int CommandChannel::execute(const std::string& command,std::string* output,uint32_t timeout_ms){
    std::lock_guard<std::mutex> lock(mutex_);
    if(stopped_.load()||!cancel_)return -1;
    if((!process_||WaitForSingleObject(process_,0)!=WAIT_TIMEOUT)&&!connect())return -1;
    const auto marker="__WSM_FOREGROUND_"+std::to_string(++sequence_)+"__ ";
    const auto line=command+" 2>&1; printf '\\n"+marker+"%d\\n' $?\n";
    DWORD written=0;
    if(!WriteFile(input_,line.data(),static_cast<DWORD>(line.size()),&written,nullptr)||written!=line.size()){close();return -1;}
    std::string buffer;char chunk[4096];const auto deadline=GetTickCount64()+timeout_ms;
    for(;;){
        const auto at=buffer.find(marker);
        if(at!=std::string::npos&&buffer.find('\n',at)!=std::string::npos){
            if(output)*output=buffer.substr(0,at);
            return std::atoi(buffer.c_str()+at+marker.size());
        }
        if(stopped_.load()||GetTickCount64()>deadline){close();return -1;}
        DWORD available=0,read=0;
        if(PeekNamedPipe(output_,nullptr,0,nullptr,&available,nullptr)&&available){
            if(!ReadFile(output_,chunk,sizeof(chunk),&read,nullptr)||!read){close();return -1;}
            buffer.append(chunk,read);if(buffer.size()>4*1024*1024){close();return -1;}
            continue;
        }
        // A 2 ms ordinary Windows wait measured ~15.6 ms on an idle host.
        // Use a high-resolution one-shot only while awaiting a command reply.
        LARGE_INTEGER due{};due.QuadPart=-10000;
        if(timer_&&SetWaitableTimer(timer_,&due,0,nullptr,nullptr,FALSE)){
            const HANDLE waits[]={cancel_,process_,timer_};
            const auto result=WaitForMultipleObjects(3,waits,FALSE,100);
            if(result!=WAIT_OBJECT_0+2&&result!=WAIT_TIMEOUT){close();return -1;}
        }else{
            const HANDLE waits[]={cancel_,process_};
            if(WaitForMultipleObjects(2,waits,FALSE,2)!=WAIT_TIMEOUT){close();return -1;}
        }
    }
}
}
