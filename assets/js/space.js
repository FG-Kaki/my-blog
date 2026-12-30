// 블랙홀 하나가 있는 우주. 화면마다 카메라의 자리만 다르다.
// 1) 가스 무늬를 한 번 굽고 2) 휘어진 빛의 길을 따라가며 가스의 빛과 그늘을 쌓고 3) 별, 번짐, 점 질감을 입힌다.
import { DISTANCE, arriving, startGalaxy, spark } from './galaxy.js'

const INNER = 2.05, OUTER = 10, TAU = Math.PI * 2
const SWITCH = .46 // 이만큼 멀어지면 블랙홀은 점이 되고, 그 점이 은하의 중심이 된다

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float ring(float x, float y, float per){ // y 방향으로 이어지는 노이즈
  y *= per; vec2 i = floor(vec2(x, y)), f = fract(vec2(x, y)); f = f * f * (3. - 2. * f);
  float a = mod(i.y, per), b = mod(i.y + 1., per);
  return mix(mix(hash(vec2(i.x, a)), hash(vec2(i.x + 1., a)), f.x), mix(hash(vec2(i.x, b)), hash(vec2(i.x + 1., b)), f.x), f.y);
}`

// 가로는 반지름, 세로는 각도. r: 가스 결, g: 높낮이, b: 뜨거운 덩어리, a: 빛을 가리는 먼지 실
const BAKE = `#version 300 es
precision highp float; uniform vec2 res; out vec4 o; ${NOISE}
float vein(float x, float y, float per){ return pow(1. - abs(ring(x, y, per) * 2. - 1.), 5.); }
void main(){
  vec2 u = gl_FragCoord.xy / res; float x = u.x, y = u.y;
  x += (ring(x * 4. + 3., y, 5.) - .5) * .035 + (ring(x * 11. + 7., y, 11.) - .5) * .012;
  float g = ring(x * 13., y, 3.) * .34 + ring(x * 37. + 5., y, 6.) * .28 + ring(x * 90. + 9., y, 10.) * .22 + ring(x * 210. + 2., y, 17.) * .16;
  float lift = ring(x * 6. + 40., y, 7.) * .65 + ring(x * 17. + 50., y, 16.) * .35;
  float hot = pow(ring(x * 22. + 60., y, 13.), 3.) * (.4 + ring(x * 70. + 70., y, 31.));
  float dust = vein(x * 7. + 80., y, 8.) * .5 + vein(x * 19. + 90., y, 19.) * .32 + vein(x * 48. + 95., y, 41.) * .25;
  o = vec4(smoothstep(.22, .8, g), lift, hot, dust);
}`

const TRACE = `#version 300 es
precision highp float;
uniform vec2 res, off, jit; uniform float dist, show, el, roll, zoom, az, time, frame, keep, high; uniform sampler2D gas, oldLight, oldPath;
layout(location=0) out vec4 light; layout(location=1) out vec4 path;
const float TAU = 6.2831853, IN = ${INNER.toFixed(2)}, OUT = ${OUTER.toFixed(2)};
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
// 안쪽이 더 빨리 돈다. 무늬가 끝없이 감기지 않게 두 벌을 번갈아 보여준다.
vec4 gasAt(float R, float ph, float lod){
  const float P = 38.; float w = 2.3 * pow(R, -1.5) * P / TAU, a = fract(time / P), b = fract(a + .5), x = (R - IN) / (OUT - IN);
  return mix(textureLod(gas, vec2(x, ph / TAU - w * (a - .5)), lod), textureLod(gas, vec2(x, ph / TAU + .37 - w * (b - .5)), lod), abs(a * 2. - 1.));
}
vec3 heat(float t){
  vec3 c = mix(vec3(.30, .055, .012), vec3(1., .36, .085), smoothstep(.12, .52, t));
  c = mix(c, vec3(1., .74, .47), smoothstep(.5, .86, t));
  return mix(c, vec3(.66, .8, 1.14), smoothstep(.9, 1.22, t));
}
void main(){
  vec2 uv = (gl_FragCoord.xy + jit - .5 * res) / res.y - off; float cr = cos(roll), sr = sin(roll); uv = vec2(uv.x * cr + uv.y * sr, uv.y * cr - uv.x * sr);
  float s = sin(el), c = cos(el); vec3 p = dist * vec3(0., s, c), v = normalize(vec3(uv.x, uv.y * c - s * zoom, -uv.y * s - c * zoom));
  vec3 aim = v; float skip = 0., near0 = 16.;
  if (dist > near0){ float b = dot(p, v), k = b * b - dist * dist + near0 * near0; if (k < 0.){ light = mix(vec4(0., 0., 0., 1.), texelFetch(oldLight, ivec2(gl_FragCoord.xy), 0), keep); path = vec4(0., 0., 0., 1.); return; } skip = -b - sqrt(k); p += v * skip; }
  vec3 L = cross(p, v); float h2 = dot(L, L), fell = 0., j = grain(gl_FragCoord.xy + 5.588238 * mod(frame, 64.)), px = 1. / (res.y * zoom), gone = skip, edge0 = min(dist, near0) + 2.;
  vec3 seen = vec3(1.), glow = vec3(0.);
  for (int i = 0; i < STEPS; i++){
    float r2 = dot(p, p), r = sqrt(r2);
    if (r < 1.02){ fell = 1.; break; }
    if (r > edge0 && dot(p, v) > 0.) break;
    float h = clamp(.11 * (r - .55), .03, 1.4), Rp = length(p.xz), th = .02 + .013 * Rp;
    if (Rp > IN - .6 && Rp < OUT + 1.5){
      float vy = max(abs(v.y), .06), gap = max(abs(p.y) - 3. * th, 0.);
      h = min(h, gap / vy + min(th * .85 / vy, .035 * Rp + .03));
    }
    v -= 1.5 * h2 * p / (r2 * r2 * r) * h;
    vec3 q = p + v * h * j; float R = length(q.xz); p += v * h; gone += h;
    if (R < IN || R > OUT) continue;
    float t = .02 + .013 * R; if (abs(q.y) > 3. * t) continue;
    vec4 m = gasAt(R, atan(q.z, q.x) + az, clamp(log2(gone * px * 190.), 0., 5.));
    float y = (q.y - (m.g - .5) * 1.7 * t) / (t * (.55 + .7 * m.r)), layer = exp(-y * y) * smoothstep(IN, IN + .3, R) * (1. - smoothstep(5.2, OUT, R));
    if (layer < .002) continue;
    vec3 n = normalize(v); float be = sqrt(.5 / (R - 1.)), g = sqrt(1. - be * be) / (1. + be * dot(normalize(vec3(-q.z, 0., q.x)), n)) * sqrt(1. - 1. / R);
    float body = .05 + 1.5 * m.r * m.r, k = h * length(v) / t, near = pow(IN / R, 1.55);
    float power = (body + 1.5 * m.b) * near * pow(g * 1.15, 2.5) * (1. - .75 * min(m.a, 1.));
    glow += seen * heat(pow(IN / R, .55) * g * 1.12 + .22 * m.b) * power * layer * k * 1.25;
    seen *= exp(-(body * .5 + m.a * 1.15) * layer * k * .62 * vec3(.72, 1., 1.35)); // 먼지는 푸른빛을 더 많이 가린다
    if (max(seen.r, seen.b) < .015) break;
  }
  float a = dot(seen, vec3(.333)) * (1. - fell); vec3 n = normalize(v) - aim; // 곧게 갔을 때와의 차이만 남겨야 별이 뭉개지지 않는다
  ivec2 at = ivec2(gl_FragCoord.xy);
  light = mix(vec4(min(glow, vec3(24.)) * show, mix(1., a, show)), texelFetch(oldLight, at, 0), keep);
  path = mix(vec4(n, 1.), texelFetch(oldPath, at, 0), keep);
}`

// 글자 뒤를 어둡게 하는 정도. 은하의 별도 함께 쓴다.
const SHADE = `uniform vec2 res; uniform float dim, veil, edge, ramp, floorY, corner;
float shadeAt(vec2 here){
  float side = mix(1., .05 + .95 * smoothstep(edge - ramp * .4, edge + ramp, here.x), veil), low = 1. - floorY * smoothstep(.19, .35, 1. - here.y); vec2 m = vec2(here.x * res.x / res.y, 1. - here.y);
  return dim * side * low * (corner > .5 ? mix(.1, 1., smoothstep(.14, .42, length(m))) : mix(.16, 1., smoothstep(.07, .19, m.y)));
}`

const FINISH = `#version 300 es
precision highp float;
uniform vec2 off; uniform float el, roll, zoom, az, dot1, cell, coarse, ang, time; ${SHADE} uniform sampler2D light, path; out vec4 o; ${NOISE}
vec3 hash3(vec2 p){ return vec3(hash(p), hash(p + 17.3), hash(p + 41.7)); }
vec2 face(vec3 d, out float id){ vec3 a = abs(d);
  if (a.x > a.y && a.x > a.z){ id = d.x > 0. ? 0. : 1.; return d.yz / a.x; }
  if (a.y > a.z){ id = d.y > 0. ? 2. : 3.; return d.xz / a.y; }
  id = d.z > 0. ? 4. : 5.; return d.xy / a.z; }
