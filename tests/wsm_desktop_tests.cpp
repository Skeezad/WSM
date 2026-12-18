#include "wsm/compositor.hpp"
#include "wsm/window_streamer.hpp"
#include "wsm/window_viewport.hpp"
#include <windows.h>
#include <windowsx.h>
#include <atomic>
#include <filesystem>
#include <iostream>
#include <vector>

namespace wsm::runtime {
struct WindowStreamerTestAccess {
    static void seed_app(WindowStreamer& streamer) {
        WindowStreamer::GuestWin g; g.wid=123;g.pid=GetCurrentProcessId();g.owner="WSM Fixture App";g.w=320;g.h=240;g.x=30;g.y=70;g.created=true;
        streamer.wins_[g.wid]=g;
    }
    static void start_frame_fixture(WindowStreamer& streamer) {
        streamer.fb_w_ = 3840; streamer.fb_h_ = 2160;
        streamer.fb_.assign(3840ull*2160*4, 0x60);
        streamer.dirty_x0_=0; streamer.dirty_y0_=0;
        streamer.dirty_x1_=3840; streamer.dirty_y1_=2160;
        streamer.vnc_live_.store(true);
        streamer.running_.store(true);
        streamer.capture_thread_=std::thread(&WindowStreamer::capture_loop,&streamer);
    }
    static void damage(WindowStreamer& streamer) {
        {
            std::lock_guard<std::mutex> lock(streamer.fb_mu_);
            streamer.dirty_x0_=100; streamer.dirty_y0_=100;
            streamer.dirty_x1_=228; streamer.dirty_y1_=164;
            streamer.fb_[(100*streamer.fb_w_+100)*4]=0xee;
        }
        streamer.cap_kick_.store(true); streamer.cap_cv_.notify_one();
    }
    static uint64_t copy_bytes(WindowStreamer& s) { return s.diag_desktop_copy_bytes_.load(); }
    static uint64_t partial_frames(WindowStreamer& s) { return s.diag_desktop_partial_frames_.load(); }
    static void resize_frame(WindowStreamer& streamer) {
        {
            std::lock_guard<std::mutex> lock(streamer.fb_mu_);
            streamer.fb_w_=1920; streamer.fb_h_=1080;
            streamer.fb_.assign(1920*1080*4,0x33);
            // Even a small damage report must cause a full upload after resize.
            streamer.dirty_x0_=0; streamer.dirty_y0_=0;
            streamer.dirty_x1_=1; streamer.dirty_y1_=1;
        }
        streamer.cap_kick_.store(true); streamer.cap_cv_.notify_one();
    }
};
}

