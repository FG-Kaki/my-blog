// 노트 화면의 은하. 블랙홀에서 아주 멀리 물러나면 보인다. 별 가운데 일부가 실제 글이다.
// 나선팔과 먼지의 수식은 HopeAndDreams의 은하에서 가져왔다. 데이터 파일 없이 처음 한 번 그래픽 카드로 계산한다.
const PITCH = .3, PHASE = .6, TAU = Math.PI * 2 // 나선팔이 감긴 정도와 방향
export const DISTANCE = 1.9 // 은하 반지름을 1로 볼 때 카메라까지의 거리. 가까울수록 앞뒤가 뚜렷하다

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
export const arriving = (f) => smooth(.5, .86, f) // 은하가 드러나는 정도
export const spark = (f) => smooth(.3, .47, f) * (1 - smooth(.55, .95, f)) // 블랙홀이 줄어들어 생긴 점

// 은하는 안쪽이 바깥쪽보다 빨리 돈다. 팔이 풀어지지 않도록 조금 돌린 모습 둘을 번갈아 겹친다.
const WHIRL = `float whirl(float r){ return .045 * (.5 / (r + .2) - .71); }`

const CLOUDS = `float hash(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z * 7.31); }
float one(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float noise(vec3 p, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < n; i++){ s += one(p) * a; t += a; p = p * 2.03 + vec3(11.3, 5.7, 7.1); a *= .5; } return s / t; }
float vein(vec3 p, float sharp){ float s = 0., a = .55, t = 0., k = 1.; for (int i = 0; i < 6; i++){ float v = pow(1. - abs(one(p) * 2. - 1.), sharp) * k; s += v * a; t += a; k = clamp(v * 1.8 + .15, 0., 1.); p = p * 2.13 + vec3(17.3, 9.1, 4.7); a *= .62; } return s / t; }
`

