#include <string>
#include <iostream>
#include <emscripten/bind.h>
#include "Clipper2/CPP/Clipper2Lib/include/clipper2/clipper.h"
#include "Clipper2/CPP/Clipper2Lib/include/clipper2/clipper.offset.h"

using namespace Clipper2Lib;
using namespace emscripten;

// JSON 解析函数 - 将 JSON 字符串转换为 Paths64
Paths64 JSONToPaths(const std::string& jsonStr) {
    Paths64 paths;
    
    size_t pos = 0;
    std::vector<int64_t> numbers;
    
    // 查找所有数字（包括浮点数）
    while (pos < jsonStr.length()) {
        // 跳过非数字字符
        while (pos < jsonStr.length() && !isdigit(jsonStr[pos]) && jsonStr[pos] != '-' && jsonStr[pos] != '.') {
            pos++;
        }
        
        if (pos >= jsonStr.length()) break;
        
        // 读取数字（包括小数点）
        size_t start = pos;
        bool hasDecimal = false;
        while (pos < jsonStr.length() && 
               (isdigit(jsonStr[pos]) || jsonStr[pos] == '-' || jsonStr[pos] == '.')) {
            if (jsonStr[pos] == '.') {
                if (hasDecimal) break; // 第二个小数点，停止
                hasDecimal = true;
            }
            pos++;
        }
        
        if (pos > start) {
            try {
                // 解析为浮点数，然后转换为整数
                double num = std::stod(jsonStr.substr(start, pos - start));
                int64_t intNum = static_cast<int64_t>(std::round(num));
                numbers.push_back(intNum);
            } catch (...) {
                // 忽略解析失败的数字
            }
        }
    }
    
    // 如果找到了足够的数字，创建路径
    if (numbers.size() >= 6) { // 至少3个点，每个点2个坐标
        Path64 path;
        for (size_t i = 0; i < numbers.size(); i += 2) {
            if (i + 1 < numbers.size()) {
                path.push_back(Point64(numbers[i], numbers[i + 1]));
            }
        }
        if (path.size() >= 3) { // 确保至少有3个点
            paths.push_back(path);
        }
    }
    
    return paths;
}

// 将 Paths64 转换为 JSON 字符串
std::string PathsToJSON(const Paths64& paths) {
    std::string result = "{\"paths\":[";
    
    for (size_t i = 0; i < paths.size(); i++) {
        if (i > 0) result += ",";
        result += "{\"points\":[";
        
        for (size_t j = 0; j < paths[i].size(); j++) {
            if (j > 0) result += ",";
            // 直接使用整数坐标
            int64_t x = paths[i][j].x;
            int64_t y = paths[i][j].y;
            result += "{\"x\":" + std::to_string(x) + 
                     ",\"y\":" + std::to_string(y) + "}";
        }
        
        result += "]}";
    }
    
    result += "]}";
    return result;
}

// 路径偏移函数
// delta: 偏移距离（可为正负）
// joinType: 连接类型 0=Square, 1=Round, 2=Miter, 3=Bevel
// endType: 端点类型 0=Polygon, 1=Joined, 2=Butt, 3=Square, 4=Round
// miterLimit: 斜接限制
// arcTolerance: 圆弧容差
std::string offsetPaths(const std::string& pathsJson,
                        double delta,
                        int joinType,
                        int endType,
                        double miterLimit,
                        double arcTolerance) {
    try {
        std::cout << "Offset input JSON: " << pathsJson << std::endl;
        std::cout << "Offset params: delta=" << delta << ", joinType=" << joinType 
                  << ", endType=" << endType << ", miterLimit=" << miterLimit 
                  << ", arcTolerance=" << arcTolerance << std::endl;
        
        Paths64 inputPaths = JSONToPaths(pathsJson);
        
        if (inputPaths.empty()) {
            std::cout << "No input paths found" << std::endl;
            return "{\"paths\":[]}";
        }
        
        std::cout << "Parsed " << inputPaths.size() << " paths" << std::endl;
        for (size_t i = 0; i < inputPaths.size(); i++) {
            std::cout << "Path " << i << " has " << inputPaths[i].size() << " points" << std::endl;
        }
        
        ClipperOffset co;
        
        // 设置参数
        co.MiterLimit(miterLimit);
        co.ArcTolerance(arcTolerance);
        
        // 转换枚举类型
        JoinType jt = static_cast<JoinType>(joinType);
        EndType et = static_cast<EndType>(endType);
        
        std::cout << "Adding paths to ClipperOffset..." << std::endl;
        
        // 添加路径
        co.AddPaths(inputPaths, jt, et);
        
        std::cout << "Executing offset with delta=" << delta << std::endl;
        
        // 执行偏移
        Paths64 solution;
        co.Execute(delta, solution);
        
        std::cout << "Offset result: " << solution.size() << " paths" << std::endl;
        
        std::string result = PathsToJSON(solution);
        std::cout << "Result JSON: " << result << std::endl;
        
        return result;
    } catch (const std::exception& e) {
        std::string error = "Path offset failed: " + std::string(e.what());
        std::cout << "Exception: " << error << std::endl;
        return "{\"error\":\"" + error + "\"}";
    } catch (...) {
        std::cout << "Unknown exception in offsetPaths" << std::endl;
        return "{\"error\":\"Unknown error in path offset\"}";
    }
}

// 测试函数
std::string testOffset() {
    try {
        // 创建一个简单的矩形路径进行测试
        Path64 rect;
        rect.push_back(Point64(0, 0));
        rect.push_back(Point64(100, 0));
        rect.push_back(Point64(100, 100));
        rect.push_back(Point64(0, 100));
        
        Paths64 paths;
        paths.push_back(rect);
        
        ClipperOffset co;
        co.MiterLimit(2.0);
        co.ArcTolerance(0.25);
        
        co.AddPaths(paths, JoinType::Round, EndType::Polygon);
        
        Paths64 solution;
        co.Execute(10.0, solution); // 外偏移10个单位
        
        return "{\"success\":true,\"message\":\"Clipper2 Offset test passed! Original: 4 points, Result: " + 
               std::to_string(solution.empty() ? 0 : solution[0].size()) + " points\"}";
    } catch (const std::exception& e) {
        return "{\"success\":false,\"error\":\"Clipper2 Offset test failed: " + std::string(e.what()) + "\"}";
    } catch (...) {
        return "{\"success\":false,\"error\":\"Unknown error in Clipper2 Offset test\"}";
    }
}

// 使用 embind 绑定函数
EMSCRIPTEN_BINDINGS(clipper2_offset_module) {
    function("testOffset", &testOffset);
    function("offsetPaths", &offsetPaths);
}