#define CHECK(x) do { if (!(x)) { std::cerr << "Desktop test failed at " << __LINE__ << ": " #x "\n"; return 1; } } while (0)
HWND own_window(const char* title) {
    struct Search { const char* title; HWND window=nullptr; } search{title};
    EnumWindows([](HWND window, LPARAM param)->BOOL {
        auto& search=*reinterpret_cast<Search*>(param);
        DWORD pid=0;GetWindowThreadProcessId(window,&pid);
        if(pid!=GetCurrentProcessId())return TRUE;
        char title[256]{};GetWindowTextA(window,title,sizeof(title));
        if(std::string(title)==search.title){search.window=window;return FALSE;}
        return TRUE;
    },reinterpret_cast<LPARAM>(&search));
    return search.window;
}
int main() {
    using namespace wsm;
    compositor::RootlessCompositor compositor;
    runtime::WindowStreamer streamer(compositor, std::filesystem::temp_directory_path().string()+"\\wsm-desktop-tests");
    CHECK(!streamer.desktop_visible());
    CHECK(!streamer.set_desktop_visible(true)); // No compositor: fail without changing mode.
    std::atomic<int> pointer_x{-1}, pointer_y{-1}, closes{0};
    compositor::InputCallbacks callbacks;
    callbacks.on_mouse_move = [&](const proto::InputMouseMoveEvent& event) {
        pointer_x=event.x; pointer_y=event.y;
        streamer.on_mouse_move(event);
    };
    callbacks.on_window_action = [&](const proto::WindowActionEvent& event) {
        streamer.on_window_action(event);
        if (event.action == static_cast<uint32_t>(proto::WindowActionKind::Close)) ++closes;
    };
    callbacks.on_focus_lost = [&](uint64_t) { streamer.on_focus_lost(); };
    std::string error;
    CHECK(compositor.start(callbacks,error));
    // A guest app window must disappear during desktop mode and return after closing it.
    runtime::WindowStreamerTestAccess::seed_app(streamer);
    proto::WindowDescriptor app{};
    app.window_id=runtime::WindowStreamer::kIdBase|123;
    app.pid=GetCurrentProcessId();app.bounds={30,70,320,240};app.visible=1;app.style_flags=1u<<3;
    CHECK(compositor.create_or_update_window(app,"WSM Fixture App"));
    HWND app_window=nullptr;
    for(int i=0;i<100&&!app_window;++i){Sleep(10);app_window=own_window("WSM Fixture App");}
    CHECK(app_window);
    CHECK(streamer.set_desktop_visible(true));
    for(int i=0;i<100&&IsWindow(app_window);++i)Sleep(10);
    CHECK(!IsWindow(app_window));
    CHECK(streamer.desktop_visible() && streamer.window_count()==2);
    CHECK(streamer.set_desktop_visible(true) && streamer.window_count()==2);
    CHECK(!streamer.desktop_frame_ready());

    // Exercise WindowStreamer's real full-frame capture/presentation path with synthetic pixels.
    // No QEMU, SSH, macOS installer or persistent runtime is used by this test.
    runtime::WindowStreamerTestAccess::start_frame_fixture(streamer);
    HWND hwnd=nullptr;
    for(int i=0;i<200&&!hwnd;++i){Sleep(10);hwnd=own_window("macOS Desktop - Windows Subsystem for macOS");}
    CHECK(hwnd);
    CHECK(GetWindowLongPtrW(hwnd,GWL_STYLE)&WS_CAPTION);
    for(int i=0;i<200&&!streamer.desktop_frame_ready();++i)Sleep(10);
    CHECK(streamer.desktop_frame_ready());
    CHECK(streamer.frames_presented()>0);
    // An idle desktop must do no periodic full-screen copy/upload. One small
    // update must reach the real GPU path without reprocessing the entire frame.
    using Access=runtime::WindowStreamerTestAccess;
    auto bytes=Access::copy_bytes(streamer);
    Sleep(2150); // Cross the old two-second forced full-frame refresh interval.
    CHECK(Access::copy_bytes(streamer)==bytes);
    auto frame=streamer.frames_presented();
    Access::damage(streamer);
    for(int i=0;i<100&&streamer.frames_presented()==frame;++i)Sleep(10);
    CHECK(streamer.frames_presented()>frame);
    CHECK(Access::partial_frames(streamer)>0);
    CHECK(Access::copy_bytes(streamer)-bytes==128*64*4);
    bytes=Access::copy_bytes(streamer); frame=streamer.frames_presented();
    Access::resize_frame(streamer);
    for(int i=0;i<100&&streamer.frames_presented()==frame;++i)Sleep(10);
    CHECK(streamer.frames_presented()>frame);
    CHECK(Access::copy_bytes(streamer)-bytes==1920*1080*4);

    // Non-client system actions and mouse coordinates work at arbitrary aspect ratios.
    SetWindowPos(hwnd,nullptr,50,60,900,700,SWP_NOZORDER);
    RECT client{};GetClientRect(hwnd,&client);
    SendMessageW(hwnd,WM_MOUSEMOVE,0,MAKELPARAM(client.right/2,client.bottom/2));
    CHECK(std::abs(pointer_x.load()-960)<=3 && std::abs(pointer_y.load()-540)<=3);
    const auto fit=compositor::window_viewport(client.right,client.bottom,1920,1080,true);
    if(fit.y>3){
        pointer_x=-1;pointer_y=-1;
        SendMessageW(hwnd,WM_MOUSEMOVE,0,MAKELPARAM(client.right/2,1));
        CHECK(pointer_x==-1 && pointer_y==-1); // Letterbox is never guest input.
    }
    SendMessageW(hwnd,WM_SYSCOMMAND,SC_MINIMIZE,0);
    CHECK(IsIconic(hwnd));
    SendMessageW(hwnd,WM_SYSCOMMAND,SC_RESTORE,0);
    SendMessageW(hwnd,WM_SYSCOMMAND,SC_MAXIMIZE,0);
    CHECK(IsZoomed(hwnd));
    SendMessageW(hwnd,WM_SYSCOMMAND,SC_RESTORE,0);
    RECT before{},after{};GetWindowRect(hwnd,&before);
    SendMessageW(hwnd,WM_KEYDOWN,VK_F11,0);
    SendMessageW(hwnd,WM_KEYUP,VK_F11,0);
    SendMessageW(hwnd,WM_KEYDOWN,VK_ESCAPE,0);
    SendMessageW(hwnd,WM_KEYUP,VK_ESCAPE,0);
    GetWindowRect(hwnd,&after);
    CHECK(EqualRect(&before,&after));

    // Closing the native viewer changes only presentation mode.
    SendMessageW(hwnd,WM_CLOSE,0,0);
    for(int i=0;i<100&&IsWindow(hwnd);++i)Sleep(10);
    CHECK(closes==1);
    CHECK(!IsWindow(hwnd));
    CHECK(!streamer.desktop_visible() && streamer.window_count()==1);
    app_window=nullptr;
    for(int i=0;i<100&&!app_window;++i){Sleep(10);app_window=own_window("WSM Fixture App");}
    CHECK(app_window);
    Sleep(100); // Let the existing asynchronous taskbar identity update complete.
    CHECK(streamer.set_desktop_visible(false));
    streamer.stop();
    compositor.stop();
    std::cout<<"Desktop viewer lifecycle, native controls, fullscreen, scaling and input passed\n";
    return 0;
}
