/**
 * Konva 集成桥接模块 - 画布交互
 * 
 * 功能：
 * 1. Konva Shape ↔ PathSegment 转换
 * 2. 实时预览渲染
 * 3. 结果应用到画布
 * 4. 变换矩阵处理
 */

import Konva from 'konva';
import { PathSegment, KonvaShapeData, BooleanResult, Point } from '../algorithms/types';

export class KonvaBridge {
  private layer: Konva.Layer;
  private previewGroup: Konva.Group;

  constructor(layer: Konva.Layer) {
    this.layer = layer;
    this.previewGroup = new Konva.Group({
      name: 'boolean-preview',
      listening: false
    });
    this.layer.add(this.previewGroup);
  }

  /**
   * 从 Konva Shape 提取路径数据
   */
  extractPathFromShape(shape: Konva.Shape): PathSegment[] {
    const shapeData = this.extractShapeData(shape);
    return this.convertShapeToPath(shapeData);
  }

  /**
   * 提取形状数据
   */
  extractShapeData(shape: Konva.Shape): KonvaShapeData {
    const bounds = shape.getClientRect();
    const transform = shape.getAbsoluteTransform();
    
    return {
      id: shape.id() || shape._id.toString(),
      type: this.getShapeType(shape),
      pathData: this.getPathData(shape),
      bounds,
      transform: {
        x: transform.m[4],
        y: transform.m[5],
        scaleX: transform.m[0],
        scaleY: transform.m[3],
        rotation: this.getRotationFromMatrix(transform),
        skewX: 0, // Konva 不直接支持，需要从矩阵计算
        skewY: 0
      }
    };
  }

  /**
   * 将形状转换为路径段
   */
  convertShapeToPath(shapeData: KonvaShapeData): PathSegment[] {
    switch (shapeData.type) {
      case 'path':
        return this.parsePathData(shapeData.pathData || '');
        
      case 'rect':
        return this.createRectPath(shapeData.bounds);
        
      case 'circle':
        return this.createCirclePath(shapeData.bounds);
        
      case 'ellipse':
        return this.createEllipsePath(shapeData.bounds);
        
      case 'polygon':
        return this.parsePathData(shapeData.pathData || '');
        
      default:
        throw new Error(`Unsupported shape type: ${shapeData.type}`);
    }
  }

  /**
   * 解析 SVG 路径数据
   */
  parsePathData(pathData: string): PathSegment[] {
    const segments: PathSegment[] = [];
    const commands = pathData.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) || [];
    
    for (const command of commands) {
      const type = command[0].toUpperCase();
      const coords = command.slice(1).trim().split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
      
      switch (type) {
        case 'M':
          segments.push({ type: 'M', points: coords.slice(0, 2) });
          break;
        case 'L':
          segments.push({ type: 'L', points: coords.slice(0, 2) });
          break;
        case 'Q':
          segments.push({ type: 'Q', points: coords.slice(0, 4) });
          break;
        case 'C':
          segments.push({ type: 'C', points: coords.slice(0, 6) });
          break;
        case 'Z':
          segments.push({ type: 'Z', points: [] });
          break;
      }
    }
    
