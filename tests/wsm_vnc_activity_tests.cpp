#include <winsock2.h>
#include <ws2tcpip.h>
#include "wsm/window_streamer.hpp"
#include <iostream>
#include <chrono>

namespace wsm::runtime {
struct WindowStreamerTestAccess {
    static void attach(WindowStreamer& s, SOCKET socket) { s.vnc_sock_=static_cast<uintptr_t>(socket); s.vnc_live_.store(true); }
    static void wake(WindowStreamer& s) { s.wake_vnc(); }
    static void detach(WindowStreamer& s) { s.vnc_live_.store(false); s.vnc_sock_=static_cast<uintptr_t>(INVALID_SOCKET); }
};
}
#define CHECK(x) do { if (!(x)) { std::cerr<<"VNC activity failed at "<<__LINE__<<": " #x "\n"; return 1; } } while(0)
bool read_all(SOCKET s, void* data, int length) {
    auto* p=static_cast<char*>(data);
    while(length>0) { const int n=recv(s,p,length,0); if(n<=0)return false; p+=n;length-=n; }
    return true;
}
bool read_frame(SOCKET s) {
    uint8_t header[4];if(!read_all(s,header,4)||header[0]!=0)return false;
    const int count=(header[2]<<8)|header[3];
    std::vector<uint8_t> scratch(65536);
    for(int i=0;i<count;++i) {
        uint8_t rect[12];if(!read_all(s,rect,12))return false;
        if(rect[8]||rect[9]||rect[10]||rect[11])return false; // Raw only, no extensions requested.
        size_t remaining=static_cast<size_t>((rect[4]<<8)|rect[5])*((rect[6]<<8)|rect[7])*4;
        if(remaining>64ull*1024*1024)return false;
        while(remaining) {int n=static_cast<int>(std::min(remaining,scratch.size()));if(!read_all(s,scratch.data(),n))return false;remaining-=n;}
    }
    return true;
}
int main(int argc, char** argv) {
    WSADATA data{}; CHECK(WSAStartup(MAKEWORD(2,2),&data)==0);
    SOCKET client=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP),listener=INVALID_SOCKET,peer=INVALID_SOCKET;
    CHECK(client!=INVALID_SOCKET);
    const bool live=argc==2&&std::string(argv[1])=="--live";
    sockaddr_in address{}; address.sin_family=AF_INET;address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    if(live) address.sin_port=htons(5915);
    else {
        listener=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);
        CHECK(bind(listener,reinterpret_cast<sockaddr*>(&address),sizeof(address))==0);
        CHECK(listen(listener,1)==0);
        int size=sizeof(address); CHECK(getsockname(listener,reinterpret_cast<sockaddr*>(&address),&size)==0);
    }
    CHECK(connect(client,reinterpret_cast<sockaddr*>(&address),sizeof(address))==0);
    DWORD timeout=2000; setsockopt(client,SOL_SOCKET,SO_RCVTIMEO,reinterpret_cast<const char*>(&timeout),sizeof(timeout));
    if(live) {
        char version[12]; CHECK(read_all(client,version,12)); CHECK(send(client,"RFB 003.008\n",12,0)==12);
        uint8_t count=0,types[255]; CHECK(read_all(client,&count,1)&&count>0);CHECK(read_all(client,types,count));
        const char none=1;CHECK(send(client,&none,1,0)==1);
        uint8_t result[4];CHECK(read_all(client,result,4));CHECK(result[0]==0&&result[1]==0&&result[2]==0&&result[3]==0);
        CHECK(send(client,&none,1,0)==1);
        uint8_t info[24];CHECK(read_all(client,info,24));
        uint32_t length=(uint32_t(info[20])<<24)|(uint32_t(info[21])<<16)|(uint32_t(info[22])<<8)|info[23];
        CHECK(length<4096);std::vector<uint8_t> name(length);CHECK(read_all(client,name.data(),static_cast<int>(length)));
    } else { peer=accept(listener,nullptr,nullptr);CHECK(peer!=INVALID_SOCKET); }
    wsm::compositor::RootlessCompositor compositor;
    wsm::runtime::WindowStreamer streamer(compositor,"unused-vnc-test-runtime");
    using Access=wsm::runtime::WindowStreamerTestAccess;
    Access::attach(streamer,client);Access::wake(streamer);
    if(live) {
        const uint8_t request[]={3,0,0,0,0,0,0,1,0,1};
        CHECK(send(client,reinterpret_cast<const char*>(request),sizeof(request),0)==sizeof(request));
        CHECK(read_frame(client));
        std::cout<<"Live QEMU accepted activity packet and returned a framebuffer update\n";
        // A forced 1x1 refresh changes no guest state and tests the actual server
        // scheduler after idling, with and without the activity wake.
        for(bool wake:{false,true}) {
            double total=0;
            for(int i=0;i<3;++i) {
                Sleep(350);
                const auto start=std::chrono::steady_clock::now();
                if(wake)Access::wake(streamer);
                CHECK(send(client,reinterpret_cast<const char*>(request),sizeof(request),0)==sizeof(request));
                CHECK(read_frame(client));
                total+=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-start).count();
            }
            std::cout<<(wake?"Activity wake":"Idle baseline")<<" refresh average: "<<total/3<<" ms\n";
        }
    } else {
        uint8_t packet[12];CHECK(read_all(peer,packet,12));
        CHECK(packet[0]==255&&packet[1]==0&&packet[2]==0&&packet[3]==0);
        CHECK(packet[8]==0&&packet[9]==0&&packet[10]==0&&packet[11]==0);
        // The reserved key is never pressed; QEMU filters unmatched releases.
        Access::wake(streamer); u_long available=0;CHECK(ioctlsocket(peer,FIONREAD,&available)==0);CHECK(available==0);
        Access::detach(streamer);Sleep(20);Access::wake(streamer);
        CHECK(ioctlsocket(peer,FIONREAD,&available)==0&&available==0);
        std::cout<<"VNC activity packet, rate limiting and disconnected input passed\n";
    }
    Access::detach(streamer);closesocket(client);
    if(peer!=INVALID_SOCKET)closesocket(peer);
    if(listener!=INVALID_SOCKET)closesocket(listener);
    WSACleanup();
}
