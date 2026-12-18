#include "wsm/updater.hpp"
#include <nlohmann/json.hpp>
#include <iostream>
using namespace wsm::runtime;
using nlohmann::json;
#define CHECK(x) do { if(!(x)){std::cerr<<"Failed at "<<__LINE__<<": " #x "\n";return 1;} } while(0)
json release() {
 return {{"tag_name","v1.1.0"},{"name","WSM 1.1.0"},{"body","Line one\n\"Quoted\" فارسی <img onerror=alert(1)>"},
 {"html_url","https://github.com/Skeezad/WSM/releases/tag/v1.1.0"},{"draft",false},{"prerelease",false},
 {"assets",json::array({{{"name","WSM-Setup-1.1.0.exe"},{"state","uploaded"},{"size",12345},
 {"digest","sha256:"+std::string(64,'a')},{"browser_download_url","https://github.com/Skeezad/WSM/releases/download/v1.1.0/WSM-Setup-1.1.0.exe"}}})}};
}
int main(int argc,char** argv) {
 UpdateState s;s.current="1.0.0";std::string error;auto j=release();
 CHECK(parse_update_release(j.dump(),s,error));CHECK(s.available&&s.installable);CHECK(s.installer_size==12345);
 CHECK(s.notes==j["body"].get<std::string>());CHECK(s.installer_sha256==std::string(64,'a'));
 s.current="1.1.0";CHECK(parse_update_release(j.dump(),s,error));CHECK(!s.available);
 s.current="2.0.0";CHECK(parse_update_release(j.dump(),s,error));CHECK(!s.available);
 s.current="1.0.0";
 for(const auto* key:{"draft","prerelease"}){auto x=j;x[key]=true;CHECK(!parse_update_release(x.dump(),s,error));}
 for(const auto* version:{"v1.1.0-beta.1","../../bad","v999999999999999999999.0.0","v01.1.0","v1.1"}) {
  auto x=j;x["tag_name"]=version;CHECK(!parse_update_release(x.dump(),s,error));
 }
 auto x=j;x["html_url"]="https://github.com/other/WSM/releases/tag/v1.1.0";CHECK(!parse_update_release(x.dump(),s,error));
 for(const auto* url:{"http://github.com/Skeezad/WSM/releases/download/v1.1.0/WSM-Setup-1.1.0.exe",
  "https://github.com/other/WSM/releases/download/v1.1.0/WSM-Setup-1.1.0.exe",
  "https://github.com/Skeezad/WSM/releases/download/v1.0.0/WSM-Setup-1.1.0.exe"}) {
   x=j;x["assets"][0]["browser_download_url"]=url;CHECK(parse_update_release(x.dump(),s,error));CHECK(s.available&&!s.installable);
 }
 for(auto digest:json::array({nullptr,"sha256:abc","sha256:"+std::string(64,'z')})) {
  x=j;x["assets"][0]["digest"]=digest;CHECK(parse_update_release(x.dump(),s,error));CHECK(!s.installable);
 }
 x=j;x["assets"][0]["size"]=0;CHECK(parse_update_release(x.dump(),s,error));CHECK(!s.installable);
 x=j;x["assets"][0]["size"]=1ll<<40;CHECK(parse_update_release(x.dump(),s,error));CHECK(!s.installable);
 x=j;x["assets"]=json::array();CHECK(parse_update_release(x.dump(),s,error));CHECK(s.available&&!s.installable);
 CHECK(!parse_update_release("{broken",s,error));
 CHECK(compare_versions("1.10.0","1.9.9")==1);CHECK(compare_versions("v1.0.0","1.0.0")==0);
 Updater updater("unused-test-root");CHECK(!updater.install(error));CHECK(!updater.state().installing);
 auto status=json::parse(updater.state_json());CHECK(status["current"]=="1.0.0");CHECK(status["notes"].is_string());
 if(argc>1&&std::string(argv[1])=="--live") {
  updater.check_async();
  while(updater.state().checking) std::this_thread::sleep_for(std::chrono::milliseconds(25));
  auto state=updater.state();std::cout<<updater.state_json()<<"\n";CHECK(state.error.empty());
 }
 std::cout<<"Stable release parsing, attribution boundary, version comparisons, installer URL/size/digest validation and opt-in installation passed\n";
}
