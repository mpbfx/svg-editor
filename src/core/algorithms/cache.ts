/**
 * LRU 缓存系统 - 优化重复计算
 * 
 * 功能：
 * 1. LRU 淘汰策略
 * 2. 内存使用监控
 * 3. 缓存命中率统计
 * 4. 自动清理机制
 */

import { BooleanResult, CacheItem } from './types';

export class BooleanCache {
  private cache = new Map<string, CacheItem>();
  private maxSize: number;
  private maxMemoryMB: number;
  private currentMemoryMB = 0;

  constructor(maxSize = 1000, maxMemoryMB = 50) {
    this.maxSize = maxSize;
    this.maxMemoryMB = maxMemoryMB;
  }

  /**
   * 获取缓存项
   */
  get(key: string): BooleanResult | null {
    const item = this.cache.get(key);
    
    if (!item) {
      return null;
    }

    // 检查是否过期（1小时）
    const isExpired = Date.now() - item.timestamp > 3600000;
    if (isExpired) {
      this.delete(key);
      return null;
    }

    // 更新访问计数和时间戳
    item.accessCount++;
    item.timestamp = Date.now();
    
    // 移到最前面（LRU）
    this.cache.delete(key);
    this.cache.set(key, item);

    return item.result;
  }

  /**
   * 设置缓存项
   */
  set(key: string, result: BooleanResult): void {
    const size = this.estimateSize(result);
    const item: CacheItem = {
      result,
      timestamp: Date.now(),
      accessCount: 1,
      size
    };

    // 检查是否已存在
    if (this.cache.has(key)) {
      const existing = this.cache.get(key)!;
      this.currentMemoryMB -= existing.size;
      this.cache.delete(key);
    }

    // 确保有足够空间
    this.ensureCapacity(size);

    // 添加新项
    this.cache.set(key, item);
    this.currentMemoryMB += size;
  }

  /**
   * 删除缓存项
   */
  delete(key: string): boolean {
    const item = this.cache.get(key);
    if (!item) return false;

    this.currentMemoryMB -= item.size;
    return this.cache.delete(key);
  }

  /**
   * 清空缓存
   */
  clear(): void {
    this.cache.clear();
    this.currentMemoryMB = 0;
  }

  /**
   * 获取缓存统计
   */
  getStats() {
    const totalAccess = Array.from(this.cache.values())
      .reduce((sum, item) => sum + item.accessCount, 0);

    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      memoryUsageMB: this.currentMemoryMB,
      maxMemoryMB: this.maxMemoryMB,
      totalAccess,
      avgAccessPerItem: this.cache.size > 0 ? totalAccess / this.cache.size : 0
    };
  }

  /**
   * 确保缓存容量
   */
  private ensureCapacity(newItemSize: number): void {
    // 检查数量限制
    while (this.cache.size >= this.maxSize) {
      this.evictLRU();
    }

    // 检查内存限制
    while (this.currentMemoryMB + newItemSize > this.maxMemoryMB && this.cache.size > 0) {
      this.evictLRU();
    }
  }

  /**
   * 淘汰最近最少使用的项
   */
  private evictLRU(): void {
    const firstKey = this.cache.keys().next().value;
    if (firstKey) {
      this.delete(firstKey);
    }
  }

  /**
   * 估算结果大小（MB）
   */
  private estimateSize(result: BooleanResult): number {
    // 粗略估算：每个路径段约32字节，每个多边形点约16字节
    const pathSize = result.paths.length * 32;
    const polygonSize = result.polygons.reduce((sum, poly) => {
      return sum + poly.points.length * 16 + (poly.holes?.length || 0) * 16;
    }, 0);
    
    // 转换为MB
    return (pathSize + polygonSize) / (1024 * 1024);
  }

  /**
   * 清理过期项
   */
  cleanup(): void {
    const now = Date.now();
    const expiredKeys: string[] = [];

    for (const [key, item] of this.cache.entries()) {
      if (now - item.timestamp > 3600000) { // 1小时
        expiredKeys.push(key);
      }
    }

    for (const key of expiredKeys) {
      this.delete(key);
    }
  }

  /**
   * 获取缓存键列表（调试用）
   */
  getKeys(): string[] {
    return Array.from(this.cache.keys());
  }

  /**
   * 获取热点数据（访问次数最多的前N项）
   */
  getHotKeys(limit = 10): Array<{ key: string; accessCount: number }> {
    const items = Array.from(this.cache.entries())
      .map(([key, item]) => ({ key, accessCount: item.accessCount }))
      .sort((a, b) => b.accessCount - a.accessCount)
      .slice(0, limit);

    return items;
  }

  /**
   * 预热缓存（可选功能）
   */
  async warmup(commonOperations: Array<{ key: string; result: BooleanResult }>): Promise<void> {
    for (const { key, result } of commonOperations) {
      this.set(key, result);
    }
  }
}
