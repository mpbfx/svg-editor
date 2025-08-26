import paper from 'paper';
import { SvgPath } from '@/types';
import * as ClipperLib from 'clipper-lib';

// 精度缩放因子，用于将浮点坐标转为整数以提高 Clipper 运算的稳定性
export const SCALING_FACTOR = 1000;

/**
 * 将 SvgPath 对象转换为 ClipperLib.Paths 格式
 * @param path - 项目内部的 SvgPath 对象
 * @returns Clipper.js 使用的路径格式
 */
export const toClipperPaths = (path: SvgPath): ClipperLib.Paths => {
  // 为 paper.js 创建一个临时的项目作用域，以在无画布环境下安全地使用其几何功能
  const project = new paper.Project();
  // 使用 paper.js 来解析复杂的 SVG d 字符串
  const paperPath = new paper.Path(path.d);
  const paths: ClipperLib.Paths = [];

  const processPath = (p: paper.Path) => {
    if (p.segments.length === 0) return;
    // 强制路径闭合，确保Clipper能正确处理
    p.closed = true;
    const clipperPath: ClipperLib.Path = p.segments.map(segment => ({
      X: segment.point.x,
      Y: segment.point.y,
    }));
    paths.push(clipperPath);
  };

  // 处理复合路径 (compound paths)
  if (paperPath.children && paperPath.children.length > 0) {
    paperPath.children.forEach(child => {
      if (child instanceof paper.Path) {
        processPath(child);
      }
    });
  } else {
    processPath(paperPath);
  }

  return paths;
};

/**
 * 将 ClipperLib.Paths 格式转换回 SvgPath 对象数组
 * @param clipperPaths - Clipper.js 使用的路径格式
 * @returns 只包含 d 属性的 SvgPath 对象数组
 */
export const fromClipperPaths = (clipperPaths: ClipperLib.Paths): Pick<SvgPath, 'd'>[] => {
  return clipperPaths.map(clipperPath => {
    if (clipperPath.length === 0) {
      return { d: '' };
    }
    const paperPath = new paper.Path();
    clipperPath.forEach(point => {
      paperPath.add(new paper.Point(point.X, point.Y));
    });
    // Clipper 的运算结果总是闭合的多边形
    paperPath.closed = true;
    return { d: paperPath.pathData };
  });
};
