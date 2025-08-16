/**
 * 结果后处理模块 - 拓扑修复 & 路径重建
 * 
 * 功能：
 * 1. 拓扑体检与修复
 * 2. 多边形简化
 * 3. 路径重建与优化
 * 4. 质量验证
 */

import { 
  Polygon, 
  PathSegment, 
  ProcessingMode, 
  PostprocessConfig, 
  Point,
  BooleanResult,
  BooleanOperationType 
} from './types';

// 默认后处理配置
const DEFAULT_CONFIGS: Record<ProcessingMode, PostprocessConfig> = {
  realtime: {
    mode: 'realtime',
    simplificationLevel: 2.0,    // 实时模式：较强简化
    topologyRepair: false,       // 跳过拓扑修复节省时间
    pathOptimization: false      // 跳过路径优化
  },
  precision: {
    mode: 'precision',
    simplificationLevel: 0.5,    // 精确模式：轻度简化
    topologyRepair: true,        // 完整拓扑修复
    pathOptimization: true       // 完整路径优化
  }
};

/**
 * 后处理布尔运算结果
 */
export async function postprocessResult(
  polygons: Polygon[],
  mode: ProcessingMode = 'precision'
): Promise<BooleanResult> {
  const config = DEFAULT_CONFIGS[mode];
  const startTime = performance.now();
  
  try {
    // 1. 输入验证
    if (!polygons || polygons.length === 0) {
      return createEmptyResult(mode, startTime);
    }

    // 2. 拓扑体检与修复
    let processedPolygons = polygons;
    if (config.topologyRepair) {
      processedPolygons = await repairTopology(processedPolygons);
    }

    // 3. 多边形简化
    if (config.simplificationLevel > 0) {
      processedPolygons = simplifyPolygons(processedPolygons, config);
    }

    // 4. 路径重建
    const pathSegments = convertPolygonsToPath(processedPolygons, config);

    // 5. 路径优化
    let optimizedPaths = pathSegments;
    if (config.pathOptimization) {
      optimizedPaths = optimizePaths(pathSegments);
    }

    // 6. 质量验证
    const quality = validateResult(processedPolygons, optimizedPaths);

    const processingTime = performance.now() - startTime;

    return {
      success: true,
      paths: optimizedPaths,
      polygons: processedPolygons,
      metadata: {
        operation: 'unknown' as BooleanOperationType, // 由调用方设置
        mode,
        inputComplexity: polygons.length,
        outputComplexity: processedPolygons.length,
        processingTime,
        engineUsed: 'vatti',
        cacheHit: false
      }
    };

  } catch (error) {
    return {
      success: false,
      paths: [],
      polygons: [],
      metadata: {
        operation: 'unknown' as BooleanOperationType,
        mode,
        inputComplexity: polygons.length,
        outputComplexity: 0,
        processingTime: performance.now() - startTime,
        engineUsed: 'vatti',
        cacheHit: false
      },
      error: {
        code: 'POSTPROCESS_ERROR',
        message: error instanceof Error ? error.message : 'Unknown postprocessing error',
        details: error
      }
    };
  }
}

/**
 * 创建空结果
 */
function createEmptyResult(mode: ProcessingMode, startTime: number): BooleanResult {
  return {
    success: true,
    paths: [],
    polygons: [],
    metadata: {
      operation: 'unknown' as BooleanOperationType,
      mode,
      inputComplexity: 0,
      outputComplexity: 0,
      processingTime: performance.now() - startTime,
      engineUsed: 'vatti',
      cacheHit: false
    }
  };
}

/**
 * 拓扑修复
 */
async function repairTopology(polygons: Polygon[]): Promise<Polygon[]> {
  const repaired: Polygon[] = [];
  
  for (const polygon of polygons) {
    // 1. 移除重复点
    const deduplicated = removeDuplicatePoints(polygon);
    
    // 2. 修复自相交
    const selfIntersectionFixed = fixSelfIntersections(deduplicated);
    
    // 3. 确保正确的环绕方向
    const orientationFixed = fixOrientation(selfIntersectionFixed);
    
    // 4. 验证多边形有效性
    if (isValidPolygon(orientationFixed)) {
      repaired.push(orientationFixed);
    }
  }
  
  return repaired;
}

/**
 * 移除重复点
 */
function removeDuplicatePoints(polygon: Polygon): Polygon {
  const uniquePoints: Point[] = [];
  const tolerance = 0.001;
  
  for (const point of polygon.points) {
    const isDuplicate = uniquePoints.some(existing => 
      Math.abs(existing.x - point.x) < tolerance && 
      Math.abs(existing.y - point.y) < tolerance
    );
    
    if (!isDuplicate) {
      uniquePoints.push(point);
    }
  }
  
  return {
    ...polygon,
    points: uniquePoints
  };
}

