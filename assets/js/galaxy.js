// 노트 화면의 은하. 블랙홀에서 아주 멀리 물러나면 보인다. 별 가운데 일부가 실제 글이다.
// 나선팔과 먼지의 수식은 HopeAndDreams의 은하에서 가져왔다. 데이터 파일 없이 처음 한 번 그래픽 카드로 계산한다.
const PITCH = .3, PHASE = .6, TAU = Math.PI * 2 // 나선팔이 감긴 정도와 방향
export const DISTANCE = 1.9 // 은하 반지름을 1로 볼 때 카메라까지의 거리. 가까울수록 앞뒤가 뚜렷하다

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
export const arriving = (f) => smooth(.5, .86, f) // 은하가 드러나는 정도
export const spark = (f) => smooth(.3, .47, f) * (1 - smooth(.55, .95, f)) // 블랙홀이 줄어들어 생긴 점

// 은하는 안쪽이 바깥쪽보다 빨리 돈다. 팔이 풀어지지 않도록 조금 돌린 모습 둘을 번갈아 겹친다.
const WHIRL = `float whirl(float r){ return .045 * (.5 / (r + .2) - .71); }`

// 위에서 본 은하. r: 먼지, g: 먼지층의 높낮이, b: 오래된 별빛, a: 젊은 별무리
const MAP = `#version 300 es
precision highp float; uniform vec2 res; out vec4 o;
float hash(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z * 7.31); }
float one(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float noise(vec3 p, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < n; i++){ s += one(p) * a; t += a; p = p * 2.03 + vec3(11.3, 5.7, 7.1); a *= .5; } return s / t; }
float vein(vec3 p, float sharp){ float s = 0., a = .55, t = 0., k = 1.; for (int i = 0; i < 6; i++){ float v = pow(1. - abs(one(p) * 2. - 1.), sharp) * k; s += v * a; t += a; k = clamp(v * 1.8 + .15, 0., 1.); p = p * 2.13 + vec3(17.3, 9.1, 4.7); a *= .62; } return s / t; }
float bump(float v, float at, float w){ v = (v - at) / w; return exp(-v * v); }
void main(){
  vec2 p = gl_FragCoord.xy / res * 2. - 1.; float x = p.x, z = p.y, r = length(p); if (r > .99 || r < .004){ o = vec4(0., .5, 0., 0.); return; }
  float lr = log(r), wx = noise(vec3(x * 3. + 9., 2., z * 3. + 9.), 4) - .5, wz = noise(vec3(x * 3. + 9., 7., z * 3. + 9.), 4) - .5, a = atan(z, x);
  float c = a - lr / ${PITCH} - ${PHASE} + wx * 1.1, turn = c / 3.14159265, d = (turn - floor(turn + .5)) * 3.14159265;
  float rim = smoothstep(.98, .6, r), heart = smoothstep(.02, .14, r), cf = a - lr / .75 + wz * 1.6;
  float strand = vein(vec3(cos(c) * 3.2 + 20., sin(c) * 3.2 + 20., lr * 8. + wz * 5. + 40.), 3.), spur = vein(vec3(cos(cf) * 4.5 + 50., sin(cf) * 4.5 + 50., lr * 8. + wx * 5. + 40.), 3.5);
  float floc = vein(vec3(x * 9. + wx * 4. + 30., 14. + lr, z * 9. + wz * 4. + 30.), 3.5), patchy = noise(vec3(x * 5. + 70., 3., z * 5. + 70.), 3), knot = noise(vec3(x * 14. + 25., 6., z * 14. + 25.), 4);
  float lane = bump(d, .36 + wz * .4 + (knot - .5) * .25, .05 + .2 * patchy * knot) * (.12 + 1.5 * strand) * smoothstep(.25, .6, knot) * smoothstep(.95, .5, r);
  float dust = (lane * 1.1 + bump(d, .15, .65) * pow(spur, 1.9) * 3. + pow(strand, 1.8) * .6 * smoothstep(.3, .65, patchy) + floc * floc * 2.6 * smoothstep(.3, .6, knot)) * rim * heart;
  float cloud = noise(vec3(x * 6. + 20., 5., z * 6. + 20.), 5), fine = noise(vec3(x * 22. + 40., 8., z * 22. + 40.), 4);
  float light = (.3 + .7 * bump(d, 0., .55)) * (.55 + .9 * cloud), young = (bump(d, -.02, .34) + .06) * smoothstep(.46, .74, cloud * .5 + fine * .5) * smoothstep(.99, .8, r) * smoothstep(.1, .24, r);
  o = clamp(vec4(dust, .5 + wz + (strand - .4) * .5, light, young), 0., 1.);
}`

