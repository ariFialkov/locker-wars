/**
 * The sky: a sunny blue day with drifting clouds, or a clear starry night with a moon.
 * `set(night)` blends between them (0 day, 1 night). Colours in the shader are display
 * colours: the dome skips tone mapping, so what is written here is what is seen.
 */
import * as THREE from 'three';

const DOME = `
  varying vec3 vP; uniform float night; uniform float time;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  vec3 daySky(vec3 d) {
    float h = max(d.y, 0.0);
    vec3 c = mix(vec3(0.70, 0.86, 0.97), vec3(0.17, 0.48, 0.87), pow(min(h * 1.7, 1.0), 0.65));
    // clouds on a flat layer overhead: they thin out and flatten toward the horizon
    vec2 p = d.xz / (h + 0.22) * 1.15 + vec2(time * 0.006, 0.0);
    float n = fbm(p), cover = smoothstep(0.50, 0.72, n) * smoothstep(0.02, 0.16, h);
    float lit = smoothstep(-0.10, 0.12, n - fbm(p + vec2(0.10, 0.14)));
    return mix(c, mix(vec3(0.80, 0.86, 0.93), vec3(1.0), lit), cover * 0.94);
  }
  vec3 nightSky(vec3 d) {
    float h = max(d.y, 0.0);
    vec3 c = mix(vec3(0.075, 0.115, 0.22), vec3(0.010, 0.018, 0.060), smoothstep(0.0, 0.55, h));
    // the Milky Way: a soft, uneven band across the sky
    float b = dot(d, normalize(vec3(0.55, 0.62, 0.56)));
    float band = exp(-b * b * 22.0) * (0.35 + 0.9 * fbm(d.xy * 5.0 + d.z * 3.0));
    c += band * vec3(0.10, 0.11, 0.17) * smoothstep(0.03, 0.25, h);
    // the moon, with darker seas and a halo
    vec3 m = normalize(vec3(-0.11, 0.215, -0.97));
    float a = acos(clamp(dot(d, m), -1.0, 1.0)), r = 0.040;
    vec2 q = (d.xy - m.xy) / r;
    vec3 disc = vec3(0.95, 0.94, 0.88) * (0.78 + 0.26 * smoothstep(0.3, 0.65, fbm(q * 1.6 + 4.0)));
    c += vec3(0.30, 0.36, 0.50) * exp(-a * 11.0) * 0.55;
    return mix(c, disc, smoothstep(r, r - 0.0025, a));
  }
  void main() {
    vec3 d = normalize(vP);
    vec3 c = night < 0.001 ? daySky(d) : night > 0.999 ? nightSky(d) : mix(daySky(d), nightSky(d), night);
    gl_FragColor = vec4(c, 1.0);
  }`;

export class Sky {
  readonly group = new THREE.Group();
  private readonly dome: THREE.ShaderMaterial;
  private readonly starMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Points;

  constructor() {
    this.dome = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { night: { value: 0 }, time: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: DOME,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(62, 32, 16), this.dome);
    dome.renderOrder = -2;
    this.group.add(dome);

    // stars: mostly faint pinpricks, a few bright ones, some warm or blue
    const N = 2600, pos = new Float32Array(N * 3), look = new Float32Array(N * 3), tint = new Float32Array(N * 3);
    let seed = 20261; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < N; i++) {
      const y = 0.02 + rnd() * 0.98, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 60, y * 60, Math.sin(a) * r * 60], i * 3);
      const mag = Math.pow(rnd(), 7); // brightness: heavily skewed to faint
      look.set([1.1 + mag * 2.6, 0.32 + mag * 0.68, rnd() * 6.28], i * 3);
      const t = rnd(); tint.set(t < 0.15 ? [1, 0.84, 0.68] : t < 0.4 ? [0.74, 0.85, 1] : [1, 1, 1], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('look', new THREE.BufferAttribute(look, 3)); // size (px), brightness, twinkle phase
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
      uniforms: { night: { value: 0 }, time: { value: 0 }, dpr: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: `attribute vec3 look; attribute vec3 tint; uniform float night, time, dpr; varying vec3 vC;
        void main() {
          float tw = 0.82 + 0.18 * sin(time * (0.8 + fract(look.z * 7.0) * 2.2) + look.z);
          float low = smoothstep(0.0, 0.22, normalize(position).y); // haze swallows stars near the horizon
          vC = tint * look.y * tw * low * night;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (look.x + 0.8) * dpr;
        }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * smoothstep(1.0, 0.25, r), 1.0); }',
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.frustumCulled = false; this.stars.renderOrder = -1;
    this.group.add(this.stars);
    this.set(0);
  }

  set(night: number): void {
    this.dome.uniforms.night.value = night;
    this.starMat.uniforms.night.value = Math.max(0, night * 2 - 1); // stars come out in the second half of dusk
    this.stars.visible = night > 0.5;
  }
  tick(seconds: number): void { this.dome.uniforms.time.value = seconds; this.starMat.uniforms.time.value = seconds; }
}