// 글 하나를 가까이서 본 천체. 종류마다 따로 준비해서 필요한 것만 쓴다. heat는 색(붉은 별 0에서 푸른 별 1까지), seed는 글마다 다른 무늬.
// 무늬는 미리 만든 64칸짜리 덩어리 vol에서 읽는다. 식으로 계산하면 준비하는 데 10초가 넘게 걸린다.
const EMBER = `
vec3 ember(float v){ // 어두운 곳, 보통, 밝은 곳의 색
  vec3 lo = heat < .5 ? mix(vec3(.34, .015, .002), vec3(.46, .09, .008), heat * 2.) : mix(vec3(.46, .09, .008), vec3(.03, .10, .46), heat * 2. - 1.);
  vec3 mid = heat < .5 ? mix(vec3(1., .16, .03), vec3(1., .44, .09), heat * 2.) : mix(vec3(1., .44, .09), vec3(.22, .46, 1.), heat * 2. - 1.);
  vec3 hi = heat < .5 ? mix(vec3(1., .50, .22), vec3(1., .80, .44), heat * 2.) : mix(vec3(1., .80, .44), vec3(.66, .82, 1.), heat * 2. - 1.);
  return mix(mix(lo, mid, smoothstep(0., .5, v)), hi, smoothstep(.55, 1.3, v)) * (.05 + 1.15 * v);
}`
const WISP = `
float wisp(vec3 p){ float s = 0., a = .6, k = 1.; for (int i = 0; i < 3; i++){ float v = 1. - abs(one(p) * 2. - 1.); v *= v * v * k; s += v * a; k = clamp(v * 1.8 + .2, 0., 1.); p = p * 2.13 + vec3(17.3, 9.1, 4.7); a *= .6; } return s; }
// 축을 따라 뻗은 빛줄기. x: 줄기까지의 거리, y: 가운데에서 잰 길이
vec2 along(vec3 o, vec3 d, vec3 m){ float c = dot(d, m); vec3 n = cross(d, m); return vec2(abs(dot(o, n)) / max(length(n), .001), (dot(o, m) - dot(o, d) * c) / max(1. - c * c, .001)); }`
const BODIES = [
  // 0 항성
  [`${EMBER}
vec3 boil(vec3 n, float mu){
  float a = time * .012 + seed * 6.28, c = cos(a), s = sin(a), slow = time * .02; vec3 m = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c), own = vec3(seed * 91., seed * 47., seed * 23.);
  vec3 q = m * (2.4 + 1.4 * fract(seed * 7.3)) + own, w = vec3(noise(q * 1.6 + slow, 3), noise(q * 1.6 + 19. - slow, 3), noise(q * 1.6 + 41., 3)) - .5;
  float cells = 1. - vein(m * 24. + w * 4. + own + slow * 3., 1.6), fine = noise(m * 60. + w * 6. + own - slow * 4., 3), busy = smoothstep(.5, .72, noise(q * 1.1 + 7., 3)); // busy: 불길이 몰려 있는 곳
  float arcs = pow(vein(q * 3.4 + w * 3.4 + slow * .6, 4.), 1.5), dark = smoothstep(.45, .8, vein(q * 1.3 + w * 2. + 60., 5.)) * (1. - busy);
  float v = (.17 + .32 * cells * (.35 + 1.3 * fine) + (.25 + 1.9 * busy) * arcs + .20 * busy) * (1. - .45 * dark), rim = 1. - mu;
  return ember(v + .10 * rim + .42 * pow(rim, 4.)) * 1.25; // 가장자리는 밝아지면서 바깥 불빛으로 이어진다
}
vec3 crown(vec3 n, float b){ // 가장자리 밖의 빛과 불길
  float up = b - 1., slow = time * .03; vec3 own = vec3(seed * 91., seed * 47., seed * 23.);
  float ray = noise(n * 3.2 + own + up * .35 - slow * .3, 4), lick = vein(n * 6. + own + vec3(0., up * 3. - slow, 0.), 3.);
  return ember(.62) * (exp(up * -14.) * 1.1 + exp(up * -2.4) * .42 * smoothstep(.25, .8, ray) + .035 / (b * b)) + ember(.85) * pow(lick, 1.5) * exp(up * -13.) * 2.6;
}`, `if (b < 1.){ float up = sqrt(1. - b * b); it = vec4(boil((so + rd * (mid - up)), up), 1.); } else it = vec4(crown(miss / b, b) * smoothstep(9., 3., b), 0.);`],
  // 1 먼지 원반을 두른 어린 별
  [`${EMBER}${WISP}
vec4 cradle(vec3 o, vec3 d, vec3 axis, vec3 U, vec3 V){ // 먼지 원반을 두른 어린 별
  float tc = -dot(o, d), b = length(o + d * tc), R = .085; vec3 c = ember(1.1) * (.026 / (b * b + .006) + .12 * exp(b * -2.6)); float solid = 0.;
  float ball = smoothstep(R, R * .8, b); c += mix(ember(1.2), vec3(1., .93, .82), .6) * ball * (1.5 + 2.5 * sqrt(max(0., 1. - b * b / (R * R)))); solid = ball;
  float t = -dot(o, axis) / dot(d, axis); vec3 p = o + d * t; float r = length(p);
  if (r > .24 && r < 1.5){
    vec2 q = vec2(dot(p, U), dot(p, V)) / r; float a = time * .02, ca = cos(a), sa = sin(a); q = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca); float own = seed * 60.;
    float gaps = smoothstep(.34, .56, one(vec3(r * 11. + own, 3., 5.))) * .75 + .25, grain0 = noise(vec3(r * 30. + own, q * 2.2), 4), clump = noise(vec3(p.x, p.y, p.z) * 5. + own, 4);
    float n = gaps * (.35 + 1.1 * grain0) * (.55 + .9 * clump) * smoothstep(.24, .36, r) * smoothstep(1.5, .95, r), cover = clamp(n * 1.25, 0., .95);
    vec3 lit = ember(clamp(1.15 - r * .62, .16, 1.)) * n * (.24 / (r * r) + .16) * 1.7 + vec3(.5, .3, .34) * n * .05;
    if (t < tc || solid < .5){ c = lit + c * (1. - cover * (t < tc ? 1. : .5)); solid = max(solid * (1. - cover), cover); }
  }
  vec2 j = along(o, d, axis); float s = abs(j.y), w = .018 + .05 * s;
  c += vec3(.34, .56, 1.) * exp(-j.x * j.x / (w * w)) * smoothstep(.16, .42, s) * exp(s * -.95) * (.35 + 1.9 * noise(vec3(s * 7. - time * .12, sign(j.y) * 3., seed * 30.), 3)) * .9 * (1. - .8 * solid);
  return vec4(c, solid);
}`, `it = cradle(so, rd, axis, U, V);`],
  // 2 가스 껍질에 싸인 백색왜성
  [`${WISP}
vec4 shroud(vec3 o, vec3 d, vec3 axis, float dither){ // 가스 껍질에 싸인 백색왜성
  float tc = -dot(o, d), b = length(o + d * tc); vec3 c = vec3(.8, .9, 1.) * (.0022 / (b * b + .0005) + .05 * exp(b * -5.)), own = vec3(seed * 91., seed * 47., seed * 23.); float thick = 0.;
  if (b < 1.6){
    float h = sqrt(2.56 - b * b), dt = 2. * h / 14.; vec3 inner = mix(vec3(.10, .62, .60), vec3(.16, .42, .95), fract(seed * 5.1)), outer = mix(vec3(1., .30, .10), vec3(1., .24, .26), fract(seed * 8.7));
    for (int i = 0; i < 14; i++){
      vec3 p = o + d * (tc - h + dt * (float(i) + dither)); float up = dot(p, axis), side = length(p - axis * up), pinch = 1. + .55 * exp(up * up * -7.) , r = length(vec2(side * pinch, up * .74)); if (r > 1.42 || r < .22) continue; // 가스가 없는 곳은 건너뛴다
      float warp = noise(p * 1.9 + own, 2) - .5, f = wisp(mix(p * 4.4, p / max(length(p), .2) * 5.2, .6) + own + warp * 1.6) * (.4 + 1.1 * one(p * 3.4 + own + 9.)); r += warp * .24;
      float one1 = (r - .60) / .085, two = (r - .93) / .15, e1 = exp(-one1 * one1) * (.10 + 2.0 * f), e2 = exp(-two * two) * (.03 + 1.1 * f + 3.4 * f * f * f), haze = smoothstep(.62, .1, r) * .07;
      c += (inner * (e1 * 1.25 + haze) + mix(outer * vec3(1., 1.7, 1.5), outer * vec3(.8, .55, .7), smoothstep(.75, 1.2, r)) * e2 * 1.1) * dt; thick += (e1 + e2) * dt;
    }
  }
  return vec4(c, min(.75, thick * .5));
}`, `it = shroud(so, rd, axis, grain(gl_FragCoord.xy + 5.588238 * mod(frame, 64.)));`],
  // 3 빛줄기를 돌리는 펄서
  [`${WISP}
vec4 beacon(vec3 o, vec3 d, vec3 axis, vec3 U, vec3 V){ // 빛줄기를 돌리는 펄서
  float tc = -dot(o, d), b = length(o + d * tc), turn1 = time * .42 + seed * 6.28; vec3 ice = mix(vec3(.30, .52, 1.), vec3(.52, .42, 1.), fract(seed * 4.3)), c = vec3(.82, .9, 1.) * (.0028 / (b * b + .0007) + .03 * exp(b * -6.));
  vec3 m = normalize(axis * .80 + (U * cos(turn1) + V * sin(turn1)) * .60); vec2 j = along(o, d, m); float s = abs(j.y), w = .010 + .085 * s, k = j.x / w;
  c += mix(vec3(.85, .92, 1.), ice, smoothstep(0., .9, s)) * exp(-k * k) * smoothstep(.02, .12, s) * exp(s * -.85) * (.012 / (w + .008) + .32) * (.7 + .6 * noise(vec3(s * 5. - time * .9, k, seed * 30.), 3));
  float t = -dot(o, axis) / dot(d, axis); vec3 p = o + d * t; float r = length(p);
  if (r < 1.7){ // 바깥으로 퍼지는 바람의 물결
    float n = noise(p * 2.4 + seed * 50., 4), f = wisp(p * 3.6 + seed * 20. - time * .015), wave = pow(.5 + .5 * sin(r * 27. - time * .5 + n * 3.4), 4.), body = exp(-pow((r - .58) / .33, 2.));
    c += ice * body * (.05 + .75 * wave * smoothstep(.25, .75, n) + .16 * n * n + .16 * f * f) * smoothstep(.12, .3, r) + mix(ice, vec3(1., .45, .4), .7) * exp(-pow((r - 1.15) / .24, 2.)) * f * f * .32;
  }
  return vec4(c, 0.);
}`, `it = beacon(so, rd, axis, U, V);`],
  // 4 부풀어 오른 적색거성. 몇 개 안 되는 거대한 대류 덩어리 때문에 둥글지 않고, 가장자리가 흐려지며 먼지를 흘린다
  [`${EMBER}${WISP}
vec4 giant(vec3 miss, vec3 rd, float b){
  vec3 own = vec3(seed * 91., seed * 47., seed * 23.), side = miss / max(b, .001); float slow = time * .012;
  float R = .95 + .17 * (noise(side * 1.5 + own + slow, 2) - .5) + .035 * (noise(side * 5. + own - slow, 2) - .5), up = b / R - 1.;
  // 바깥으로 흘러나간 먼지. 한쪽으로 치우쳐 있다
  float lean = smoothstep(.30, .72, one(side * 1.3 + own + 31.)), smoke = wisp(side * 3.2 + vec3(b * 1.1 - slow * 2.) + own) * (.4 + 1.1 * one(miss * 3.6 + own + 5.));
  vec3 c = ember(.46) * (exp(max(up, 0.) * -9.) * .95 + exp(max(up, 0.) * -2.2) * (.05 + .85 * lean * smoke)) + vec3(.42, .10, .05) * lean * smoke * exp(-pow((b - 1.5) / .42, 2.)) * .8;
  if (up >= 0.) return vec4(c, 0.);
  float mu = sqrt(1. - pow(b / R, 2.)); vec3 n = side * (b / R) - rd * mu, q = n * 1.25 + own;
  vec3 w = vec3(noise(q * 1.7 + slow * 2., 3), noise(q * 1.7 + 19. - slow * 2., 3), noise(q * 1.7 + 41., 3)) - .5;
  float cell = noise(q * 1.5 + w * 1.5 + slow, 3), lane = vein(q * 1.7 + w * 1.3 + 60., 3.), fine = noise(n * 15. + w * 9. + own + slow * 4., 4), silk = vein(n * 5. + w * 5. + own - slow * 2., 2.2), hot = smoothstep(.40, .80, cell);
  float v = (.33 + .62 * hot + .34 * (fine - .5) + .42 * silk * (.35 + hot)) * (1. - .38 * smoothstep(.3, .75, lane) * (1. - hot) * smoothstep(.2, .7, mu)) * (.90 + .26 * mu), edge = smoothstep(0., .55, mu);
  return vec4(mix(c, ember(v) * 1.3, edge), edge);
}`, `it = giant(miss, rd, b);`],
  // 5 서로 도는 쌍성. 큰 별이 눈물방울처럼 당겨져, 작고 뜨거운 별의 원반으로 가스가 흘러든다
  [`${EMBER}
float drop(vec3 p, vec3 A, vec3 h){ vec3 v = p - A; float l = length(v); return l - .47 * (1. + .42 * pow(max(dot(v, h) / max(l, .001), 0.), 7.)); }
vec4 pair(vec3 o, vec3 d, vec3 axis, vec3 U, vec3 V){
  float turn = time * .055 + seed * 6.28; vec3 h = U * cos(turn) + V * sin(turn), k = cross(axis, h), A = h * -.46, B = h * .66, own = vec3(seed * 91., seed * 47., seed * 23.);
  float tm = -dot(o, d), t = tm - 1.6, least = 9., hit = 1e9; vec3 c = vec3(0.); float solid = 0.;
  for (int i = 0; i < 26; i++){ float s = drop(o + d * t, A, h); least = min(least, s); if (s < .003){ hit = t; break; } t += s * .8; if (t > tm + 1.6) break; }
  vec3 b1 = o - B; float tb = -dot(b1, d), far1 = length(b1 + d * tb), Rb = .062;
  if (hit < 1e8){
    vec3 p = o + d * hit, n = normalize(p - A), m = vec3(dot(n, h), dot(n, k), dot(n, axis)); float mu = max(0., -dot(n, d)), lit = pow(max(0., dot(normalize(B - p), n)), 1.5), slow = time * .02;
    vec3 w = vec3(noise(m * 3. + own + slow, 3), noise(m * 3. + own + 19. - slow, 3), noise(m * 3. + own + 41., 3)) - .5;
    float cells = 1. - vein(m * 11. + w * 3. + own + slow * 2., 1.7), arcs = pow(vein(m * 3.4 + w * 3. + own, 4.), 1.4), v = .16 + .42 * cells * (.4 + 1.2 * noise(m * 28. + own, 2)) + .75 * arcs;
    c = ember(v * (.5 + .6 * mu) + .30 * lit + .35 * pow(1. - mu, 4.)) * 1.2 + vec3(.45, .62, 1.) * lit * .22; solid = 1.;
  } else c += ember(.6) * (exp(least * -16.) * .9 + exp(least * -4.) * .16);
  // 작은 별
  float open = tb < hit ? 1. : 0., ball = smoothstep(Rb, Rb * .75, far1) * open;
  c += vec3(.55, .74, 1.) * (.011 / (far1 * far1 + .003) + .20 * exp(far1 * -3.6)) * mix(.12, 1., open); c = mix(c, vec3(6., 6.6, 7.4), ball); solid = max(solid, ball);
  // 두 별이 도는 면에 놓인 가스: 큰 별에서 흘러나온 줄기와 작은 별을 두른 원반
  float tp = -dot(o, axis) / dot(d, axis); vec3 p = o + d * tp, q = p - B; float x = dot(q, h), y = dot(q, k), r = length(q);
  if (tp < hit && r < 1.2){
    float a = atan(y, x), run = time * .25, swirl = a + log(max(r, .02)) * 2.6 + run / (.4 + r * 3.); vec2 e = vec2(cos(swirl), sin(swirl));
    float n1 = noise(vec3(e * 1.6, r * 16.) + own, 4), n = smoothstep(.10, .15, r) * smoothstep(.40, .27, r) * (.25 + 1.5 * n1 * n1 * 1.6);
    vec3 warm = mix(vec3(.72, .84, 1.), ember(.95), smoothstep(.12, .34, r));
    float s = clamp((x + .52) / .46, 0., 1.), mid = -.30 * s * s, wide = .050 - .020 * s, flow = exp(-pow((y - mid) / wide, 2.)) * smoothstep(-.56, -.46, x) * smoothstep(.10, -.10, x) * (.35 + 1.2 * noise(vec3(x * 9. - run * 3., y * 22., 3.) + own, 3));
    float front = tp < tb ? 1. : 1. - ball, cover = clamp(n * .9 + flow * .7, 0., .85) * front;
    c = c * (1. - cover) + (warm * n * 1.5 + ember(1.) * flow * 1.3) * front; solid = max(solid * (1. - cover), cover);
  }
  return vec4(c, solid);
}`, `it = pair(so, rd, axis, U, V);`],
]
// 카메라에서 나가는 빛의 길. 은하와 천체가 함께 쓴다.
const RAY = `
vec3 spin(vec3 d, float c, float s){ return vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c); }
void ray(out vec3 ro, out vec3 rd){
  vec2 uv = (gl_FragCoord.xy + jit - .5 * res) / res.y - off; float cr = cos(roll), sr = sin(roll), s = sin(el), c = cos(el), ca = cos(az), sa = sin(az); uv = vec2(uv.x * cr + uv.y * sr, uv.y * cr - uv.x * sr);
  ro = at + spin(far * vec3(0., s, c), ca, sa); rd = spin(normalize(vec3(uv.x, uv.y * c - s * zoom, -uv.y * s - c * zoom)), ca, sa);
}`
const BODY = ([shape, look]) => `#version 300 es
precision highp float; precision highp sampler3D;
uniform vec3 at, sun; uniform vec2 res, off, jit; uniform float sunR, sunShow, heat, seed, stand, far, el, roll, zoom, az, time, frame; uniform sampler3D vol; out vec4 o;
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float one(vec3 p){ vec3 i = floor(p), f = fract(p); return textureLod(vol, (i + f * f * (3. - 2. * f) + .5) / 64., 0.).r; }
float noise(vec3 p, int n){ float s = 0., a = .5, t = 0.; for (int i = 0; i < n; i++){ s += one(p) * a; t += a; p = p * 2.03 + vec3(11.3, 5.7, 7.1); a *= .5; } return s / t; }
float vein(vec3 p, float sharp){ float s = 0., a = .55, t = 0., k = 1.; for (int i = 0; i < 6; i++){ float v = pow(1. - abs(one(p) * 2. - 1.), sharp) * k; s += v * a; t += a; k = clamp(v * 1.8 + .15, 0., 1.); p = p * 2.13 + vec3(17.3, 9.1, 4.7); a *= .62; } return s / t; }
${RAY}${shape}
void main(){
  vec3 ro, rd; ray(ro, rd); vec3 so = (ro - sun) / sunR; float mid = -dot(so, rd); vec3 miss = so + rd * mid; float b = length(miss); vec4 it = vec4(0.);
  if (mid > 0. && b < 9.){
    float way = seed * 6.28; vec3 axis = spin(normalize(vec3(.42 * sin(way * 3.), .86, .40 + .16 * cos(way * 5.))), cos(stand), sin(stand)), U = normalize(cross(axis, vec3(.31, .12, .94))), V = cross(axis, U);
    ${look}
  }
  o = vec4(it.rgb * smoothstep(9., 4., b) * sunShow, 1. - it.a * sunShow);
}`

