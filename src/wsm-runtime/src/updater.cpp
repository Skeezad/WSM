// Modified by Skeezad: validated, asynchronous, opt-in GitHub release updates.
#include "wsm/updater.hpp"
#include "wsm/version.hpp"
#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include <nlohmann/json.hpp>
#include <algorithm>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <functional>
#include <regex>
#include <vector>
namespace fs = std::filesystem;
using Json = nlohmann::json;
namespace wsm::runtime {
namespace {
constexpr char kRepo[] = "https://github.com/Skeezad/WSM";
int64_t now() {
    return std::chrono::duration_cast<std::chrono::seconds>(std::chrono::system_clock::now().time_since_epoch()).count();
}
std::wstring wide(const std::string& s) { return fs::u8path(s).wstring(); }
bool stable_version(const std::string& s) {
    static const std::regex pattern(R"((0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8}))");
    return std::regex_match(s, pattern);
}
bool get(const std::wstring& url, std::string* body, const fs::path& file, uint64_t limit,
         std::string& error, DWORD& status, const std::function<void(uint64_t)>& progress = {}) {
    URL_COMPONENTS uc{}; uc.dwStructSize = sizeof(uc);
    wchar_t host[256]{}, path[4096]{}, extra[2048]{};
    uc.lpszHostName=host; uc.dwHostNameLength=255;
    uc.lpszUrlPath=path; uc.dwUrlPathLength=4095;
    uc.lpszExtraInfo=extra; uc.dwExtraInfoLength=2047;
    if (!WinHttpCrackUrl(url.c_str(),0,0,&uc) || uc.nScheme!=INTERNET_SCHEME_HTTPS || uc.nPort!=443) {
        error="Invalid update address."; return false;
    }
    HINTERNET session=WinHttpOpen(L"WSM/1.0 Release Updater",WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                                 WINHTTP_NO_PROXY_NAME,WINHTTP_NO_PROXY_BYPASS,0);
    if (!session) { error="Windows HTTP is unavailable."; return false; }
    WinHttpSetTimeouts(session,10000,10000,30000,30000);
    HINTERNET connection=WinHttpConnect(session,host,uc.nPort,0);
    std::wstring object=std::wstring(path)+extra;
    HINTERNET request=connection?WinHttpOpenRequest(connection,L"GET",object.c_str(),nullptr,
        WINHTTP_NO_REFERER,WINHTTP_DEFAULT_ACCEPT_TYPES,WINHTTP_FLAG_SECURE):nullptr;
    bool ok=false;
    if (request) {
        DWORD policy=WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP;
        WinHttpSetOption(request,WINHTTP_OPTION_REDIRECT_POLICY,&policy,sizeof(policy));
        const wchar_t* headers=L"Accept: application/vnd.github+json, application/octet-stream\r\nX-GitHub-Api-Version: 2022-11-28\r\n";
        if (WinHttpSendRequest(request,headers,DWORD(-1),WINHTTP_NO_REQUEST_DATA,0,0,0) && WinHttpReceiveResponse(request,nullptr)) {
            DWORD length=sizeof(status);
            WinHttpQueryHeaders(request,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,
                                WINHTTP_HEADER_NAME_BY_INDEX,&status,&length,WINHTTP_NO_HEADER_INDEX);
            if (status==200) {
                std::ofstream out;
                if (!file.empty()) out.open(file,std::ios::binary|std::ios::trunc);
                ok=file.empty()||bool(out);
                std::vector<char> buffer(64*1024);
                uint64_t total=0;
                const auto deadline=GetTickCount64()+(file.empty()?60000:30*60*1000);
                while (ok) {
                    DWORD count=0;
                    if (!WinHttpReadData(request,buffer.data(),DWORD(buffer.size()),&count)) {ok=false;break;}
                    if (!count) break;
                    total+=count;
                    if (total>limit || GetTickCount64()>deadline) {ok=false;break;}
                    if (file.empty()) body->append(buffer.data(),count);
                    else {out.write(buffer.data(),count);if(!out){ok=false;break;}}
                    if (progress) progress(total);
                }
                if (!file.empty()) {out.close();ok=ok&&bool(out);}
            } else if (status==403 || status==429) error="GitHub's request limit was reached. Try again later.";
            else if (status!=404) error="GitHub answered with HTTP "+std::to_string(status)+".";
        }
    }
    if (!ok && error.empty() && status!=404) error="The update download was interrupted. Check your connection and free space.";
    if(request)WinHttpCloseHandle(request);
    if(connection)WinHttpCloseHandle(connection);
    WinHttpCloseHandle(session);
    return ok;
}
bool sha256(const fs::path& file,std::string& hex) {
    BCRYPT_ALG_HANDLE alg=nullptr; BCRYPT_HASH_HANDLE hash=nullptr;
    if (BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,nullptr,0)!=0)return false;
    bool ok=BCryptCreateHash(alg,&hash,nullptr,0,nullptr,0,0)==0;
    std::ifstream in(file,std::ios::binary);ok=ok&&bool(in);
    std::vector<char> buffer(1<<20);
    while(ok&&in) {
        in.read(buffer.data(),buffer.size());const auto n=in.gcount();
        if(n>0)ok=BCryptHashData(hash,reinterpret_cast<PUCHAR>(buffer.data()),ULONG(n),0)==0;
    }
    ok=ok&&!in.bad();unsigned char digest[32]{};
    ok=ok&&BCryptFinishHash(hash,digest,sizeof(digest),0)==0;
    if(hash)BCryptDestroyHash(hash);BCryptCloseAlgorithmProvider(alg,0);
    if(!ok)return false;
    const char* digits="0123456789abcdef";hex.clear();
    for(auto byte:digest){hex+=digits[byte>>4];hex+=digits[byte&15];}return true;
}
bool launch_installer(const fs::path& setup,const fs::path& app) {
    // Direct CreateProcess: spaces, &, %, and Unicode paths never reach a shell.
    std::wstring command=L"\""+setup.wstring()+L"\" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UPGRADE=1 /RESTARTWSM=1 /DIR=\""+app.wstring()+L"\"";
    STARTUPINFOW si{};si.cb=sizeof(si);si.dwFlags=STARTF_USESHOWWINDOW;si.wShowWindow=SW_HIDE;
    PROCESS_INFORMATION pi{};
    if(!CreateProcessW(setup.c_str(),command.data(),nullptr,nullptr,FALSE,
         CREATE_BREAKAWAY_FROM_JOB|CREATE_NEW_PROCESS_GROUP,nullptr,app.c_str(),&si,&pi))return false;
    CloseHandle(pi.hThread);CloseHandle(pi.hProcess);return true;
}
}
int compare_versions(const std::string& a,const std::string& b) {
    auto parts=[](std::string value) {
        std::vector<unsigned long> result;
        if(!value.empty()&&(value[0]=='v'||value[0]=='V'))value.erase(0,1);
        size_t pos=0;
        while(pos<value.size()) {
            auto end=value.find_first_not_of("0123456789",pos);if(end==pos)break;
            auto digits=value.substr(pos,end-pos);
            if(digits.size()>9){result.push_back(999999999);break;}
            result.push_back(std::stoul(digits));
            if(end==std::string::npos||value[end]!='.')break;pos=end+1;
        }return result;
    };
    auto x=parts(a),y=parts(b);
    for(size_t i=0;i<std::max(x.size(),y.size());++i) {
        auto p=i<x.size()?x[i]:0,q=i<y.size()?y[i]:0;if(p!=q)return p<q?-1:1;
    }return 0;
}
bool parse_update_release(const std::string& body,UpdateState& s,std::string& error) {
    try {
        const auto j=Json::parse(body);
        if(!j.is_object()||j.value("draft",false)||j.value("prerelease",false)) {error="No stable WSM release was found.";return false;}
        const auto tag=j.at("tag_name").get<std::string>();
        auto version=tag;if(!version.empty()&&(version[0]=='v'||version[0]=='V'))version.erase(0,1);
        if(!stable_version(version)){error="The release has an invalid stable version.";return false;}
        const auto release_url=std::string(kRepo)+"/releases/tag/"+tag;
        if(j.at("html_url").get<std::string>()!=release_url){error="The release is not from Skeezad/WSM.";return false;}
        s.latest=version;s.release_url=release_url;s.title=j.value("name",Json()).is_string()?j["name"].get<std::string>():"WSM "+version;
        s.notes=j.value("body",Json()).is_string()?j["body"].get<std::string>():"";
        s.notes.resize(std::min<size_t>(s.notes.size(),128*1024));
        s.published_at=j.value("published_at",std::string{});
        s.installer_url.clear();s.installer_sha256.clear();s.installer_size=0;s.installable=false;
        s.available=compare_versions(version,s.current)>0;s.no_release=false;
        const auto name="WSM-Setup-"+version+".exe";
        const auto url=std::string(kRepo)+"/releases/download/"+tag+"/"+name;
        if(j.contains("assets")&&j["assets"].is_array())for(const auto& asset:j["assets"]) {
            if(asset.value("name",std::string{})!=name||asset.value("browser_download_url",std::string{})!=url||
               asset.value("state",std::string{})!="uploaded")continue;
            const auto size=asset.value("size",int64_t(0));
            const auto digest=asset.value("digest",Json()).is_string()?asset["digest"].get<std::string>():"";
            if(size<=0||size>(1ll<<30)||digest.size()!=71||digest.rfind("sha256:",0)!=0)continue;
            auto hex=digest.substr(7);
            if(!std::all_of(hex.begin(),hex.end(),[](char c){return(c>='0'&&c<='9')||(c>='a'&&c<='f');}))continue;
            s.installer_url=url;s.installer_sha256=hex;s.installer_size=uint64_t(size);s.installable=true;break;
        }
        return true;
    } catch(const std::exception&) {error="GitHub returned invalid release information.";return false;}
}
Updater::Updater(std::string root):root_(std::move(root)) {st_.current=kWsmVersion;}
Updater::~Updater(){if(worker_.joinable())worker_.join();}
UpdateState Updater::state()const{std::lock_guard<std::mutex> l(mu_);return st_;}
std::string Updater::state_json()const {
    const auto s=state();
    return Json{{"current",s.current},{"latest",s.latest},{"title",s.title},{"notes",s.notes},
      {"release_url",s.release_url},{"published_at",s.published_at},{"available",s.available},
      {"installable",s.installable},{"checking",s.checking},{"installing",s.installing},
      {"no_release",s.no_release},{"phase",s.phase},{"downloaded",s.downloaded},{"size",s.installer_size},
      {"checked_at",s.checked_at},{"error",s.error}}.dump(-1,' ',false,Json::error_handler_t::replace);
}
void Updater::check_async() {
    if(busy_.exchange(true))return;
    if(worker_.joinable())worker_.join();
    {std::lock_guard<std::mutex> l(mu_);st_.checking=true;st_.error.clear();}
    worker_=std::thread([this]{try{check_now();}catch(const std::exception&){fail("The release check failed. Try again.");}busy_=false;});
}
void Updater::check_now() {
    std::string body,error;DWORD status=0;
    bool ok=get(L"https://api.github.com/repos/Skeezad/WSM/releases/latest",&body,{},4u<<20,error,status);
    if(!ok && (status==403 || status==429 || status>=500)) {
        // Shared public IPs can exhaust GitHub's unauthenticated API quota. The
        // release workflow publishes the same validated schema as a static asset.
        std::string fallback,fallback_error;DWORD fallback_status=0;
        if(get(L"https://github.com/Skeezad/WSM/releases/latest/download/wsm-update.json",
               &fallback,{},4u<<20,fallback_error,fallback_status)) {
            body=std::move(fallback);error.clear();status=200;ok=true;
        }
    }
    auto next=state();next.error.clear();next.available=false;next.installable=false;
    if(ok)ok=parse_update_release(body,next,error);
    if(!ok){next.error=error;next.no_release=status==404;next.available=false;next.installable=false;}
    next.checking=false;next.checked_at=now();
    std::lock_guard<std::mutex> l(mu_);st_=std::move(next);
}
void Updater::tick() {
    auto s=state();if(!s.checking&&!s.installing&&now()-s.checked_at>24*3600)check_async();
}
void Updater::fail(const std::string& error) {
    std::lock_guard<std::mutex> l(mu_);st_.installing=false;st_.checking=false;st_.phase="failed";st_.error=error;
}
bool Updater::install(std::string& error) {
    if(busy_.exchange(true)){error="An update operation is already running.";return false;}
    auto s=state();
    if(!s.available||!s.installable||s.installing){busy_=false;error="No verified newer installer is available.";return false;}
    if(worker_.joinable())worker_.join();
    {std::lock_guard<std::mutex> l(mu_);st_.installing=true;st_.downloaded=0;st_.phase="downloading";st_.error.clear();}
    worker_=std::thread([this,s]{try{install_now(s);}catch(const std::exception&){fail("The update failed. Check free space and try again.");}busy_=false;});
    return true;
}
void Updater::install_now(UpdateState release) {
    const auto dir=fs::temp_directory_path()/("WSM-Update-"+std::to_string(GetCurrentProcessId())+"-"+std::to_string(GetTickCount64()));
    fs::create_directories(dir);
    const auto part=dir/("WSM-Setup-"+release.latest+".partial");
    const auto setup=dir/("WSM-Setup-"+release.latest+".exe");
    std::string error;DWORD status=0;
    bool ok=get(wide(release.installer_url),nullptr,part,release.installer_size,error,status,[this](uint64_t bytes){
        std::lock_guard<std::mutex> l(mu_);st_.downloaded=bytes;
    });
    std::error_code ec;
    if(ok&&fs::file_size(part)!=release.installer_size){ok=false;error="The downloaded update is incomplete.";}
    if(ok) {
        {std::lock_guard<std::mutex> l(mu_);st_.phase="verifying";}
        std::string digest;ok=sha256(part,digest)&&digest==release.installer_sha256;
        if(!ok)error="The update did not match GitHub's SHA-256 checksum. It was not run.";
    }
    if(!ok){fs::remove(part,ec);fs::remove(dir,ec);fail(error.empty()?"The update download failed.":error);return;}
    fs::rename(part,setup);
    {std::lock_guard<std::mutex> l(mu_);st_.phase="launching";}
    if(!launch_installer(setup,fs::u8path(root_))) {
        fs::remove(setup,ec);fs::remove(dir,ec);fail("The verified installer could not be started. Download it from Releases.");
    }
}
}
