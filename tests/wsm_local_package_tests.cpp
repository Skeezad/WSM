#include "wsm/provisioner.hpp"
#include "wsm/child_processes.hpp"
#include <windows.h>
#include <filesystem>
#include <fstream>
#include <iostream>

#define CHECK(x) do {if(!(x)){std::cerr<<"Local package test failed at "<<__LINE__<<": " #x "\n";return 1;}}while(0)
int main(int argc,char** argv) {
    if(argc>1) {
        std::cout<<"{\"event\":\"step\",\"message\":\"Inspecting package\"}\n{\"event\":\"do"<<std::flush;
        Sleep(10);
        std::cout<<"ne\",\"result\":{\"download_bytes\":960530321,\"package_bytes\":16,\"installer\":{\"title\":\"macOS Tahoe\",\"version\":\"26.7.4\"}}}\n";
        return 0;
    }
    namespace fs=std::filesystem;
    CHECK(wsm::runtime::initialize_child_processes());
    const auto root=fs::temp_directory_path()/("wsm-local-package-"+std::to_string(GetCurrentProcessId()));
    fs::create_directories(root/"cache/cargo/bin");fs::create_directories(root/"runtime/config");
    fs::copy_file(fs::absolute(argv[0]),root/"cache/cargo/bin/reims-util.exe",fs::copy_options::overwrite_existing);
    const auto package=root/"InstallAssistant.pkg";
    {std::ofstream f(package);f<<"1234567890123456";}
    wsm::runtime::Provisioner provisioner(root.string());std::string error;
    CHECK(provisioner.select_local_package(package.string(),error));
    auto plan=provisioner.plan();
    CHECK(plan.local_package&&!plan.reuse_installer&&plan.download_bytes==960530321);
    CHECK(plan.installer_problem.empty());
    {std::ofstream f(package,std::ios::app);f<<"changed";}
    plan=provisioner.plan();CHECK(!plan.local_package&&!plan.installer_problem.empty());
    {std::ofstream f(root/"runtime/config/installer-package.json");f<<"broken";}
    plan=provisioner.plan();CHECK(!plan.installer_problem.empty());
    fs::remove_all(root);
    std::cout<<"Local package selection, fragmented tool replies, missing files and corrupt metadata passed\n";
}