// 위에서 본 은하. r: 먼지, g: 먼지층의 높낮이, b: 오래된 별빛, a: 젊은 별무리
const MAP = `#version 300 es
precision highp float; uniform vec2 res; out vec4 o;
${CLOUDS}float bump(float v, float at, float w){ v = (v - at) / w; return exp(-v * v); }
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
uniform vec3 at, sun; uniform vec2 res, off, jit; uniform float dive, sunShow, far, el, roll, zoom, az, time, frame, keep, show, size; uniform sampler2D map, oldLight, body;
layout(location=0) out vec4 light; layout(location=1) out vec4 path;
const vec3 REDDEN = vec3(.62, 1., 1.45), CREAM = vec3(1., .6, .36), PALE = vec3(.74, .74, .8), YOUNG = vec3(.42, .6, 1.);
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
${WHIRL}
vec2 turn(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
${RAY}
void main(){
  vec3 ro, rd; ray(ro, rd);
  vec3 half3 = vec3(.99, .05, .99), inv = 1. / rd, a = (-half3 - ro) * inv, b = (half3 - ro) * inv, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(hi.x, min(hi.y, hi.z)); vec3 seen = vec3(1.), glow = vec3(0.), seenCore = vec3(1.);
  vec3 q3 = vec3(1., 1.5, 1.), so = ro * q3, sd = rd * q3; float tc = -dot(so, sd) / dot(sd, sd), core = length(so + sd * tc);
  float beat = time / 40., ph0 = fract(beat), ph1 = fract(beat + .5), mixed = abs(2. * ph0 - 1.);
  vec4 near = sunShow > 0. ? texelFetch(body, ivec2(gl_FragCoord.xy), 0) : vec4(0., 0., 0., 1.); vec3 star = near.rgb; float open = near.a;
  if (t1 > t0 && !(dive > .97 && open < .02)){ // 별에 가려진 곳은 뒤를 그리지 않는다
    float g0 = grain(gl_FragCoord.xy + 5.588238 * mod(frame, 64.)), bend = 1. + 1.6 * dive, dt = max((t1 - t0) / 36., .0035), t = t0 + dt * g0, lod = max(0., log2(max(tc, .02) / (res.y * zoom) * size * .5) - .4);
    for (int i = 0; i < 36; i++){
      if (dive > .01){ float k0 = float(i) / 36., k1 = float(i + 1) / 36.; t0 = max(t0, 0.); float e0 = pow(k0, bend), e1 = pow(k1, bend), L = t1 - t0; dt = (e1 - e0) * L; t = t0 + (e0 + (e1 - e0) * g0) * L; lod = max(0., log2(max(t, .001) / (res.y * zoom) * size * .5) - .4); } // 가까이 갈수록 앞쪽을 촘촘히 본다
      if (t > t1) break;
      vec3 p = ro + rd * t; float r = length(p.xz), sway = sin(time * .07 + r * 7.) * .008;
      vec2 at = vec2(p.x - p.z * sway, p.z + p.x * sway) + p.y * vec2(.12, .09); float w = whirl(r) * 40.;
      vec4 m = mix(textureLod(map, turn(at, w * (ph0 - .5)) * .5 + .5, lod), textureLod(map, turn(at, w * (ph1 - .5)) * .5 + .5, lod), mixed);
      float h = (p.y - (m.g - .5) * .012) / (m.r * .004 + .0035), d = m.r * exp(-.5 * h * h), clear = mix(1., smoothstep(.02, .22, length(p - sun)), dive); d *= clear;
      vec3 lit = mix(CREAM, PALE, smoothstep(.03, .42, r)) * m.b * exp(r * -4.2) * 1.5 + YOUNG * m.a * exp(r * -1.8) * .5;
      glow += lit * exp(abs(p.y) / -.016) * (1. - p.y * p.y / .0025) * 32. * smoothstep(.98, .7, r) * clear * dt * seen;
      seen *= exp(REDDEN * d * dt * -230.); if (t < tc) seenCore = seen; t += dt;
      if (seen.r < .01) break;
    }
  }
  float bulge = pow(1. / (pow(core / .042, 2.) + 1.), 1.35) * 1.5, halo = .05 / (pow(core / .16, 2.) + 1.) * smoothstep(.58, .2, core);
  glow *= open; if (open > 0.) glow += open * CREAM * (bulge * smoothstep(.58, .3, core) + halo) * seenCore;
  float mist = clamp(dot(glow, vec3(1.)) * 2., 0., .8);
  light = mix(vec4(min(glow, vec3(12.)) * 2.1 * mix(1., .55, dive) * show + star, mix(1., seen.g * (1. - mist), show) * open), texelFetch(oldLight, ivec2(gl_FragCoord.xy), 0), keep); path = vec4(0., 0., 0., 1.);
}`