// 별 하나하나로 보이지 않는 은하의 빛과, 그 빛을 가리는 먼지층
const DUST = `#version 300 es
precision highp float;
uniform vec2 res, off, jit; uniform float far, reach, el, roll, zoom, az, time, frame, keep, show, size; uniform sampler2D map, oldLight;
layout(location=0) out vec4 light; layout(location=1) out vec4 path;
const vec3 REDDEN = vec3(.62, 1., 1.45), CREAM = vec3(1., .6, .36), PALE = vec3(.74, .74, .8), YOUNG = vec3(.42, .6, 1.);
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
${WHIRL}
vec2 turn(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
vec3 spin(vec3 d, float c, float s){ return vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c); }
void main(){
  vec2 uv = (gl_FragCoord.xy + jit - .5 * res) / res.y - off; float cr = cos(roll), sr = sin(roll), s = sin(el), c = cos(el), ca = cos(az), sa = sin(az); uv = vec2(uv.x * cr + uv.y * sr, uv.y * cr - uv.x * sr);
  vec3 ro = spin(far * vec3(0., s, c) + vec3(0., 0., reach), ca, sa), rd = spin(normalize(vec3(uv.x, uv.y * c - s * zoom, -uv.y * s - c * zoom)), ca, sa);
  vec3 half3 = vec3(.99, .05, .99), inv = 1. / rd, a = (-half3 - ro) * inv, b = (half3 - ro) * inv, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(hi.x, min(hi.y, hi.z)); vec3 seen = vec3(1.), glow = vec3(0.), seenCore = vec3(1.);
  vec3 q3 = vec3(1., 1.5, 1.), so = ro * q3, sd = rd * q3; float tc = -dot(so, sd) / dot(sd, sd), core = length(so + sd * tc);
  float beat = time / 40., ph0 = fract(beat), ph1 = fract(beat + .5), mixed = abs(2. * ph0 - 1.);
  if (t1 > t0){
    float dt = max((t1 - t0) / 36., .0035), t = t0 + dt * grain(gl_FragCoord.xy + 5.588238 * mod(frame, 64.)), lod = max(0., log2(max(tc, .02) / (res.y * zoom) * size * .5) - .4);
    for (int i = 0; i < 36; i++){
      if (t > t1) break;
      vec3 p = ro + rd * t; float r = length(p.xz), sway = sin(time * .07 + r * 7.) * .008;
      vec2 at = vec2(p.x - p.z * sway, p.z + p.x * sway) + p.y * vec2(.12, .09); float w = whirl(r) * 40.;
      vec4 m = mix(textureLod(map, turn(at, w * (ph0 - .5)) * .5 + .5, lod), textureLod(map, turn(at, w * (ph1 - .5)) * .5 + .5, lod), mixed);
      float h = (p.y - (m.g - .5) * .012) / (m.r * .004 + .0035), d = m.r * exp(-.5 * h * h);
      vec3 lit = mix(CREAM, PALE, smoothstep(.03, .42, r)) * m.b * exp(r * -4.2) * 1.5 + YOUNG * m.a * exp(r * -1.8) * .5;
      glow += lit * exp(abs(p.y) / -.016) * (1. - p.y * p.y / .0025) * 32. * smoothstep(.98, .7, r) * dt * seen;
      seen *= exp(REDDEN * d * dt * -230.); if (t < tc) seenCore = seen; t += dt;
      if (seen.r < .01) break;
    }
  }
  float bulge = pow(1. / (pow(core / .042, 2.) + 1.), 1.35) * 1.5, halo = .05 / (pow(core / .16, 2.) + 1.) * smoothstep(.58, .2, core);
  glow += CREAM * (bulge * smoothstep(.58, .3, core) + halo) * seenCore;
  float mist = clamp(dot(glow, vec3(1.)) * 2., 0., .8);
  light = mix(vec4(min(glow, vec3(12.)) * 2.1 * show, mix(1., seen.g * (1. - mist), show)), texelFetch(oldLight, ivec2(gl_FragCoord.xy), 0), keep); path = vec4(0., 0., 0., 1.);
}`

