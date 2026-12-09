cmake_minimum_required(VERSION 3.22.1)
project(ferrite_llama_jni LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

find_library(log-lib log)
find_library(android-lib android)

add_library(llama_jni SHARED
    llama_jni_bridge.cpp
)

# Android 15/16+ 16 KB memory page alignment invariant for arm64-v8a
target_link_options(llama_jni PRIVATE "-Wl,-z,max-page-size=16384")

if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/llama.cpp/CMakeLists.txt")
    set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
    set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
    set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
    set(LLAMA_BUILD_COMMON OFF CACHE BOOL "" FORCE)
    set(LLAMA_CURL OFF CACHE BOOL "" FORCE)
    set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
    set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)

    add_subdirectory(llama.cpp llama_build)

    target_compile_definitions(llama_jni PRIVATE HAVE_LLAMA_CPP=1)
    target_include_directories(llama_jni PRIVATE
        "${CMAKE_CURRENT_SOURCE_DIR}/llama.cpp/include"
        "${CMAKE_CURRENT_SOURCE_DIR}/llama.cpp/ggml/include"
    )
    target_link_libraries(llama_jni PRIVATE
        llama
        ggml
        ${log-lib}
        ${android-lib}
    )
else()
    message(WARNING "llama.cpp sources not found under app/src/main/cpp/llama.cpp — building stub bridge.")
    target_link_libraries(llama_jni PRIVATE
        ${log-lib}
        ${android-lib}
    )
endif()