/**
 * 修复自相交
 */
function fixSelfIntersections(polygon: Polygon): Polygon {
  // 简化实现：检测并移除造成自相交的点
  const points = polygon.points;
  if (points.length < 4) return polygon;
  
  const cleanPoints: Point[] = [];
  
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const afterNext = points[(i + 2) % points.length];
    
    // 检查是否形成尖锐转折（可能的自相交）
    if (afterNext && !isSharpTurn(current, next, afterNext)) {
      cleanPoints.push(current);
    }
  }
  
  return {
    ...polygon,
    points: cleanPoints.length >= 3 ? cleanPoints : points
  };
}

/**
 * 检查是否为尖锐转折
 */
function isSharpTurn(p1: Point, p2: Point, p3: Point): boolean {
  const v1 = { x: p2.x - p1.x, y: p2.y - p1.y };
  const v2 = { x: p3.x - p2.x, y: p3.y - p2.y };
  
  const dot = v1.x * v2.x + v1.y * v2.y;
  const len1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
  const len2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);
  
  if (len1 === 0 || len2 === 0) return true;
  
  const angle = Math.acos(Math.max(-1, Math.min(1, dot / (len1 * len2))));
  return angle < Math.PI / 6; // 30度以下认为是尖锐转折
}

/**
 * 修复环绕方向
 */
function fixOrientation(polygon: Polygon): Polygon {
  if (polygon.points.length < 3) return polygon;
  
  const area = calculateSignedArea(polygon.points);
  
  // 外轮廓应该是逆时针（正面积），孔洞应该是顺时针（负面积）
  const shouldBeCounterClockwise = !polygon.holes || polygon.holes.length === 0;
  
  if ((area > 0) !== shouldBeCounterClockwise) {
    return {
      ...polygon,
      points: [...polygon.points].reverse()
    };
  }
  
  return polygon;
}

/**
 * 计算有向面积
 */
function calculateSignedArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += (points[j].x - points[i].x) * (points[j].y + points[i].y);
  }
  return area / 2;
}

/**
 * 验证多边形有效性
 */
function isValidPolygon(polygon: Polygon): boolean {
  // 至少需要3个点
  if (polygon.points.length < 3) return false;
  
  // 面积不能为0
  const area = Math.abs(calculateSignedArea(polygon.points));
  if (area < 0.001) return false;
  
  return true;
}

/**
 * 简化多边形
 */
function simplifyPolygons(polygons: Polygon[], config: PostprocessConfig): Polygon[] {
  return polygons.map(polygon => simplifyPolygon(polygon, config.simplificationLevel));
}

/**
 * 简化单个多边形
 */
function simplifyPolygon(polygon: Polygon, tolerance: number): Polygon {
  if (polygon.points.length <= 3) return polygon;
  
  const simplified = douglasPeucker(polygon.points, tolerance);
  
  return {
    ...polygon,
    points: simplified.length >= 3 ? simplified : polygon.points,
    holes: polygon.holes?.map(hole => ({
      ...hole,
      points: douglasPeucker(hole.points, tolerance)
    }))
  };
}

/**
 * Douglas-Peucker 简化算法
 */