// 점을 화면에 놓는다. 별과 글이 함께 쓴다.
const PLACE = (shade) => `#version 300 es
precision highp float;
uniform vec2 off; uniform float far, reach, el, roll, zoom, az, time, show, dot1, power, swell; ${shade}
vec4 put(vec3 P, out float depth){
  float c = cos(el), s = sin(el), ca = cos(az), sa = sin(az), cr = cos(roll), sr = sin(roll);
  vec3 q = vec3(P.x * ca + P.z * sa, P.y, P.z * ca - P.x * sa - reach) - far * vec3(0., s, c); depth = dot(q, vec3(0., -s, -c));
  vec2 u = vec2(q.x, q.y * c - q.z * s) * zoom / max(depth, 1e-4); u = vec2(u.x * cr - u.y * sr, u.x * sr + u.y * cr) + off;
  return depth < .004 ? vec4(9., 9., 0., 1.) : vec4(u * 2. * vec2(res.y / res.x, 1.), 0., 1.);
}`
const STARS = (shade) => `${PLACE(shade)}
in vec4 a; in float heat; out vec3 tint; ${WHIRL}
void main(){
  float depth, age = fract(time / 24. + fract(float(gl_VertexID) * .7548777)), go = -whirl(length(a.xz)) * 24. * (age - .5), gc = cos(go), gs = sin(go);
  gl_Position = put(vec3(a.x * gc - a.z * gs, a.y, a.x * gs + a.z * gc), depth); float px = 1. / (res.y * zoom), want = mix(.0014, .010, pow(a.w, 1.5)), size = min(max(want, depth * px * 1.5 * dot1), depth * px * 16. * dot1), dimmer = min(1., want / size);
  float id = fract(float(gl_VertexID) * .61803), tw = 1. + .18 * sin(time * (.25 + id * .8) + id * 60.);
  vec3 c = heat < .5 ? mix(vec3(1., .78, .54), vec3(.93, .94, 1.), heat * 2.) : mix(vec3(.93, .94, 1.), vec3(.4, .6, 1.), heat * 2. - 1.);
  tint = c * exp(a.w * 4.6) * power * dimmer * dimmer * tw * min(1., 6. * min(age, 1. - age)) * show * shadeAt(gl_Position.xy * .5 + .5); gl_PointSize = depth < .004 || max(tint.r, tint.b) < .003 ? 0. : max(1., size / (depth * px));
}`
const NOTES = (shade) => `${PLACE(shade)}
in vec4 a; in vec2 state; out vec3 tint;
void main(){
  float depth; gl_Position = put(a.xyz, depth); float tw = 1. + .1 * sin(time * (.5 + a.w) + a.w * 60.);
  float close = mix(1., clamp(far / max(depth, .01), .55, 2.2), swell), front = mix(1., .3 + .7 * smoothstep(-.25, .25, far - depth), swell * (1. - state.y)); // 앞쪽 별은 크고 뒤쪽 별은 흐리다
  tint = front * mix(vec3(1., .76, .56), vec3(1., .82, .64), state.y) * (state.x * tw * .62 + state.y * 2.2) * show * max(shadeAt(gl_Position.xy * .5 + .5), .3 * state.y); gl_PointSize = (8. + 5. * min(state.x, 1.6) + 18. * state.y) * dot1 * close;
}`
const DISC = `#version 300 es
precision highp float; in vec3 tint; out vec4 o; void main(){ float d = length(gl_PointCoord - .5) * 2.; o = vec4(1. - exp(-tint * max(exp(-5. * d * d) - .0067, 0.)), 0.); }`
const BEAD = `#version 300 es
precision highp float; in vec3 tint; out vec4 o; void main(){ float d = length(gl_PointCoord - .5) * 2.; o = vec4(1. - exp(-tint * max(exp(-60. * d * d) * 2.6 + exp(-6. * d) * .5 - .0014, 0.)), 0.); }`