// 자리는 렌즈를 따라 휘지만 모양은 화면에서 둥근 점으로 남긴다. 눌려 작아진 곳은 어둡게 한다.
vec3 stars(vec3 d, vec3 dx, vec3 dy){
  float id, ax; vec2 u = face(d, id) * .5 + .5, e, ex, ey; vec3 sum = vec3(0.);
  if (id < 1.5){ ax = d.x; e = d.yz; ex = vec2(dx.x, 0.); ey = vec2(dy.x, 0.); } else if (id < 3.5){ ax = d.y; e = d.xz; ex = vec2(dx.y, 0.); ey = vec2(dy.y, 0.); } else { ax = d.z; e = d.xy; ex = vec2(dx.z, 0.); ey = vec2(dy.z, 0.); }
  vec2 gx = id < 1.5 ? dx.yz : id < 3.5 ? dx.xz : dx.xy, gy = id < 1.5 ? dy.yz : id < 3.5 ? dy.xz : dy.xy; float sg = sign(ax), m = abs(ax);
  mat2 J = mat2((gx * m - e * ex.x * sg) / (m * m) * .5, (gy * m - e * ey.x * sg) / (m * m) * .5); float det = abs(determinant(J)), plain = ang * ang * .25, fade = min(1., plain * 2.5 / max(det, 1e-14));
  if (fade < .03 || det < 1e-14) return sum;
  mat2 K = inverse(J);
  for (int k = 0; k < 3; k++){
    float n = k == 0 ? 20. : k == 1 ? 66. : 150.; vec2 g = u * n, i = floor(g); vec3 r = hash3(i + id * 71. + float(k) * 191.), z = hash3(i + id * 37. + float(k) * 83. + 9.);
    if (z.z > (k == 0 ? .5 : k == 1 ? .6 : .7)) continue;
    float away = length(K * ((g - i - .15 - .7 * r.xy) / n)) / dot1, b = exp((r.z - 1.) * 4.2) * (k == 0 ? 3.2 : k == 1 ? 1.3 : .55), size = k == 0 ? .62 + r.z * .5 : .55;
    vec3 tint = z.x < .5 ? mix(vec3(1., .72, .48), vec3(.95, .95, 1.), z.x * 2.) : mix(vec3(.95, .95, 1.), vec3(.55, .72, 1.), z.x * 2. - 1.);
    float tw = 1. + .2 * sin(time * (.3 + z.y) + z.x * 60.);
    sum += tint * b * tw * (exp(-away * away / (size * size)) + (k == 0 ? .06 * r.z * exp(-away / 2.2) : 0.));
  }
  return sum * fade;
}
float b2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
float b8(vec2 a){ return (b2(a * .25) * .25 + b2(a * .5)) * .25 + b2(a); }
vec3 halo(vec2 u){ vec3 s = vec3(0.); vec2 t = 1. / vec2(textureSize(light, 0));
  for (int i = 0; i < 6; i++){ float a = float(i) * 1.0472; vec2 e = vec2(cos(a), sin(a)); s += textureLod(light, u + e * t * 9., 3.).rgb * .11 + textureLod(light, u + e.yx * t * 26., 4.5).rgb * .056; } return s; }