function douglasPeucker(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  
  const first = points[0];
  const last = points[points.length - 1];
  
  let maxDistance = 0;
  let maxIndex = 0;
  
  for (let i = 1; i < points.length - 1; i++) {
    const distance = pointToLineDistance(points[i], first, last);
    if (distance > maxDistance) {
      maxDistance = distance;
      maxIndex = i;
    }
  }
  
  if (maxDistance > tolerance) {
    const left = douglasPeucker(points.slice(0, maxIndex + 1), tolerance);
    const right = douglasPeucker(points.slice(maxIndex), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  
  return [first, last];
}

/**
 * 点到直线距离
 */
function pointToLineDistance(point: Point, lineStart: Point, lineEnd: Point): number {
  const A = lineEnd.x - lineStart.x;
  const B = lineEnd.y - lineStart.y;
  const C = lineStart.x - point.x;
  const D = lineStart.y - point.y;
  
  const dot = A * C + B * D;
  const lenSq = A * A + B * B;
  
  if (lenSq === 0) return Math.sqrt(C * C + D * D);
  
  const param = dot / lenSq;
  let xx: number, yy: number;
  
  if (param < 0) {
    xx = lineStart.x;
    yy = lineStart.y;
  } else if (param > 1) {
    xx = lineEnd.x;
    yy = lineEnd.y;
  } else {
    xx = lineStart.x + param * A;
    yy = lineStart.y + param * B;
  }
  
  const dx = point.x - xx;
  const dy = point.y - yy;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * 转换多边形为路径
 */
function convertPolygonsToPath(polygons: Polygon[], config: PostprocessConfig): PathSegment[] {
  const segments: PathSegment[] = [];
  
  for (const polygon of polygons) {
    if (polygon.points.length === 0) continue;
    
    // 移动到起点
    segments.push({
      type: 'M',
      points: [polygon.points[0].x, polygon.points[0].y]
    });
    
    // 添加线段
    for (let i = 1; i < polygon.points.length; i++) {
      segments.push({
        type: 'L',
        points: [polygon.points[i].x, polygon.points[i].y]
      });
    }
    
    // 闭合路径
    if (polygon.closed) {
      segments.push({
        type: 'Z',
        points: []
      });
    }
    
    // 处理孔洞
    if (polygon.holes) {
      for (const hole of polygon.holes) {
        if (hole.points.length === 0) continue;
        
        segments.push({
          type: 'M',
          points: [hole.points[0].x, hole.points[0].y]
        });
        
        for (let i = 1; i < hole.points.length; i++) {
          segments.push({
            type: 'L',
            points: [hole.points[i].x, hole.points[i].y]
          });
        }
        
        if (hole.closed) {
          segments.push({
            type: 'Z',
            points: []
          });
        }
      }
    }
  }
  
  return segments;
}

/**
 * 优化路径
 */
function optimizePaths(paths: PathSegment[]): PathSegment[] {
  // 1. 合并连续的直线段
  const merged = mergeConsecutiveLines(paths);
  
  // 2. 移除冗余点
  const cleaned = removeRedundantPoints(merged);
  
  return cleaned;
}

/**
 * 合并连续直线段
 */
function mergeConsecutiveLines(paths: PathSegment[]): PathSegment[] {
  const optimized: PathSegment[] = [];
  
  for (let i = 0; i < paths.length; i++) {
    const current = paths[i];
    
    if (current.type === 'L' && optimized.length > 0) {
      const previous = optimized[optimized.length - 1];
      
      // 检查是否可以合并为一条直线
      if (previous.type === 'L' && canMergeLines(previous, current, optimized)) {
        // 更新上一个点的终点
        previous.points = [...current.points];
        continue;
      }
    }
    
    optimized.push({ ...current });
  }
  
  return optimized;
}

/**
 * 检查是否可以合并直线
 */
function canMergeLines(
  line1: PathSegment, 
  line2: PathSegment, 
  previousSegments: PathSegment[]
): boolean {
  // 获取三个点来检查共线性
  if (previousSegments.length < 2) return false;
  
  const prevSeg = previousSegments[previousSegments.length - 2];
  if (prevSeg.type !== 'L' && prevSeg.type !== 'M') return false;
  
  const p1 = { x: prevSeg.points[0], y: prevSeg.points[1] };
  const p2 = { x: line1.points[0], y: line1.points[1] };
  const p3 = { x: line2.points[0], y: line2.points[1] };
  
  // 检查三点是否共线
  const cross = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
  return Math.abs(cross) < 0.001;
}

/**
 * 移除冗余点
 */
function removeRedundantPoints(paths: PathSegment[]): PathSegment[] {
  const filtered: PathSegment[] = [];
  
  for (let i = 0; i < paths.length; i++) {
    const current = paths[i];
    
    // 检查是否为零长度段
    if (current.type === 'L' && filtered.length > 0) {
      const previous = filtered[filtered.length - 1];
      if (previous.type === 'L' || previous.type === 'M') {
        const distance = Math.sqrt(
          Math.pow(current.points[0] - previous.points[0], 2) +
          Math.pow(current.points[1] - previous.points[1], 2)
        );
        
        if (distance < 0.001) {
          continue; // 跳过零长度段
        }
      }
    }
    
    filtered.push(current);
  }
  
  return filtered;
}

/**
 * 验证结果质量
 */
function validateResult(polygons: Polygon[], paths: PathSegment[]): {
  isValid: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  
  // 检查多边形数量与路径段的一致性
  const polygonCount = polygons.length;
  const pathCount = paths.filter(p => p.type === 'M').length;
  
  if (polygonCount !== pathCount) {
    issues.push(`Polygon count (${polygonCount}) doesn't match path count (${pathCount})`);
  }
  
  // 检查每个多边形的有效性
  for (let i = 0; i < polygons.length; i++) {
    const polygon = polygons[i];
    
    if (polygon.points.length < 3) {
      issues.push(`Polygon ${i} has insufficient points (${polygon.points.length})`);
    }
    
    const area = Math.abs(calculateSignedArea(polygon.points));
    if (area < 0.001) {
      issues.push(`Polygon ${i} has near-zero area (${area})`);
    }
  }
  
  return {
    isValid: issues.length === 0,
    issues
  };
}
