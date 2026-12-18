#include "wsm/desktop_pixels.hpp"
#include <chrono>
#include <iostream>

#define CHECK(x) do { if (!(x)) { std::cerr << "Desktop damage test failed at " << __LINE__ << ": " #x "\n"; return 1; } } while (0)
int main() {
    using namespace wsm::runtime;
    std::vector<uint8_t> src(8*6*4, 17), pixels;
    auto d = update_desktop_pixels(pixels, src.data(), 8, 6, 4, false, 1, 1, 2, 2);
    CHECK(d.full && d.bytes()==8*6*4);
    for (size_t i=0;i<pixels.size();++i) CHECK(pixels[i]==(i%4==3?255:17));
    std::fill(src.begin(),src.end(),42);
    d=update_desktop_pixels(pixels,src.data(),8,6,4,true,2,1,5,3);
    CHECK(!d.full && d.bytes()==3*2*4);
    for(int y=0;y<6;++y) for(int x=0;x<8;++x) {
        const auto i=(y*8+x)*4;
        CHECK(pixels[i]==((x>=2&&x<5&&y>=1&&y<3)?42:17));
        CHECK(pixels[i+3]==255);
    }
    CHECK(!update_desktop_pixels(pixels,src.data(),8,6,4,true,9,7,10,9));
    CHECK(update_desktop_pixels(pixels,src.data(),8,6,4,false,9,7,10,9).full);
    CHECK(update_desktop_pixels(pixels,src.data(),6,8,4,false,0,0,1,1).full); // Same byte count, different shape.
    const uint8_t rgb[]={1,2,3,4,5,6};
    d=update_desktop_pixels(pixels,rgb,2,1,3,true,0,0,1,1);
    CHECK(d.full && pixels==std::vector<uint8_t>({3,2,1,255,6,5,4,255}));

    // Report CPU conversion costs at the user's actual 4K framebuffer size.
    // Timings are observational, never a flaky pass/fail condition.
    src.assign(3840ull*2160*4,31);
    update_desktop_pixels(pixels,src.data(),3840,2160,4,false,0,0,0,0);
    for(bool full:{true,false}) {
        uint64_t bytes=0;
        auto start=std::chrono::steady_clock::now();
        for(int i=0;i<120;++i) {
            src[(100*3840+100)*4]=static_cast<uint8_t>(i);
            d=update_desktop_pixels(pixels,src.data(),3840,2160,4,!full,100,100,228,164);
            bytes+=d.bytes();
            CHECK(pixels[(100*3840+100)*4]==static_cast<uint8_t>(i));
        }
        auto us=std::chrono::duration<double,std::micro>(std::chrono::steady_clock::now()-start).count()/120;
        std::cout<<(full?"4K full":"4K 128x64 damage")<<": "<<us<<" us/frame, "<<bytes/120<<" bytes/frame\n";
    }
}