vec3 film(vec3 x){ return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main(){
  vec2 f = gl_FragCoord.xy, id = floor(f / cell), u = (id + .5) * cell / res, here = f / res;
  float shade = shadeAt(here);
  vec3 c = textureLod(light, u, 0.).rgb; c = (c + halo(u) * .14) * .5 * shade; float top = max(c.r, max(c.g, c.b)); c = mix(film(c), c / max(top, .001) * film(vec3(top)), .6); // 밝은 곳도 제 색을 지킨다
  float l = max(c.r, max(c.g, c.b)), q = floor(l * 9. + b8(id) * .985) / 9.; c *= mix(1., q / max(l, .002), coarse);
  vec2 v = (f - .5 * res) / res.y - off; float cr = cos(roll), sr = sin(roll), s = sin(el), e = cos(el), ca = cos(az), sa = sin(az); v = vec2(v.x * cr + v.y * sr, v.y * cr - v.x * sr);
  vec3 d = normalize(vec3(v.x, v.y * e - s * zoom, -v.y * s - e * zoom)) + textureLod(path, here, 0.).xyz; d = vec3(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca);
  vec3 st = stars(d, dFdx(d), dFdy(d)) * textureLod(light, here, 0.).a * mix(1., shade, .85);
  o = vec4(pow(c, vec3(.92)) + (1. - exp(-st * 1.3)) + vec3(.031, .031, .035), 1.);
}`

// 은하와 블랙홀 사이를 뛰어넘을 때 빛이 중심 쪽으로 길게 늘어난다
const RUSH = `#version 300 es
precision highp float; uniform vec2 off; uniform float pull, frame; uniform sampler2D shot; ${SHADE} out vec4 o;
void main(){
  vec2 here = gl_FragCoord.xy / res, mid = .5 + off * vec2(res.y / res.x, 1.), way = here - mid; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(frame, 64.), vec2(.06711056, .00583715))));
  vec3 sum = vec3(0.), top = vec3(0.); float all = 0.;
  for (int i = 0; i < 18; i++){ float t = (float(i) + j) / 18., k = 1. - t * .7; vec3 c = textureLod(shot, mid + way * (1. - pull * t), 0.).rgb; sum += c * k; top = max(top, c * k); all += k; }
  vec3 plain = texelFetch(shot, ivec2(gl_FragCoord.xy), 0).rgb, blur = mix(sum / all, top, .42);
  o = vec4(mix(plain, blur, min(1., shadeAt(here) + .2) * smoothstep(0., .04, pull)), 1.);
}`

// d 거리, el 높이, roll 기울기, zoom 렌즈, ox·oy 화면에서의 자리, dim 밝기, veil 글자 쪽을 어둡게
const WIDE = {
  home: { d: 13, el: .15, roll: -.32, zoom: 1.32, ox: .16, oy: .02, dim: 1, veil: 0 },
  projects: { d: 13, el: .13, roll: -.42, zoom: 1.32, ox: .3, oy: .02, dim: 1, veil: 1 },
  notes: { d: 15, el: .5, roll: -.6, zoom: 1.5, ox: .3, oy: .05, dim: 1, veil: 1, far: 1 },
  about: { d: 9, el: .4, roll: .3, zoom: 1.35, ox: .3, oy: -.05, dim: 1, veil: 1 },
  post: { d: 13, el: .14, roll: -.7, zoom: 1.32, ox: .4, oy: .03, dim: .5, veil: 1 },
  star: { d: 15, el: .2, roll: -.5, zoom: 1.5, ox: .38, oy: .03, dim: .8, veil: 1, far: 1, dive: 1 },
  lost: { d: 5, el: .06, roll: .2, zoom: .9, ox: .1, oy: 0, dim: 1, veil: 0 },
}
const TALL = {
  home: { d: 12.5, el: .15, roll: -.42, zoom: .98, ox: .12, oy: -.03, dim: 1, veil: 0 },
  projects: { d: 13, el: .14, roll: -.42, zoom: .52, ox: .12, oy: .29, dim: 1, veil: 0 },
  notes: { d: 15, el: .6, roll: -.3, zoom: .44, ox: 0, oy: .265, dim: 1, veil: 0, far: 1 },
  about: { d: 10, el: .3, roll: .35, zoom: .7, ox: .1, oy: .2, dim: 1, veil: 0 },
  post: { d: 13, el: .14, roll: -.5, zoom: .52, ox: .3, oy: .38, dim: .55, veil: 0 },
  star: { d: 15, el: .2, roll: -.5, zoom: .6, ox: .26, oy: .37, dim: .8, veil: 0, far: 1, dive: 1 },
  lost: { d: 6, el: .06, roll: .2, zoom: .6, ox: .05, oy: 0, dim: 1, veil: 0 },
}
for (const views of [WIDE, TALL]) for (const v of Object.values(views)) { v.far ??= 0; v.dive ??= 0 } // far 1이면 은하가 보일 만큼 멀고, dive 1이면 그 안의 별 하나 앞이다
const APPROACH = { d: 4.2, el: .035, roll: .5, zoom: .8, ox: -.2, oy: -.1, dim: 0, veil: 0, far: 0, dive: 0 }
const FALL = Math.log(DISTANCE / .02), SUN = .004 // 은하 전체에서 별 앞까지 다가가는 정도, 별의 반지름
const KEYS = Object.keys(WIDE.home)
const TIERS = [{ scale: 1, steps: 230 }, { scale: .7, steps: 210 }, { scale: .5, steps: 180 }, { scale: .38, steps: 140 }, { scale: .3, steps: 110 }]
const BUDGET = 8, HURRY = 13 // 머물 때와 움직일 때 한 장을 그리는 데 쓸 시간(ms)

export function createSpace(canvas, { still = false, textEdge = () => .6 } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null

  // 그래픽 코드 준비는 시작(begin)과 마무리(finish)로 나눈다. 그 사이에 done을 물으면 화면이 멈추지 않는다.
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const begin = (frag, vert = VERT, names = ['a']) => {
    const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s })
    names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p)
    return { p, parts }
  }
  const done = ({ p }) => !parallel || gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)
  const finish = ({ p, parts }) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join('') + gl.getProgramInfoLog(p))
    const at = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name) }
    return { p, at }
  }
  const program = (...code) => finish(begin(...code))
  const set = ({ p, at }, values) => {
    gl.useProgram(p)
    for (const k in values) { if (!at[k]) continue; const v = values[k]; if (Array.isArray(v)) gl[`uniform${v.length}f`](at[k], ...v); else gl.uniform1f(at[k], v) }
  }
  const bind = ({ at }, textures) => Object.entries(textures).forEach(([k, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); if (at[k]) gl.uniform1i(at[k], i) })
  const texture = (w, h, inner, type, wrap) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, gl.RGBA, type, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }
  const target = (...textures) => {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0))
    gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
    return f
  }
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3)

  let rush, shot = null, body = null, tier = innerWidth < 821 ? 2 : 1, best = innerWidth < 821 ? 1 : 0, lost = false, skip = false, trace, finale, gas, buffers = [], W = 0, H = 0, w = 0, h = 0, dpr = 1
  function setup() {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const bake = program(BAKE), size = [2048, 1024]
    gas = texture(...size, gl.RGBA8, gl.UNSIGNED_BYTE, gl.REPEAT)
    const f = target(gas); gl.viewport(0, 0, ...size); set(bake, { res: size }); draw(); gl.deleteFramebuffer(f)
    gl.bindTexture(gl.TEXTURE_2D, gas); gl.generateMipmap(gl.TEXTURE_2D)
    trace = program(TRACE.replace('STEPS', TIERS[tier].steps)); finale = program(FINISH); rush = program(RUSH)
  }
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2); W = canvas.clientWidth; H = canvas.clientHeight
    if (!W || !H) return
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    w = Math.round(W * TIERS[tier].scale); h = Math.round(H * TIERS[tier].scale)
    if (shot) { gl.deleteTexture(shot.t); gl.deleteFramebuffer(shot.f); shot = null }
    if (body) { gl.deleteTexture(body.t); gl.deleteFramebuffer(body.f); body = null }
    for (const b of buffers) { gl.deleteTexture(b.light); gl.deleteTexture(b.path); gl.deleteFramebuffer(b.f) }
    buffers = [0, 1].map(() => { const light = texture(w, h, gl.RGBA16F, gl.HALF_FLOAT, gl.CLAMP_TO_EDGE), path = texture(w, h, gl.RGBA16F, gl.HALF_FLOAT, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D, path); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return { light, path, f: target(light, path) } })
    fresh = true
  }

  let view = 'home', cam = null, speed = {}, fresh = true, frame = 0, time = 40, last = 0, rest = 0, raf = 0, slow = 17, beat = 0
  let az = 0, tilt = 0, vaz = 0, vtilt = 0, mx = 0, my = 0, lx = 0, ly = 0, drag = null, scroll = 0, times = [], cost = 0
  // 은하와 천체의 그래픽 코드는 뒤에서 준비한다. 다 되기 전에는 null이고, 그동안 화면은 멈추지 않는다.
  let galaxy = null, seats = null, nursery = null, dawn = 1, warm = 0
  const universe = () => {
    if (galaxy || lost) return galaxy
    nursery ??= startGalaxy({ gl, begin, done, finish, set, bind, texture, target, draw, shade: SHADE })
    if (!nursery.ready()) return null
    galaxy = nursery.build(); rest = 0
    if (seats) {
      galaxy.seat(seats.n); galaxy.light(seats.lit, seats.over)
      if (view === 'notes' && seats.lit) want = { list: [...seats.lit.keys()].filter((i) => seats.lit[i]), at: performance.now() }
    }
    if (view === 'star') land()
    return galaxy
  }
  const land = () => { spot = galaxy.spot(star.i); drift = [0, 0, 0]; seen = star; gap = 0; fade = galaxy.body(star.kind) ? 1 : 0; if (!cam || cam.dive > .5) az = facing(star.i) }
  const goal = () => {
    const g = { ...(W < 821 ? TALL : WIDE)[view] }
    if (cam) { // 은하를 거쳐서 드나든다
      if (!galaxy && g.far && cam.far < SWITCH) { g.far = Math.min(g.far, SWITCH * .5); g.dive = 0 } // 은하가 준비될 때까지 물러나며 기다린다
      if (g.dive && cam.far < .9) g.dive = 0
      else if (g.dive) g.dive = Math.min(1, Math.max(.3, Math.log(DISTANCE / Math.max(.02, gap * 2.4)) / FALL)) // 별에 가까워진 만큼만 다가간다
      if (!g.far && cam.dive > .2) g.far = 1
    }
    const huge = view === 'star' && star.kind === 4 // 적색거성은 화면 밖으로 넘칠 만큼 크다
    if (huge && W < 821) { g.zoom *= 1.06; g.ox += .08 }
    if (!g.far || W < 821 || view !== 'notes' && view !== 'star') return g
    const edge = textEdge(), room = W * (1 - edge)
    if (view === 'star') return { ...g, ox: edge + (1 - edge) * (huge ? .97 : .64) - .5, zoom: Math.max(.9, Math.min(H * .33, room * .62) / H * .02 / SUN) * (huge ? 1.4 : 1) }
    const R = Math.max(200, Math.min(H * .85, room * 1.05)) // 글 옆 자리를 채우고 바깥쪽은 화면 밖으로 나간다
    return { ...g, ox: edge / 2 + .008, zoom: R / H * DISTANCE / .9 }
  }

  // 은하를 도는 카메라. 평소에는 천천히 돌고, 보려는 글의 별이 안 보이면 보이는 쪽으로 돌아간다.
  const DRIFT = .035, REST = { reach: .1, near: 1 }
  let orbit = { ...REST }, pace = { reach: 0, near: 0 }, aim = null, want = null
  // 글의 별. spot은 카메라가 따라가는 자리, seen은 지금 그리는 별이다. 다른 별로 갈 때는 조금 물러났다가 다가간다.
  let star = null, seen = null, spot = [0, 0, 0], drift = [0, 0, 0], gap = 0, fade = 1
  const gapFrom = (d) => d * 14 // 떠나온 별은 조금만 멀어져도 흐려진다
  const base = (a, reach) => [-reach * Math.sin(a), 0, reach * Math.cos(a)]
  const facing = (i) => galaxy.angle(i) - Math.PI / 2 + .42 // 은하의 중심이 별 옆으로 보이는 방향
  const near = (a, to) => { const d = to - a; return a + d - Math.round(d / TAU) * TAU }
  function follow(dt) {
    if (!star || !galaxy) return 0
    const to = galaxy.spot(star.i); let left = 0, fast = 0
    for (let k = 0; k < 3; k++) { drift[k] += ((to[k] - spot[k]) * 23 - 9.6 * drift[k]) * dt; spot[k] += drift[k] * dt; left += (to[k] - spot[k]) ** 2; fast += Math.abs(drift[k]) }
    gap = Math.sqrt(left)
    const old = seen === star ? 1 : Math.hypot(...galaxy.spot(seen.i).map((v, k) => v - spot[k]))
    if (seen !== star && gap < old) seen = star // 가운데를 지나면 새 별을 그린다. 바뀌는 순간에는 둘 다 흐리다
    fade += ((!galaxy.body(seen.kind) ? 0 : seen === star && gap < .25 ? 1 : seen === star ? 0 : Math.max(0, 1 - gapFrom(old) )) - fade) * (1 - Math.exp(-9 * dt))
    return fast
  }
  const close = (i) => (i < 0 ? REST : { reach: galaxy.radius(i) * .5, near: .8 })
  function face(list) { // 가장 조금 돌아서 별이 잘 보이는 방향
    const g = goal(), one = list.length === 1, shape = close(one ? list[0] : -1), small = W < 821, left = small ? 0 : textEdge(), low = small ? .42 : 1
    const seen = (i, a, room = .06) => { const [x, y, front] = galaxy.where(i, { ...g, at: base(a, shape.reach * shape.near), far: DISTANCE * shape.near, az: a, off: [g.ox * W / H, g.oy], res: [W, H] }); return x > left + room && x < 1 - room && y > .07 && y < low - room * 2 && front > .3 }
    if (one && seen(list[0], az, .03)) return az
    let best = null, most = 0
    for (let k = 0; k <= 32; k++) for (const s of k ? [1, -1] : [1]) {
      const a = az + s * k * Math.PI / 32, n = list.reduce((sum, i) => sum + seen(i, a), 0) - k * .01 * list.length
      if (one && n > 0) return a
      if (n > most) { most = n; best = a }
    }
    if (best === null && one) { const d = galaxy.angle(list[0]) - Math.PI / 2 - az; best = az + d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI }
    return best ?? az
  }
  function circle(dt, now) {
    if (want && now >= want.at) {
      aim = want.free ? null : want.stay ? { az, shape: { ...orbit }, hold: true } : { az: face(want.list), shape: close(want.list.length === 1 ? want.list[0] : -1), hold: want.list.length === 1 }
      want = null
    }
    if (view === 'star' && galaxy && star) { aim = want = null; const to = near(az, facing(star.i) + .1 * Math.sin(time * .06)); vaz += ((to - az) * 9 - 6 * vaz) * dt }
    else if (view !== 'notes') { aim = want = null; vaz *= Math.exp(-5 * dt); az += .004 * dt }
    else if (aim && !drag) {
      vaz += ((aim.az - az) * 4.4 - 4.2 * vaz) * dt
      if (!aim.hold && Math.abs(aim.az - az) < .06) aim = null
    } else { if (drag) aim = null; vaz += (DRIFT - vaz) * (1 - Math.exp(-(drag ? 5 : 1.6) * dt)) }
    az += vaz * dt
    const shape = aim?.shape ?? REST
    for (const k in REST) { pace[k] += ((shape[k] - orbit[k]) * 4.4 - 4.2 * pace[k]) * dt; orbit[k] += pace[k] * dt }
    return Math.abs(view === 'notes' ? vaz - DRIFT : vaz) * (aim?.hold && Math.abs(vaz) < .01 ? 0 : 1) + Math.abs(pace.reach) + Math.abs(pace.near)
  }

  function render(moving) {
    const small = W < 821, inner = view !== 'home' && view !== 'lost', read = small && inner ? 1 - .8 * Math.min(1, scroll / 280) : 1
    const [to, from] = [buffers[frame & 1], buffers[(frame + 1) & 1]], halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r - .5 }
    const el = Math.max(.02, Math.min(1.5, cam.el + tilt + ly * .025))
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, w, h)
    const pose = { off: [cam.ox * w / h, cam.oy], el, roll: cam.roll + lx * .025, zoom: cam.zoom, az, time }
    const pull = still ? 0 : Math.min(.5, Math.abs(speed.far || 0) * .3 + Math.abs(speed.dive || 0) * .2), f = cam.far, sink = Math.exp(-FALL * cam.dive), values = { ...pose, res: [w, h], jit: [halton(frame % 16 + 1, 2), halton(frame % 16 + 1, 3)], frame, keep: fresh ? 0 : pull > .02 ? .2 : moving ? .55 : f > SWITCH ? .75 : .88 }, away = DISTANCE * orbit.near * Math.exp((f - 1) * 3.6) * sink, left = Math.max(0, (sink ** 1.7 - Math.exp(-FALL * 1.7)) / (1 - Math.exp(-FALL * 1.7)))
    // 다가가는 동안 별이 화면에서 달아나지 않도록 거리와 함께 줄인다
    const from0 = base(az, orbit.reach * orbit.near), at = cam.dive > .0005 ? from0.map((v, k) => spot[k] + (v - spot[k]) * left) : from0
    const sunny = { at, dive: cam.dive, sun: seen && galaxy ? galaxy.spot(seen.i) : [0, 0, 0], sunR: SUN, sunShow: seen && galaxy?.body(seen.kind) ? Math.min(1, Math.max(0, (cam.dive - .16) / .2)) * fade : 0, stand: seen && galaxy ? facing(seen.i) : 0, cover: [1.04, .95, .1, .08, .96, .8][seen?.kind ?? 0], heat: seen?.heat ?? 0, seed: seen?.seed ?? 0 }
    if (f > SWITCH && galaxy) {
      const scene = { ...values, ...sunny, far: away, show: arriving(f) }
      if (sunny.sunShow > 0) { // 천체를 먼저 따로 그리고 은하가 그 위에 겹친다
        if (!body) { const t = texture(w, h, gl.RGBA16F, gl.HALF_FLOAT, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); body = { t, f: target(t) } }
        gl.bindFramebuffer(gl.FRAMEBUFFER, body.f); gl.viewport(0, 0, w, h); galaxy.near(seen.kind, scene); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f)
      }
      galaxy.haze(scene, from.light, body?.t ?? gas)
    }
    else { set(trace, { ...values, dist: cam.d * Math.exp(9 * f), show: Math.min(1, Math.max(0, (SWITCH - f) / .1)) }); bind(trace, { gas, oldLight: from.light, oldPath: from.path }); draw() }
    gl.bindTexture(gl.TEXTURE_2D, to.light); gl.generateMipmap(gl.TEXTURE_2D)
    if (pull > .004 && !shot) { const t = texture(canvas.width, canvas.height, gl.RGBA8, gl.UNSIGNED_BYTE, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); shot = { t, f: target(t) } }
    const blur = pull > .004
    gl.bindFramebuffer(gl.FRAMEBUFFER, blur ? shot.f : null); gl.viewport(0, 0, canvas.width, canvas.height)
    const screen = { ...pose, dot1: dpr, res: [canvas.width, canvas.height], dim: cam.dim * read * dawn, veil: cam.veil, edge: textEdge(), ramp: .24 - .14 * Math.min(1, Math.max(0, f)), floorY: small && inner ? .95 : 0, corner: small ? 0 : 1 }
    set(finale, { ...screen, coarse: .82 - .6 * arriving(f), cell: Math.max(1, Math.round(1.5 * dpr)), ang: 1 / (canvas.height * cam.zoom) }); bind(finale, { light: to.light, path: to.path }); draw()
    if (galaxy && f > .25) galaxy.points({ ...screen, ...sunny, far: away }, f)
    if (blur) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); set(rush, { ...screen, pull, frame }); bind(rush, { shot: shot.t }); draw() }
    fresh = false; frame++
  }
  const quit = () => { lost = true; stop(); canvas.dispatchEvent(new Event('space-lost')) }
  // 화면 주기가 아니라 실제로 그리는 데 걸린 시간을 재서 화질을 정한다.
  function measure(moving) {
    const b = new Uint8Array(4), wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b) }
    wait(); const t = performance.now(); render(moving); wait(); times.push(performance.now() - t)
    if (times.slice(-2).filter((v) => v > 200).length > 1) return quit() // 그래픽 카드 없이 그리는 기기
    if (times.length < 5) return
    cost = times.sort((a, b) => a - b)[2]; times = []; slow = 0
    const change = (to) => { tier = to; gl.deleteProgram(trace.p); trace = program(TRACE.replace('STEPS', TIERS[tier].steps)); resize() }
    if (cost > (moving ? HURRY : BUDGET) && tier < TIERS.length - 1) { best = Math.min(TIERS.length - 1, tier + (cost > BUDGET * 4 ? 2 : 1)); change(best) }
    else if (tier === TIERS.length - 1 && cost > 40) quit() // 가장 낮은 화질도 버거우면 멈춘 그림으로 바꾼다
    else if (moving) return // 멈춘 뒤에 다시 잰다
    else if (tier > best && cost < BUDGET * .45) change(tier - 1)
    else slow = -1
  }
  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(.05, (now - last) / 1000); last = now
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize()
    if (nursery && !galaxy) universe()
    if (!galaxy && cam.far > SWITCH) { // 은하에서 시작했는데 아직 준비 중이다
      dawn = 0; const g = goal()
      if (g.far) { universe(); return }
      cam = g; fresh = true
    }
    dawn = Math.min(1, dawn + dt * 1.6)
    if (galaxy && (view === 'notes' || view === 'star') && warm < galaxy.kinds && (!seen || galaxy.body(seen.kind)) && galaxy.body(warm)) warm++ // 다른 천체도 하나씩 준비해 둔다
    const g = goal(), leap = Math.abs(g.far - cam.far) > .003 || Math.abs(speed.far) > .01 || Math.abs(g.dive - cam.dive) > .003; let moving = view === 'star' ? follow(dt) : 0
    for (const k of KEYS) { // 도중에 목적지가 바뀌어도 속도가 이어지는 용수철
      const o = leap ? 4.4 : k === 'dim' || k === 'veil' ? 3.2 : 2.3, a = (g[k] - cam[k]) * o * o - 2 * o * speed[k]
      speed[k] += a * dt; cam[k] += speed[k] * dt; moving = Math.max(moving, Math.abs(speed[k]))
    }
    if (drag || (cam.far > .25 && galaxy?.ease(dt))) rest = 0
    const decay = Math.exp(-5 * dt); moving += circle(dt, now); tilt = Math.max(view === 'notes' ? -.35 : -.3, Math.min(view === 'notes' ? .8 : 1.3, tilt + vtilt * dt)); vtilt *= decay
    if (view !== 'home' && !(drag && view === 'notes')) tilt *= Math.exp(-1.5 * dt)
    lx += (mx - lx) * (1 - Math.exp(-3 * dt)); ly += (my - ly) * (1 - Math.exp(-3 * dt))
    moving += Math.abs(vtilt) + Math.abs(mx - lx) * .4 + Math.abs(my - ly) * .4
    rest = moving > .02 ? 0 : rest + dt
    if (view === 'post' && rest > 3) return // 글을 읽는 동안에는 멈춘다
    if (view === 'star' && rest > 3) { if (W < 821 || (beat = (beat + 1) % 4)) return; time += dt * 4; return render(false) } // 별은 읽는 동안에도 천천히 끓는다
    if (rest > 1 && (skip = !skip)) return // 가스만 흐를 때는 두 번에 한 번만 그린다
    time += rest > 1 ? dt * 2 : dt
    if (slow >= 0 && ++slow > 20) measure(moving > .02); else render(moving > .02)
  }
  const start = () => { if (!still && !raf && !lost) { last = performance.now(); raf = requestAnimationFrame(tick) } }
  const stop = () => { cancelAnimationFrame(raf); raf = 0 }
  let wait = 0
  const photo = () => {
    clearTimeout(wait); cam = null; cam = { ...goal() }
    if (cam.far && !lost && !(universe() && (view !== 'star' || galaxy.body(star.kind)))) { wait = setTimeout(photo, 120); return }
    if (view === 'star') { land(); az = facing(star.i) }
    galaxy?.settle(); fresh = true; for (let i = 0; i < 24; i++) render(false)
  }

  setup(); resize()
  addEventListener('visibilitychange', () => (document.hidden ? stop() : start()))
  addEventListener('scroll', () => { scroll = scrollY; rest = 0; if (still) photo() }, { passive: true })
  addEventListener('resize', () => { if (still) { resize(); photo() } else rest = 0 })
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && view !== 'post' && view !== 'star') { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1 }
    if (!drag || drag.id !== e.pointerId) return
    vaz += (e.clientX - drag.x) * .03; vtilt += (e.clientY - drag.y) * .012; drag.x = e.clientX; drag.y = e.clientY
  })
  canvas.addEventListener('pointerdown', (e) => { if (view === 'home' || view === 'lost') drag = { id: e.pointerId, x: e.clientX, y: e.clientY } })
  // 노트에서는 글이 없는 곳을 잡고 은하를 돌릴 수 있다
  addEventListener('pointerdown', (e) => { if (view === 'notes' && !still && e.pointerType === 'mouse' && e.button === 0 && !e.target.closest('main, nav')) { e.preventDefault(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY } } })
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { drag = null })
  canvas.addEventListener('webglcontextlost', quit)

  return {
    // intro: 처음 들어왔을 때 블랙홀 곁을 스쳐 물러난다
    prepare() { if (!still) universe() }, // 처음 물러날 때 멈칫하지 않게 미리 만든다
    go(name, { instant = false, intro = false, note = null } = {}) {
      view = name === 'post' && note ? 'star' : name in WIDE ? name : 'home'; rest = 0
      if (view === 'star') { // note.i는 오래된 글부터 센 순서, note.n은 노트 수
        if (seats?.n !== note.n) seats = { n: note.n, lit: null, over: -1, topic: '' }
        star = { ...note, seed: (note.i * .6180339 + .137) % 1 }; universe()?.seat(note.n)
        if (galaxy && (!cam || cam.dive < .12 || !seen)) land()
      }
      if (still) return photo()
      if (!cam || instant) { cam = { ...(intro ? APPROACH : goal()) }; fresh = true; for (const k of KEYS) speed[k] = 0 }
      start()
    },
    // 노트를 별로 놓는다. n: 글 수, lit: 글마다 밝힐지, over: 가리키고 있는 글. 순서는 오래된 글부터다.
    // turn: 그 글이 보이도록 돌아갈지. 별을 직접 가리켰을 때는 돌지 않고 멈춘다.
    notes(n, lit, over = -1, turn = true) {
      const topic = lit ? lit.join() : '', changed = (seats?.topic ?? '') !== topic
      seats = { n, lit, over, topic }
      if (view === 'notes') universe()
      galaxy?.seat(n); galaxy?.light(lit, over); rest = 0
      if (galaxy && view === 'notes') {
        const now = performance.now(), all = lit ? [...lit.keys()].filter((i) => lit[i]) : []
        // 목록을 훑고 지나갈 때마다 돌지 않도록 잠깐 머문 글만 따라간다
        if (over >= 0) want = turn ? { list: [over], at: now + 130 } : { stay: true, at: now }
        else if (changed && all.length) want = { list: all, at: now }
        else if (aim?.hold || want?.list?.length === 1) want = { free: true, at: now + 350 }
        if (still) { if (want?.list?.length > 1) az = face(want.list); want = null }
      }
      if (still && cam && view === 'notes') photo()
    },
    // 화면의 자리(0~1)에서 가장 가까운 글
    pick(x, y) {
      if (view !== 'notes' || !galaxy || cam.far < .95 || drag) return -1
      let best = -1, least = 16
      for (let i = 0; i < galaxy.count; i++) { if (!galaxy.lit(i)) continue; const [u, v, front] = galaxy.where(i), d = Math.hypot((u - x) * W, (v - y) * H) + (front < 0 ? 5 : 0); if (d < least) { least = d; best = i } }
      return best
    },
    where: (i) => galaxy?.where(i) ?? null,
    stats: () => ({ tier, cost: +cost.toFixed(1), size: [w, h], cam }),
  }
}
