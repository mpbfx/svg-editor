#include <string>
#include <iostream>
#include <emscripten/bind.h>
#include "Clipper2/CPP/Clipper2Lib/include/clipper2/clipper.h"

using namespace Clipper2Lib;
using namespace emscripten;

// 简单的 JSON 解析函数 - 只处理矩形
bool parseRectFromJSON(const std::string& jsonStr, Path64& path) {
    // 更简单的解析方法，直接查找数字
    path.clear();
    
    size_t pos = 0;
    std::vector<int64_t> numbers;
    
    // 查找所有数字
    while (pos < jsonStr.length()) {
        // 跳过非数字字符
        while (pos < jsonStr.length() && !isdigit(jsonStr[pos]) && jsonStr[pos] != '-') {
            pos++;
        }
        
        if (pos >= jsonStr.length()) break;
        
        // 读取数字
        size_t start = pos;
        while (pos < jsonStr.length() && (isdigit(jsonStr[pos]) || jsonStr[pos] == '-')) {
            pos++;
        }
        
        if (pos > start) {
            try {
                // 先尝试解析为浮点数，然后转换为整数
                double num = std::stod(jsonStr.substr(start, pos - start));
                int64_t scaledNum = static_cast<int64_t>(num * 1000); // 缩放1000倍
                numbers.push_back(scaledNum);
            } catch (...) {
                // 忽略解析失败的数字
            }
        }
    }
    
    // 如果找到了足够的数字，创建路径
    if (numbers.size() >= 8) { // 至少4个点，每个点2个坐标
        for (size_t i = 0; i < numbers.size(); i += 2) {
            if (i + 1 < numbers.size()) {
                path.push_back(Point64(numbers[i], numbers[i + 1]));
            }
        }
        return true;
    }
    
    return false;
}

// 将 Paths64 转换为 JSON 字符串
std::string pathsToJSON(const Paths64& paths) {
    std::string result = "{\"paths\":[";
    
    for (size_t i = 0; i < paths.size(); i++) {
        if (i > 0) result += ",";
        result += "{\"points\":[";
        
        for (size_t j = 0; j < paths[i].size(); j++) {
            if (j > 0) result += ",";
            // 验证坐标值是否合理，如果太大则返回错误
            if (paths[i][j].x > 1000000 || paths[i][j].y > 1000000 || 
                paths[i][j].x < -1000000 || paths[i][j].y < -1000000) {
                return "{\"error\":\"Invalid coordinates detected\"}";
            }
            // 将整数坐标转换回浮点数（除以1000）
            double x = static_cast<double>(paths[i][j].x) / 1000.0;
            double y = static_cast<double>(paths[i][j].y) / 1000.0;
            result += "{\"x\":" + std::to_string(x) + 
                     ",\"y\":" + std::to_string(y) + "}";
        }
        
        result += "]}";
    }
    
    result += "]}";
    return result;
}

// 使用 embind 的函数
std::string booleanOpJSON(const std::string& jsonA, const std::string& jsonB, int op, int fillRule) {
    try {
        // 解析输入
        Path64 pathA, pathB;
        if (!parseRectFromJSON(jsonA, pathA) || !parseRectFromJSON(jsonB, pathB)) {
            return "{\"error\":\"Failed to parse input JSON\"}";
        }
        
        // 创建 Paths64
        Paths64 pathsA, pathsB;
        pathsA.push_back(pathA);
        pathsB.push_back(pathB);
        
        // 转换操作类型
        ClipType clipType;
        switch (op) {
            case 0: clipType = ClipType::Union; break;
            case 1: clipType = ClipType::Intersection; break;
            case 2: clipType = ClipType::Difference; break;
            case 3: clipType = ClipType::Xor; break;
            default: clipType = ClipType::Union;
        }
        
        // 转换填充规则
        FillRule fillRuleEnum = (fillRule == 0) ? FillRule::EvenOdd : FillRule::NonZero;
        
        // 执行布尔运算
        Paths64 result = BooleanOp(clipType, fillRuleEnum, pathsA, pathsB);
        
        // 转换为 JSON
        return pathsToJSON(result);
        
    } catch (const std::exception& e) {
        return "{\"error\":\"Boolean operation failed\"}";
    }
}

std::string testClipper2() {
    // 测试 Clipper2 基本类型是否可用
    try {
        Point64 p1(10, 20);
        Point64 p2(30, 40);
        
        Path64 path;
        path.push_back(p1);
        path.push_back(p2);
        
        Paths64 paths;
        paths.push_back(path);
        
        return "{\"success\":true,\"message\":\"Clipper2 types work! Points: (10,20), (30,40)\"}";
    } catch (const std::exception& e) {
        return "{\"success\":false,\"error\":\"Clipper2 test failed\"}";
    }
}

// 使用 embind 绑定函数
EMSCRIPTEN_BINDINGS(clipper2_module) {
    function("testClipper2", &testClipper2);
    function("booleanOpJSON", &booleanOpJSON);
}