// 점을 화면에 놓는다. 별과 글이 함께 쓴다.
const PLACE = (shade) => `#version 300 es
precision highp float;
uniform vec3 at, sun; uniform vec2 off; uniform float dive, sunR, sunShow, cover, far, el, roll, zoom, az, time, show, dot1, power, swell; ${shade}
vec4 put(vec3 P, out float depth){
  float c = cos(el), s = sin(el), ca = cos(az), sa = sin(az), cr = cos(roll), sr = sin(roll);
  P -= at; vec3 q = vec3(P.x * ca + P.z * sa, P.y, P.z * ca - P.x * sa) - far * vec3(0., s, c); depth = dot(q, vec3(0., -s, -c));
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
  tint = c * exp(a.w * 4.6) * power * dimmer * dimmer * tw * min(1., 6. * min(age, 1. - age)) * show * shadeAt(gl_Position.xy * .5 + .5);
  if (sunShow > 0.){ float sd; vec4 c0 = put(sun, sd); if (length((gl_Position.xy - c0.xy) * vec2(res.x / res.y, 1.)) * .5 < sunR * cover * zoom / sd) tint *= 1. - sunShow; } // 별 앞뒤로 겹치는 점은 지운다
  gl_PointSize = depth < .004 || max(tint.r, tint.b) < .003 ? 0. : max(1., size / (depth * px));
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

// 그래픽 코드 준비를 시작만 해 둔다. ready()가 참이 되면 build()로 은하를 만든다.
export function startGalaxy(kit) {
  const { begin, done, shade } = kit, codes = [begin(MAP), begin(DUST), begin(DISC, STARS(shade), ['a', 'heat']), begin(BEAD, NOTES(shade), ['a', 'state'])]
  return { ready: () => codes.every(done), build: () => createGalaxy(kit, codes) }
}

function createGalaxy({ gl, begin, done, finish, set, bind, texture, target, draw }, codes) {
  const small = innerWidth < 821, size = small ? 512 : 1024, count = small ? 26000 : 70000, SMALL = 256
  const [bake, dust, stars, beads] = codes.map(finish), paint = (n) => { const t = texture(n, n, gl.RGBA8, gl.UNSIGNED_BYTE, gl.CLAMP_TO_EDGE), f = target(t); gl.viewport(0, 0, n, n); set(bake, { res: [n, n] }); draw(); return { t, f } }
  const chartImage = paint(SMALL), pixels = new Uint8Array(SMALL * SMALL * 4)
  gl.readPixels(0, 0, SMALL, SMALL, gl.RGBA, gl.UNSIGNED_BYTE, pixels); gl.deleteFramebuffer(chartImage.f); gl.deleteTexture(chartImage.t)
  const chart = (x, z, channel) => pixels[(Math.min(SMALL - 1, Math.floor((x * .5 + .5) * SMALL)) + Math.min(SMALL - 1, Math.floor((z * .5 + .5) * SMALL)) * SMALL) * 4 + channel] / 255
  const map = paint(size); gl.deleteFramebuffer(map.f); gl.bindTexture(gl.TEXTURE_2D, map.t); gl.generateMipmap(gl.TEXTURE_2D)

  const vol = gl.createTexture(), dice = mulberry32(3)
  gl.bindTexture(gl.TEXTURE_3D, vol); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 64, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 64 ** 3 }, () => dice() * 256))
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  const bodies = [], started = []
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
    // 천체의 그래픽 코드를 준비한다. 다 되기 전에는 null이다.
    body(kind, wait) {
      started[kind] ??= begin(BODY(BODIES[kind]))
      if (!bodies[kind] && (wait || done(started[kind]))) bodies[kind] = finish(started[kind])
      return bodies[kind] ?? null
    },
    kinds: BODIES.length,
    near(kind, values) { const it = this.body(kind); set(it, values); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, vol); gl.uniform1i(it.at.vol, 4); draw() },
    haze(values, oldLight, body) { set(dust, { ...values, size }); bind(dust, { map: map.t, oldLight, body }); draw() },
    points(values, f) {
      pose = values; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      const show = arriving(f)
      if (show > 0) {
        set(stars, { ...values, show, power: (small ? .42 : .3) * (1 - .45 * values.dive) }); gl.bindVertexArray(sky.vao); gl.drawArrays(gl.POINTS, 0, sky.n)
        if (notes) { set(beads, { ...values, show: smooth(.8, 1, f) * (1 - smooth(.3, .6, values.dive)), swell: 1 }); gl.bindVertexArray(notes.vao); gl.drawArrays(gl.POINTS, 0, notes.n) }
      }
      if (spark(f) > 0) { set(beads, { ...values, show: spark(f) * 2.4, swell: 0 }); gl.bindVertexArray(core.vao); gl.drawArrays(gl.POINTS, 0, 1) }
      gl.bindVertexArray(null); gl.disable(gl.BLEND)
    },
    // 글이 놓인 화면의 자리. 0에서 1 사이이고 왼쪽 위가 0이다. 세 번째 값은 카메라 쪽으로 얼마나 나와 있는지다.
    where(i, at = pose) {
      if (!at || !data) return null
      const { el, roll, zoom, az, far, off, res } = at, c = Math.cos(el), s = Math.sin(el), ca = Math.cos(az), sa = Math.sin(az), cr = Math.cos(roll), sr = Math.sin(roll), [x, y, z] = this.spot(i).map((v, k) => v - at.at[k])
      const qx = x * ca + z * sa, qy = y - far * s, near = z * ca - x * sa, qz = near - far * c, depth = -qy * s - qz * c, u = qx * zoom / depth, v = (qy * c - qz * s) * zoom / depth
      return [(u * cr - v * sr + off[0]) * res[1] / res[0] + .5, .5 - (u * sr + v * cr + off[1]), this.front(i, az)]
    },
    spot: (i) => [...data.subarray(i * 6, i * 6 + 3)],
    front(i, az) { const [x, , z] = this.spot(i); return (z * Math.cos(az) - x * Math.sin(az)) / Math.hypot(x, z) },
    radius: (i) => Math.hypot(data[i * 6], data[i * 6 + 2]),
    angle: (i) => Math.atan2(data[i * 6 + 2], data[i * 6]),
    get count() { return notes?.n ?? 0 },
    lit: (i) => goal[i]?.[0] >= 1,
  }
}
