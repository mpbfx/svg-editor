export type BrushCfg = {
  color: string
  width: number
  opacity: number // 0~1
  simplify: number // Douglas-Peucker 简化阈值（像素）
  smooth: boolean // 是否平滑成二次曲线
  pressure: boolean // 是否用 pointer 压感影响“临时线”粗细
}
