/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-empty-object-type */
declare module 'clipper-lib' {
  export interface ClipperPoint {
    X: number
    Y: number
  }

  export interface ClipperPath extends Array<ClipperPoint> {}

  export interface ClipperPaths extends Array<ClipperPath> {}

  export class Clipper {
    AddPath(path: ClipperPath, polyType: any, closed: boolean): void
    Execute(clipType: any, solution: ClipperPaths): boolean
  }

  export class Paths {
    constructor()
  }

  export const PolyType: {
    ptSubject: any
    ptClip: any
  }

  export const ClipType: {
    ctUnion: any
    ctIntersection: any
    ctDifference: any
    ctXor: any
  }

  const ClipperLib: {
    Clipper: typeof Clipper
    Paths: typeof Paths
    PolyType: typeof PolyType
    ClipType: typeof ClipType
  }

  export default ClipperLib
}
