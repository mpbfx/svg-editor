/**
 * Vatti 算法适配器 - 单引擎核心
 * 
 * 基于 Clipper2/ClipperLib 实现高性能布尔运算
 * 支持实时模式和精确模式的参数调优
 */

import { 
  BooleanOperationType, 
  ProcessingMode, 
  VattiConfig, 
  Polygon, 
  Point,
  BooleanOperationError 
} from '../types';

// Clipper2 类型声明（简化版）
declare class Clipper {
  constructor();
  addPath(path: Point[], polyType: number, closed: boolean): void;
  execute(clipType: number, solution: Point[][], fillType?: number): boolean;
  clear(): void;
}

// 运算类型映射
const CLIP_TYPE_MAP: Record<BooleanOperationType, number> = {
  union: 0,        // ctUnion
  intersection: 1, // ctIntersection  
  difference: 2,   // ctDifference
  exclusion: 3     // ctXor
};

// 默认配置
const DEFAULT_CONFIGS: Record<ProcessingMode, VattiConfig> = {
  realtime: {
    mode: 'realtime',
    precision: 100,              // 实时模式：较低精度，快速计算
    strictlySimple: false,       // 允许自相交，减少计算
    preserveCollinear: false,    // 不保留共线点
    reverseSolution: false
  },
  precision: {
    mode: 'precision',
    precision: 1000,             // 精确模式：高精度
    strictlySimple: true,        // 严格简单多边形
    preserveCollinear: true,     // 保留共线点
    reverseSolution: false
  }
};

export class VattiAdapter {
  private clipper: Clipper | null = null;

  constructor() {
    this.initializeClipper();
  }

