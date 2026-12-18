#include "wsm/setup_assistant.hpp"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
int main() {
    namespace fs=std::filesystem;
    using wsm::runtime::recovery_language_screen_visible;
    bool positive=false;
    for(const auto& entry:fs::directory_iterator(WSM_TEST_FIXTURE_DIR)){
        if(entry.path().extension()!=".ppm")continue;
        std::ifstream in(entry.path(),std::ios::binary);
        std::string magic;int w=0,h=0,max=0;in>>magic>>w>>h>>max;in.get();
        if(magic!="P6"||max!=255||w<=0||h<=0)return 1;
        std::vector<uint8_t> rgb(static_cast<size_t>(w)*h*3);in.read(reinterpret_cast<char*>(rgb.data()),rgb.size());
        const bool expected=entry.path().filename()=="recovery-language.ppm";
        const bool actual=recovery_language_screen_visible(rgb.data(),w,h);
        if(actual!=expected){std::cerr<<"Recovery language recognition mismatch: "<<entry.path()<<"\n";return 1;}
        if(expected){
            positive=true;
            for(const auto [dw,dh]:{std::pair{872,492},std::pair{1744,984},std::pair{1920,1080}}){
                std::vector<uint8_t> scaled(static_cast<size_t>(dw)*dh*3);
                for(int y=0;y<dh;++y)for(int x=0;x<dw;++x)for(int c=0;c<3;++c)
                    scaled[(static_cast<size_t>(y)*dw+x)*3+c]=rgb[(static_cast<size_t>(y*h/dh)*w+x*w/dw)*3+c];
                if(!recovery_language_screen_visible(scaled.data(),dw,dh)){std::cerr<<"Scaled language screen not recognized "<<dw<<"x"<<dh<<"\n";return 1;}
            }
        }
    }
    if(!positive||recovery_language_screen_visible(nullptr,872,492))return 1;
    std::vector<uint8_t> unknown(872*492*3,30);
    if(recovery_language_screen_visible(unknown.data(),872,492))return 1;
    std::cout<<"Recovery language screen recognized; all other setup fixtures rejected\n";
}