    return segments;
  }

  /**
   * 创建矩形路径
   */
  createRectPath(bounds: { x: number; y: number; width: number; height: number }): PathSegment[] {
    const { x, y, width, height } = bounds;
    return [
      { type: 'M', points: [x, y] },
      { type: 'L', points: [x + width, y] },
      { type: 'L', points: [x + width, y + height] },
      { type: 'L', points: [x, y + height] },
      { type: 'Z', points: [] }
    ];
  }

  /**
   * 创建圆形路径（近似贝塞尔曲线）
   */
  createCirclePath(bounds: { x: number; y: number; width: number; height: number }): PathSegment[] {
    const { x, y, width, height } = bounds;
    const rx = width / 2;
    const ry = height / 2;
    const cx = x + rx;
    const cy = y + ry;
    
    // 使用4个贝塞尔曲线近似圆形
    const kappa = 0.5522848; // 魔数：4/3 * (sqrt(2) - 1)
    const ox = rx * kappa;
    const oy = ry * kappa;
    
    return [
      { type: 'M', points: [cx - rx, cy] },
      { type: 'C', points: [cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry] },
      { type: 'C', points: [cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy] },
      { type: 'C', points: [cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry] },
      { type: 'C', points: [cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy] },
      { type: 'Z', points: [] }
    ];
  }

  /**
   * 创建椭圆路径
   */
  createEllipsePath(bounds: { x: number; y: number; width: number; height: number }): PathSegment[] {
    // 与圆形路径相同，rx 和 ry 不同即可
    return this.createCirclePath(bounds);
  }

  /**
   * 渲染预览结果
   */
  renderPreview(result: BooleanResult, style: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    opacity?: number;
  } = {}): void {
    // 清除之前的预览
    this.clearPreview();
    
    if (!result.success || result.paths.length === 0) {
      return;
    }

    // 转换路径为 SVG 路径字符串
    const pathString = this.convertPathsToSVG(result.paths);
    
    // 创建预览形状
    const previewShape = new Konva.Path({
      data: pathString,
      fill: style.fill || 'rgba(0, 150, 255, 0.3)',
      stroke: style.stroke || '#0096ff',
      strokeWidth: style.strokeWidth || 2,
      opacity: style.opacity || 0.8,
      listening: false
    });
    
    this.previewGroup.add(previewShape);
    this.layer.batchDraw();
  }

  /**
   * 应用结果到画布
   */
  applyResult(result: BooleanResult, targetShapes: Konva.Shape[]): Konva.Shape[] {
    if (!result.success) {
      throw new Error('Cannot apply failed boolean operation result');
    }

    const newShapes: Konva.Shape[] = [];
    
    // 移除原始形状
    targetShapes.forEach(shape => shape.destroy());
    
    // 创建新形状
    for (const pathSegments of this.groupPathsByShape(result.paths)) {
      const pathString = this.convertPathsToSVG(pathSegments);
      
      const newShape = new Konva.Path({
        data: pathString,
        fill: 'transparent',
        stroke: '#333',
        strokeWidth: 2
      });
      
      this.layer.add(newShape);
      newShapes.push(newShape);
    }
    
    this.clearPreview();
    this.layer.batchDraw();
    
    return newShapes;
  }

  /**
   * 清除预览
   */
  clearPreview(): void {
    this.previewGroup.destroyChildren();
    this.layer.batchDraw();
  }

  /**
   * 转换路径为 SVG 字符串
   */
  convertPathsToSVG(paths: PathSegment[]): string {
    return paths.map(segment => {
      switch (segment.type) {
        case 'M':
          return `M ${segment.points[0]} ${segment.points[1]}`;
        case 'L':
          return `L ${segment.points[0]} ${segment.points[1]}`;
        case 'Q':
          return `Q ${segment.points[0]} ${segment.points[1]} ${segment.points[2]} ${segment.points[3]}`;
        case 'C':
          return `C ${segment.points[0]} ${segment.points[1]} ${segment.points[2]} ${segment.points[3]} ${segment.points[4]} ${segment.points[5]}`;
        case 'Z':
          return 'Z';
        default:
          return '';
      }
    }).join(' ');
  }

  /**
   * 获取形状类型
   */
  private getShapeType(shape: Konva.Shape): KonvaShapeData['type'] {
    if (shape instanceof Konva.Path) return 'path';
    if (shape instanceof Konva.Rect) return 'rect';
    if (shape instanceof Konva.Circle) return 'circle';
    if (shape instanceof Konva.Ellipse) return 'ellipse';
    if (shape instanceof Konva.RegularPolygon) return 'polygon';
    return 'path'; // 默认
  }

  /**
   * 获取路径数据
   */
  private getPathData(shape: Konva.Shape): string | undefined {
    if (shape instanceof Konva.Path) {
      return shape.data();
    }
    // 其他形状类型在 convertShapeToPath 中处理
    return undefined;
  }

  /**
   * 从变换矩阵获取旋转角度
   */
  private getRotationFromMatrix(transform: Konva.Transform): number {
    const matrix = transform.m;
    return Math.atan2(matrix[1], matrix[0]);
  }

  /**
   * 将路径按形状分组
   */
  private groupPathsByShape(paths: PathSegment[]): PathSegment[][] {
    const groups: PathSegment[][] = [];
    let currentGroup: PathSegment[] = [];
    
    for (const path of paths) {
      if (path.type === 'M' && currentGroup.length > 0) {
        groups.push(currentGroup);
        currentGroup = [path];
      } else {
        currentGroup.push(path);
      }
    }
    
    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }
    
    return groups;
  }

  /**
   * 获取预览组件
   */
  getPreviewGroup(): Konva.Group {
    return this.previewGroup;
  }

  /**
   * 销毁桥接器
   */
  destroy(): void {
    this.previewGroup.destroy();
  }
}