const mulberry32 = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

function scatter(count, chart) {
  const rnd = mulberry32(7), data = new Float32Array(count * 5), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd())
  const lum = () => Math.min(1, -Math.log10(1 - rnd()) / 5) // 밝은 별은 드물다
  const radius = (k) => { let r; do r = -Math.log((1 - rnd()) * (1 - rnd())) * k; while (r > .96 || r < .02); return r }
  const onChart = (k, channel, floor) => { for (;;) { const r = radius(k), t = rnd() * TAU, x = r * Math.cos(t), z = r * Math.sin(t); if (rnd() < floor + chart(x, z, channel)) return [x, z] } }
  const ball = (r, flat) => { const c = rnd() * 2 - 1, t = rnd() * TAU, s = Math.sqrt(1 - c * c); return [r * s * Math.cos(t), r * c * flat, r * s * Math.sin(t)] }
  const nests = Array.from({ length: 420 }, () => { const [x, z] = onChart(.34, 3, 0); return [x, gauss() * .008, z, .002 + .009 * rnd() ** 3] })
  const old = () => { const [x, z] = onChart(.2, 2, .15); return [x, gauss() * .02, z, lum() * .75, .05 + .4 * rnd()] }
  const young = () => { const [x, z] = onChart(.3, 3, .01); return [x, gauss() * .01, z, lum(), .55 + .45 * rnd()] }
  const nest = () => { const [x, y, z, r] = nests[Math.floor(rnd() ** 1.5 * nests.length)]; return [x + gauss() * r, y + gauss() * r * .6, z + gauss() * r, lum() * 1.1, .75 + .25 * rnd()] }
  for (let i = 0; i < count; i++) {
    const k = rnd(), s = k < .05 ? [...ball(Math.min(.4, -Math.log(1 - rnd()) * .07), .7), lum() * .6, .15 * rnd()] : k < .47 ? old() : k < .85 ? young() : k < .97 ? nest() : [...ball(.98 * rnd() ** .7, .45), lum() * .6, .3 * rnd()]
    s[3] = Math.min(1, s[3]) * (1 - .35 * chart(s[0], s[2], 0)) // 먼지 뒤의 별은 어둡다
    data.set(s, i * 5)
  }
  return data
}