  /**
   * 执行布尔运算
   */
  async compute(
    polygonsA: Polygon[],
    polygonsB: Polygon[],
    operation: BooleanOperationType,
    mode: ProcessingMode = 'realtime'
  ): Promise<Polygon[]> {
    const config = DEFAULT_CONFIGS[mode];
    
    try {
      // 1. 初始化 Clipper
      if (!this.clipper) {
        throw new BooleanOperationError(
          'CLIPPER_INIT_FAILED',
          'Failed to initialize Clipper engine',
          operation,
          mode
        );
      }

      this.clipper.clear();

      // 2. 添加主体路径（Subject）
      for (const polygon of polygonsA) {
        this.addPolygonToClipper(polygon, 0, config); // 0 = ptSubject
      }

      // 3. 添加裁剪路径（Clip）
      for (const polygon of polygonsB) {
        this.addPolygonToClipper(polygon, 1, config); // 1 = ptClip
      }

      // 4. 执行运算
      const solution: Point[][] = [];
      const clipType = CLIP_TYPE_MAP[operation];
      const fillType = config.strictlySimple ? 1 : 0; // EvenOdd : NonZero

      const success = this.clipper.execute(clipType, solution, fillType);

      if (!success) {
        throw new BooleanOperationError(
          'COMPUTATION_FAILED',
          `Vatti computation failed for operation: ${operation}`,
          operation,
          mode
        );
      }

      // 5. 转换结果
      const resultPolygons = this.convertSolutionToPolygons(solution, config);

      // 6. 后处理优化
      return this.optimizeResult(resultPolygons, config);

    } catch (error) {
      if (error instanceof BooleanOperationError) {
        throw error;
      }
      
      throw new BooleanOperationError(
        'VATTI_ERROR',
        `Vatti adapter error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        operation,
        mode,
        error
      );
    }
  }

  /**
   * 批量运算优化
   */
  async computeBatch(
    operations: Array<{
      polygonsA: Polygon[];
      polygonsB: Polygon[];
      operation: BooleanOperationType;
      mode: ProcessingMode;
    }>
  ): Promise<Polygon[][]> {
    const results: Polygon[][] = [];
    
    for (const op of operations) {
      const result = await this.compute(
        op.polygonsA,
        op.polygonsB,
        op.operation,
        op.mode
      );
      results.push(result);
    }
    
    return results;
  }

  /**
   * 初始化 Clipper 引擎
   */
  private initializeClipper(): void {
    try {
      // 在真实环境中，这里会加载 Clipper2 WASM 或 JS 库
      // 目前使用模拟实现
      this.clipper = new MockClipper() as any;
    } catch (error) {
      console.error('Failed to initialize Clipper:', error);
      this.clipper = null;
    }
  }

  /**
   * 添加多边形到 Clipper
   */
  private addPolygonToClipper(
    polygon: Polygon,
    polyType: number,
    config: VattiConfig
  ): void {
    if (!this.clipper) return;

    // 主轮廓
    const scaledPoints = this.scalePoints(polygon.points, config.precision);
    this.clipper.addPath(scaledPoints, polyType, polygon.closed);

    // 孔洞
    if (polygon.holes) {
      for (const hole of polygon.holes) {
        const scaledHolePoints = this.scalePoints(hole.points, config.precision);
        this.clipper.addPath(scaledHolePoints, polyType, hole.closed);
      }
    }
  }

  /**
   * 缩放点坐标
   */
  private scalePoints(points: Point[], scale: number): Point[] {
    return points.map(point => ({
      x: Math.round(point.x * scale),
      y: Math.round(point.y * scale)
    }));
  }

  /**
   * 转换解决方案为多边形
   */
  private convertSolutionToPolygons(
    solution: Point[][],
    config: VattiConfig
  ): Polygon[] {
    return solution.map(path => ({
      points: this.unscalePoints(path, config.precision),
      closed: true
    }));
  }

  /**
   * 反缩放点坐标
   */
  private unscalePoints(points: Point[], scale: number): Point[] {
    return points.map(point => ({
      x: point.x / scale,
      y: point.y / scale
    }));
  }

  /**
   * 优化结果
   */
  private optimizeResult(polygons: Polygon[], config: VattiConfig): Polygon[] {
    if (config.mode === 'realtime') {
      // 实时模式：简化处理
      return polygons.filter(p => p.points.length > 2);
    } else {
      // 精确模式：完整优化
      return polygons
        .filter(p => p.points.length > 2)
        .map(p => this.simplifyPolygon(p, 0.1))
        .filter(p => this.calculateArea(p.points) > 1); // 过滤微小多边形
    }
  }

  /**
   * 简化多边形
   */
  private simplifyPolygon(polygon: Polygon, tolerance: number): Polygon {
    // Douglas-Peucker 算法简化
    const simplified = this.douglasPeucker(polygon.points, tolerance);
    return {
      ...polygon,
      points: simplified
    };
  }

  /**
   * Douglas-Peucker 算法
   */
  private douglasPeucker(points: Point[], tolerance: number): Point[] {
    if (points.length <= 2) return points;

    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    
    let maxDistance = 0;
    let maxIndex = 0;

    // 找到距离直线最远的点
    for (let i = 1; i < points.length - 1; i++) {
      const distance = this.pointToLineDistance(points[i], firstPoint, lastPoint);
      if (distance > maxDistance) {
        maxDistance = distance;
        maxIndex = i;
      }
    }

    // 如果最大距离大于容差，递归简化
    if (maxDistance > tolerance) {
      const leftPart = this.douglasPeucker(points.slice(0, maxIndex + 1), tolerance);
      const rightPart = this.douglasPeucker(points.slice(maxIndex), tolerance);
      
      // 合并结果（移除重复点）
      return [...leftPart.slice(0, -1), ...rightPart];
    } else {
      // 返回直线
      return [firstPoint, lastPoint];
    }
  }

  /**
   * 点到直线距离
   */
  private pointToLineDistance(point: Point, lineStart: Point, lineEnd: Point): number {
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
   * 计算多边形面积
   */
  private calculateArea(points: Point[]): number {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area) / 2;
  }
}

/**
 * Mock Clipper 实现（用于开发阶段）
 */
class MockClipper {
  private subjects: Point[][] = [];
  private clips: Point[][] = [];

  addPath(path: Point[], polyType: number, closed: boolean): void {
    if (polyType === 0) {
      this.subjects.push([...path]);
    } else {
      this.clips.push([...path]);
    }
  }

  execute(clipType: number, solution: Point[][]): boolean {
    // 简化的模拟实现
    try {
      if (this.subjects.length === 0) return false;
      
      // 返回第一个主体作为结果（实际应该是真正的布尔运算）
      solution.push(...this.subjects);
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    this.subjects = [];
    this.clips = [];
  }
}
