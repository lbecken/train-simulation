// Draws every vehicle in one call. Positions are interpolated on the graphics card between two moments.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl'
import { DARK, LIGHT } from './palette'
import { GROUPS, metresAt } from './sim'
import { STRIDE, type Frame } from './worker'

const VERTEX = `#version 300 es
in vec2 corner; in vec4 place; in vec2 turn; in vec2 size; in vec2 kind;
uniform mat4 matrix; uniform float share, pixel, metre, ratio; uniform vec2 least[${GROUPS}]; uniform vec4 colours[${GROUPS}];
out vec2 at; flat out vec2 half_; flat out vec4 colour; flat out float role, mark;
void main() {
  int g = int(kind.x + .5); mark = floor((kind.y + .5) / 4.); role = kind.y - 4. * mark;
  float d = turn.y - turn.x; d -= 6.2831853 * floor((d + 3.14159265) / 6.2831853);
  float a = turn.x + d * share; vec2 s = size * metre / pixel;
  if (role > 2.5) s = max(s, least[g]); else s.y = max(s.y, min(least[g].y, s.x));
  half_ = s * .5; float pad = 2.5 + 3. * mark; at = corner * (half_ + pad);
  vec2 w = at * pixel; float c = cos(a), n = sin(a);
  gl_Position = matrix * vec4(mix(place.xy, place.zw, share) + vec2(c * w.x - n * w.y, n * w.x + c * w.y), 0., 1.);
  colour = colours[g];
}`
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; flat in vec2 half_; flat in vec4 colour; flat in float role, mark; uniform vec3 edge, ink; uniform float outline; out vec4 o;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  bool nose = (role > .5 && role < 1.5 && at.x > 0.) || (role > 1.5 && role < 2.5 && at.x < 0.) || (role > 2.5 && at.x > 0.);
  float d = box(at, half_, nose ? half_.y * .95 : min(half_.y * .3, 2.));
  float w = max(fwidth(d), .01), body = 1. - smoothstep(-w, w, d), rim = 1. - smoothstep(-w, w, d - outline * min(1., half_.y * half_.y / 2.2));
  o = vec4(mix(edge, colour.rgb, body), 1.) * rim * colour.a;
  if (mark > .5) o = vec4(mark > 1.5 ? ink : edge, 1.) * (1. - smoothstep(-w, w, d - (mark > 1.5 ? 6. : 3.8)));
  if (o.a < .01) discard;
}`
// smallest size on screen in pixels (length, width) per group, far out and close in
const FAR = [[8.5, 3.8], [8, 3.6], [7.5, 3.4], [7, 3.2], [6.5, 3], [4, 2.4], [3, 2.2], [6, 3.4], [3, 2.2]]
const NEAR = [[17, 7], [17, 7], [16, 6.5], [15, 6.5], [14, 6], [12, 5.5], [10, 5.5], [15, 7], [8, 6]]
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)

export class VehicleLayer implements CustomLayerInterface {
  readonly id = 'vehicles'
  readonly type = 'custom' as const
  readonly renderingMode = '2d' as const
  dark = false
  frame: Frame | null = null
  share = 0
  private fresh = false
  private map!: MapLibre
  private program!: WebGLProgram
  private array!: WebGLVertexArrayObject
  private data!: WebGLBuffer
  private at: Record<string, WebGLUniformLocation | null> = {}

  constructor(private readonly before: () => void) {}
  setFrame(f: Frame) { this.frame = f; this.fresh = true }

  onAdd(map: MapLibre, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext
    this.map = map
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const p = (this.program = gl.createProgram()!)
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program')
    for (const n of ['matrix', 'share', 'pixel', 'metre', 'least', 'colours', 'edge', 'ink', 'outline']) this.at[n] = gl.getUniformLocation(p, n)
    this.array = gl.createVertexArray()!
    gl.bindVertexArray(this.array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const corner = gl.getAttribLocation(p, 'corner')
    gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    this.data = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.data)
    let offset = 0
    for (const [name, size] of [['place', 4], ['turn', 2], ['size', 2], ['kind', 2]] as const) {
      const l = gl.getAttribLocation(p, name)
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, offset); gl.vertexAttribDivisor(l, 1)
      offset += size * 4
    }
    gl.bindVertexArray(null)
    this.fresh = !!this.frame
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    this.before()
    const gl = context as WebGL2RenderingContext, f = this.frame
    if (!f || !f.count) return
    gl.useProgram(this.program)
    gl.bindVertexArray(this.array)
    if (this.fresh) { gl.bindBuffer(gl.ARRAY_BUFFER, this.data); gl.bufferData(gl.ARRAY_BUFFER, f.data, gl.DYNAMIC_DRAW); this.fresh = false }
    // move the origin on the CPU, in double precision, so vehicles do not shake when zoomed in
    const m = Array.from(input.defaultProjectionData.mainMatrix as ArrayLike<number>)
    for (let i = 0; i < 4; i++) m[12 + i] = m[i]! * f.x + m[4 + i]! * f.y + m[12 + i]!
    const z = this.map.getZoom(), pixel = 1 / (512 * 2 ** z), k = Math.min(1, Math.max(0, (z - 7) / 6)), colours = this.dark ? DARK : LIGHT
    gl.uniformMatrix4fv(this.at.matrix!, false, m)
    gl.uniform1f(this.at.share!, this.share)
    gl.uniform1f(this.at.pixel!, pixel)
    gl.uniform1f(this.at.metre!, 1 / metresAt(f.y))
    gl.uniform1f(this.at.outline!, z < 9 ? 1 : 1.4)
    gl.uniform2fv(this.at.least!, FAR.flatMap((a, i) => [a[0]! + (NEAR[i]![0]! - a[0]!) * k, a[1]! + (NEAR[i]![1]! - a[1]!) * k]))
    // seen from afar, buses and cable cars step back behind the trains
    gl.uniform4fv(this.at.colours!, colours.flatMap((c, i) => [...rgb(c), i === 6 || i === 8 ? 0.5 + 0.5 * Math.min(1, Math.max(0, z - 8.5)) : 1]))
    gl.uniform3fv(this.at.edge!, this.dark ? [0.06, 0.08, 0.1] : [1, 1, 1])
    gl.uniform3fv(this.at.ink!, this.dark ? [1, 1, 1] : [0.07, 0.09, 0.11])
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.count)
    gl.bindVertexArray(null)
  }
}