export function createGalaxy({ gl, program, set, bind, texture, target, draw, shade }) {
  const small = innerWidth < 821, size = small ? 512 : 1024, count = small ? 26000 : 70000, SMALL = 256
  const bake = program(MAP), paint = (n) => { const t = texture(n, n, gl.RGBA8, gl.UNSIGNED_BYTE, gl.CLAMP_TO_EDGE), f = target(t); gl.viewport(0, 0, n, n); set(bake, { res: [n, n] }); draw(); return { t, f } }
  const chartImage = paint(SMALL), pixels = new Uint8Array(SMALL * SMALL * 4)
  gl.readPixels(0, 0, SMALL, SMALL, gl.RGBA, gl.UNSIGNED_BYTE, pixels); gl.deleteFramebuffer(chartImage.f); gl.deleteTexture(chartImage.t)
  const chart = (x, z, channel) => pixels[(Math.min(SMALL - 1, Math.floor((x * .5 + .5) * SMALL)) + Math.min(SMALL - 1, Math.floor((z * .5 + .5) * SMALL)) * SMALL) * 4 + channel] / 255
  const map = paint(size); gl.deleteFramebuffer(map.f); gl.bindTexture(gl.TEXTURE_2D, map.t); gl.generateMipmap(gl.TEXTURE_2D)

  const dust = program(DUST), stars = program(DISC, STARS(shade), ['a', 'heat']), beads = program(BEAD, NOTES(shade), ['a', 'state'])
  const cloud = (data, parts, usage) => {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer(), stride = parts.reduce((a, b) => a + b) * 4
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    let at = 0; parts.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at); at += n * 4 })
    gl.bindVertexArray(null)
    return { vao, buffer, n: data.length / (stride / 4) }
  }
  const sky = cloud(scatter(count, chart), [4, 1], gl.STATIC_DRAW), core = cloud(new Float32Array([0, 0, 0, .3, 1, .6]), [4, 2], gl.STATIC_DRAW)
  let notes = null, data = null, goal = [], pose = null

  return {
    // 올린 순서대로 중심에서 바깥으로, 두 나선팔에 번갈아 놓는다
    seat(n) {
      if (notes?.n === n) return
      const rnd = mulberry32(11); data = new Float32Array(n * 6); goal = Array.from({ length: n }, () => [1, 0])
      if (notes) { gl.deleteBuffer(notes.buffer); gl.deleteVertexArray(notes.vao) }
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0; let best = -1
        for (let k = 0; k < 7; k++) { // 여러 자리 가운데 팔이 가장 밝은 곳
          const r = .15 + .53 * t ** .9 + (rnd() - .5) * .03, a = Math.log(r) / PITCH + PHASE + (i % 2) * Math.PI + (rnd() - .5) * .9, x = r * Math.cos(a), z = r * Math.sin(a), v = chart(x, z, 3) + chart(x, z, 2) * .3 + rnd() * .15
          if (v > best) { best = v; data.set([x, (rnd() - .5) * .012, z, rnd(), 0, 0], i * 6) }
        }
      }
      notes = cloud(data, [4, 2], gl.DYNAMIC_DRAW)
    },
    // 다 함께 있을 때는 은은하게, 주제를 고르면 그 글만 조금 더 밝게. lit: 글마다 밝힐지, over: 가리키고 있는 글
    light(lit, over) { goal = goal.map((_, i) => [lit ? (lit[i] ? 1.6 : .12) : 1, i === over ? 1 : 0]) },
    // 밝기를 서서히 옮긴다. 아직 바뀌는 중이면 true
    ease(dt) {
      if (!notes) return false
      let most = 0; const k = 1 - Math.exp(-7 * dt)
      goal.forEach((g, i) => { for (let j = 0; j < 2; j++) { const d = g[j] - data[i * 6 + 4 + j]; data[i * 6 + 4 + j] += d * k; most = Math.max(most, Math.abs(d)) } })
      if (most < .004) return false
      gl.bindBuffer(gl.ARRAY_BUFFER, notes.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
      return true
    },
    settle() { this.ease(1e3) },
    haze(values, oldLight) { set(dust, { ...values, size }); bind(dust, { map: map.t, oldLight }); draw() },
    points(values, f) {
      pose = values; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      const show = arriving(f)
      if (show > 0) {
        set(stars, { ...values, show, power: small ? .42 : .3 }); gl.bindVertexArray(sky.vao); gl.drawArrays(gl.POINTS, 0, sky.n)
        if (notes) { set(beads, { ...values, show: smooth(.8, 1, f), swell: 1 }); gl.bindVertexArray(notes.vao); gl.drawArrays(gl.POINTS, 0, notes.n) }
      }
      if (spark(f) > 0) { set(beads, { ...values, show: spark(f) * 2.4, swell: 0 }); gl.bindVertexArray(core.vao); gl.drawArrays(gl.POINTS, 0, 1) }
      gl.bindVertexArray(null); gl.disable(gl.BLEND)
    },
    // 글이 놓인 화면의 자리. 0에서 1 사이이고 왼쪽 위가 0이다. 세 번째 값은 카메라 쪽으로 얼마나 나와 있는지다.
    where(i, at = pose) {
      if (!at || !data) return null
      const { el, roll, zoom, az, far, reach, off, res } = at, c = Math.cos(el), s = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az), cr = Math.cos(roll), sr = Math.sin(roll), [x, y, z] = data.subarray(i * 6)
      const qx = x * ca + z * sa, qy = y - far * s, near = z * ca - x * sa, qz = near - reach - far * c, depth = -qy * s - qz * c, u = qx * zoom / depth, v = (qy * c - qz * s) * zoom / depth
      return [(u * cr - v * sr + off[0]) * res[1] / res[0] + .5, .5 - (u * sr + v * cr + off[1]), near / Math.hypot(x, z)]
    },
    radius: (i) => Math.hypot(data[i * 6], data[i * 6 + 2]),
    angle: (i) => Math.atan2(data[i * 6 + 2], data[i * 6]),
    get count() { return notes?.n ?? 0 },
    lit: (i) => goal[i]?.[0] >= 1,
  }
}
