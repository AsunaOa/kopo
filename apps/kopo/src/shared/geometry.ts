// Small geometry types shared by the main process and the renderers.

export interface Vec {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Rect extends Vec, Size {}
