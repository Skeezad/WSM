#pragma once
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <vector>

namespace wsm::runtime {
struct DesktopDamage {
    int x = 0, y = 0, w = 0, h = 0;
    bool full = false;
    explicit operator bool() const { return w > 0 && h > 0; }
    uint64_t bytes() const { return static_cast<uint64_t>(w) * h * 4; }
};

// Keep an opaque BGRA desktop, updating only damage reported by VNC. Call with
// valid=false after a failed presentation, mode switch or framebuffer resize.
inline DesktopDamage update_desktop_pixels(std::vector<uint8_t>& pixels,
        const uint8_t* src, int width, int height, int bpp, bool valid,
        int x0, int y0, int x1, int y1) {
    if (!src || width <= 0 || height <= 0 || (bpp != 3 && bpp != 4)) return {};
    const size_t size = static_cast<size_t>(width) * height * 4;
    const bool full = !valid || bpp == 3 || pixels.size() != size;
    if (full) { x0 = y0 = 0; x1 = width; y1 = height; }
    else {
        x0 = std::clamp(x0, 0, width); x1 = std::clamp(x1, 0, width);
        y0 = std::clamp(y0, 0, height); y1 = std::clamp(y1, 0, height);
    }
    if (x1 <= x0 || y1 <= y0) return {};
    pixels.resize(size);
    for (int y = y0; y < y1; ++y) {
        auto* dst = pixels.data() + (static_cast<size_t>(y) * width + x0) * 4;
        const auto* row = src + (static_cast<size_t>(y) * width + x0) * bpp;
        if (bpp == 4) {
            for (int x = x0; x < x1; ++x, dst += 4, row += 4) {
                uint32_t pixel;
                std::memcpy(&pixel, row, 4);
                pixel |= 0xff000000u; // VNC's unused byte is not necessarily opaque.
                std::memcpy(dst, &pixel, 4);
            }
        } else {
            for (int x = x0; x < x1; ++x, dst += 4, row += 3) {
                dst[0] = row[2]; dst[1] = row[1]; dst[2] = row[0]; dst[3] = 255;
            }
        }
    }
    return {x0, y0, x1 - x0, y1 - y0, full};
}
}
