add_executable(wsm_core_tests wsm_core_tests.cpp)
target_link_libraries(wsm_core_tests PRIVATE
    wsm-core
    wsm-compositor
    wsm-services
    wsm-appman
)
add_test(NAME wsm_core_tests COMMAND wsm_core_tests)

add_executable(wsm_app_sync_tests wsm_app_sync_tests.cpp ../src/wsm-runtime/src/runtime_password.cpp)
target_link_libraries(wsm_app_sync_tests PRIVATE wsm-appman)
target_compile_definitions(wsm_app_sync_tests PRIVATE WSM_TEST_FIXTURE_DIR="${CMAKE_CURRENT_SOURCE_DIR}/fixtures/setup_assistant")
add_test(NAME wsm_app_sync_tests COMMAND wsm_app_sync_tests)

add_executable(wsm_qmp_input_tests wsm_qmp_input_tests.cpp)
add_executable(wsm_child_process_tests wsm_child_process_tests.cpp)
target_link_libraries(wsm_child_process_tests PRIVATE wsm-appman)
add_test(NAME wsm_child_process_tests COMMAND wsm_child_process_tests)
target_link_libraries(wsm_qmp_input_tests PRIVATE wsm-core)
add_test(NAME wsm_qmp_input_tests COMMAND wsm_qmp_input_tests)

add_executable(wsm_fullscreen_tests wsm_fullscreen_tests.cpp)
target_link_libraries(wsm_fullscreen_tests PRIVATE wsm-compositor)
add_test(NAME wsm_fullscreen_tests COMMAND wsm_fullscreen_tests)
add_test(NAME wsm_hidden_launch_tests COMMAND wsm_fullscreen_tests --hidden-launch-parent)

add_executable(wsm_qmp_inheritance_tests wsm_qmp_inheritance_tests.cpp)
target_link_libraries(wsm_qmp_inheritance_tests PRIVATE wsm-core)
add_test(NAME wsm_qmp_inheritance_tests COMMAND wsm_qmp_inheritance_tests)

add_executable(wsm_runtime_storage_tests wsm_runtime_storage_tests.cpp)
target_link_libraries(wsm_runtime_storage_tests PRIVATE wsm-appman)
add_test(NAME wsm_runtime_storage_tests COMMAND wsm_runtime_storage_tests)

add_executable(wsm_macos27_tests wsm_macos27_tests.cpp)
target_include_directories(wsm_macos27_tests PRIVATE ../src/wsm-runtime/include)
add_test(NAME wsm_macos27_tests COMMAND wsm_macos27_tests)

find_program(WSM_TEST_BASH NAMES bash PATHS "${PROJECT_SOURCE_DIR}/toolchains/msys64/usr/bin" NO_DEFAULT_PATH)
if(WSM_TEST_BASH)
    add_executable(wsm_recovery_script_tests wsm_recovery_script_tests.cpp)
    target_link_libraries(wsm_recovery_script_tests PRIVATE wsm-appman)
    add_test(NAME wsm_recovery_script_tests COMMAND wsm_recovery_script_tests "${WSM_TEST_BASH}")
    add_test(NAME wsm_stage_installer_tests COMMAND "${WSM_TEST_BASH}"
        "${CMAKE_CURRENT_SOURCE_DIR}/wsm-stage-installer-tests.sh"
        "${PROJECT_SOURCE_DIR}/src/wsm-guest/provision/wsm-stage-installer.sh")
endif()

add_executable(wsm_graphics_fallback_tests wsm_graphics_fallback_tests.cpp)
target_include_directories(wsm_graphics_fallback_tests PRIVATE ../src/wsm-runtime/include)
add_test(NAME wsm_graphics_fallback_tests COMMAND wsm_graphics_fallback_tests)

add_executable(wsm_host_timezone_tests wsm_host_timezone_tests.cpp)
target_include_directories(wsm_host_timezone_tests PRIVATE ../src/wsm-runtime/include)
add_test(NAME wsm_host_timezone_tests COMMAND wsm_host_timezone_tests)

add_executable(wsm_webdav_tests wsm_webdav_tests.cpp)
target_link_libraries(wsm_webdav_tests PRIVATE wsm-appman ws2_32)
add_test(NAME wsm_webdav_tests COMMAND wsm_webdav_tests)
add_executable(wsm_desktop_tests wsm_desktop_tests.cpp)
target_link_libraries(wsm_desktop_tests PRIVATE wsm-appman)
add_test(NAME wsm_desktop_tests COMMAND wsm_desktop_tests)
set_tests_properties(wsm_desktop_tests PROPERTIES TIMEOUT 30)
add_executable(wsm_desktop_pixels_tests wsm_desktop_pixels_tests.cpp)
target_include_directories(wsm_desktop_pixels_tests PRIVATE ../src/wsm-runtime/include)
add_test(NAME wsm_desktop_pixels_tests COMMAND wsm_desktop_pixels_tests)
add_executable(wsm_vnc_activity_tests wsm_vnc_activity_tests.cpp)
target_link_libraries(wsm_vnc_activity_tests PRIVATE wsm-appman ws2_32)
add_test(NAME wsm_vnc_activity_tests COMMAND wsm_vnc_activity_tests)
add_executable(wsm_local_package_tests wsm_local_package_tests.cpp)
target_link_libraries(wsm_local_package_tests PRIVATE wsm-appman)
add_test(NAME wsm_local_package_tests COMMAND wsm_local_package_tests)
add_executable(wsm_launch_pipeline_tests wsm_launch_pipeline_tests.cpp)
target_link_libraries(wsm_launch_pipeline_tests PRIVATE wsm-appman)
add_test(NAME wsm_launch_pipeline_tests COMMAND wsm_launch_pipeline_tests)
set_tests_properties(wsm_launch_pipeline_tests PROPERTIES TIMEOUT 30)
add_executable(wsm_recovery_language_tests wsm_recovery_language_tests.cpp)
target_link_libraries(wsm_recovery_language_tests PRIVATE wsm-appman)
target_compile_definitions(wsm_recovery_language_tests PRIVATE WSM_TEST_FIXTURE_DIR="${CMAKE_CURRENT_SOURCE_DIR}/fixtures/setup_assistant")
add_test(NAME wsm_recovery_language_tests COMMAND wsm_recovery_language_tests)

add_executable(wsm_updater_tests wsm_updater_tests.cpp)
target_link_libraries(wsm_updater_tests PRIVATE wsm-appman)
add_test(NAME wsm_updater_tests COMMAND wsm_updater_tests)
