import * as THREE from 'three';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * The finishing passes: soft shading in corners and under objects, a gentle glow
 * around bright light, sharpening, and colour grading.
 */
export class Finish {
  shading = true;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private picture: THREE.WebGLRenderTarget;
  private corner: THREE.WebGLRenderTarget[];
  private glow: THREE.WebGLRenderTarget[];
  private shade: THREE.ShaderMaterial;
  private smooth: THREE.ShaderMaterial;
  private bright: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, samples: number) {
    const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    this.picture.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.corner = [target(), target()];
    this.glow = [target(), target(), target(), target()];
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });

    this.shade = pass(`
      varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uProjection, uInverse; uniform vec2 uSize;
      float depthAt(vec2 p) { return texture2D(tDepth, p).x; }
      vec3 place(vec2 p, float d) { vec4 v = uInverse * vec4(vec3(p, d) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
      void main() {
        float d = depthAt(vUv);
        vec3 p = place(vUv, d);
        float away = -p.z;
        if (d >= 1.0 || away > 90.0) { gl_FragColor = vec4(1.0, away, 0.0, 1.0); return; }
        vec2 t = 1.0 / uSize;
        // Build the surface direction from the nearest neighbours, so edges stay clean.
        vec3 l = p - place(vUv - vec2(t.x, 0.0), depthAt(vUv - vec2(t.x, 0.0))), r = place(vUv + vec2(t.x, 0.0), depthAt(vUv + vec2(t.x, 0.0))) - p;
        vec3 b = p - place(vUv - vec2(0.0, t.y), depthAt(vUv - vec2(0.0, t.y))), u = place(vUv + vec2(0.0, t.y), depthAt(vUv + vec2(0.0, t.y))) - p;
        vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(u.z) ? b : u));
        float radius = clamp(away * 0.075, 0.28, 2.2);
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        float reach = radius * uProjection[1][1] * 0.5 / away;
        float dark = 0.0;
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + 0.6) / 14.0;
          float a = turn + float(i) * 2.399963;
          vec2 q = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * reach * k;
          vec3 v = place(q, depthAt(q)) - p;
          float dd = dot(v, v);
          dark += max(0.0, dot(v, n) - 0.012 * away * 0.35 - 0.006) / (dd + 0.02) * max(0.0, 1.0 - dd / (radius * radius)) * radius;
        }
        float ao = clamp(1.0 - dark * 0.19, 0.0, 1.0);
        gl_FragColor = vec4(mix(ao, 1.0, smoothstep(45.0, 90.0, away)), away, 0.0, 1.0);
      }`, { tDepth: { value: this.picture.depthTexture }, uProjection: { value: new THREE.Matrix4() }, uInverse: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2() } });

    this.smooth = pass(`
      varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
      void main() {
        vec2 c = texture2D(tMap, vUv).xy; float sum = c.x, total = 1.0;
        for (int i = -4; i <= 4; i++) { if (i == 0) continue;
          vec2 s = texture2D(tMap, vUv + uStep * float(i)).xy;
          float w = exp(-float(i * i) * 0.09) * max(0.0, 1.0 - abs(s.y - c.y) / (0.04 * c.y + 0.04));
          sum += s.x * w; total += w; }
        gl_FragColor = vec4(sum / total, c.y, 0.0, 1.0);
      }`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });

    this.bright = pass(`
      varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
      void main() {
        vec3 c = vec3(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += min(texture2D(tMap, vUv + uStep * vec2(x, y)).rgb, vec3(12.0));
        c /= 9.0;
        float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(0.85, 1.9, l), 1.0);
      }`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });

    this.blur = pass(`
      varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
      void main() {
        vec3 c = vec3(0.0); float t = 0.0;
        for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) * 0.034); c += texture2D(tMap, vUv + uStep * float(i)).rgb * w; t += w; }
        gl_FragColor = vec4(c / t, 1.0);
      }`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });

    this.final = pass(`
      varying vec2 vUv; uniform sampler2D tMap, tCorner, tGlow, tHaze; uniform vec2 uStep; uniform float uCorner, uAspect;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb;
        // Sharpen a little, limited to the brightness of the neighbours so no halos appear.
        vec3 n = texture2D(tMap, vUv + vec2(0.0, uStep.y)).rgb, s = texture2D(tMap, vUv - vec2(0.0, uStep.y)).rgb;
        vec3 e = texture2D(tMap, vUv + vec2(uStep.x, 0.0)).rgb, w = texture2D(tMap, vUv - vec2(uStep.x, 0.0)).rgb;
        vec3 low = min(c, min(min(n, s), min(e, w))), high = max(c, max(max(n, s), max(e, w)));
        c = clamp(c + (c * 4.0 - n - s - e - w) * 0.16, low, high);
        float ao = mix(1.0, texture2D(tCorner, vUv).x, uCorner);
        c *= mix(vec3(ao), vec3(1.0), clamp(1.0 - ao, 0.0, 1.0) * vec3(0.16, 0.1, 0.06));
        c += texture2D(tGlow, vUv).rgb * 0.16 + texture2D(tHaze, vUv).rgb * 0.12;
        vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
        c *= 1.0 - smoothstep(0.35, 1.15, length(q)) * 0.42;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        // Grade: richer colour, deeper shadows with a cool tint, warm highlights.
        float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = max(vec3(0.0), mix(vec3(l), gl_FragColor.rgb, 1.05));
        gl_FragColor.rgb *= mix(vec3(0.95, 0.985, 1.04), vec3(1.025, 1.005, 0.97), smoothstep(0.02, 0.55, l));
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, smoothstep(0.0, 1.0, gl_FragColor.rgb), 0.3);
        // Fine grain hides colour steps in the sky.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
      }`, { tMap: { value: this.picture.texture }, tCorner: { value: this.corner[0].texture }, tGlow: { value: this.glow[0].texture }, tHaze: { value: this.glow[2].texture }, uStep: { value: new THREE.Vector2() }, uCorner: { value: 1 }, uAspect: { value: 1 } });
  }

  resize(): void {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const at = (k: number): [number, number] => [Math.max(2, Math.ceil(size.x * k)), Math.max(2, Math.ceil(size.y * k))];
    this.picture.setSize(size.x, size.y);
    this.corner.forEach((t) => t.setSize(...at(0.5)));
    this.glow.forEach((t, i) => t.setSize(...at(i < 2 ? 0.25 : 0.09)));
    this.final.uniforms.uStep.value.set(1 / size.x, 1 / size.y);
    this.final.uniforms.uAspect.value = size.x / size.y;
  }

  private run(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.renderer.setRenderTarget(this.picture);
    this.renderer.render(scene, camera);
    this.final.uniforms.uCorner.value = this.shading ? 1 : 0;
    if (this.shading) {
      const [a, b] = this.corner;
      const u = this.shade.uniforms;
      u.uProjection.value.copy(camera.projectionMatrix);
      u.uInverse.value.copy(camera.projectionMatrixInverse);
      u.uSize.value.set(a.width, a.height);
      this.run(this.shade, a);
      this.smooth.uniforms.tMap.value = a.texture;
      this.smooth.uniforms.uStep.value.set(1 / a.width, 0);
      this.run(this.smooth, b);
      this.smooth.uniforms.tMap.value = b.texture;
      this.smooth.uniforms.uStep.value.set(0, 1 / a.height);
      this.run(this.smooth, a);
    }
    const [g0, g1, h0, h1] = this.glow;
    this.bright.uniforms.tMap.value = this.picture.texture;
    this.bright.uniforms.uStep.value.set(1.4 / this.picture.width, 1.4 / this.picture.height);
    this.run(this.bright, g0);
    this.spread(g0, g1, g0);
    this.spread(g0, h1, h0);
    this.run(this.final, null);
  }

  private spread(from: THREE.WebGLRenderTarget, via: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
    this.blur.uniforms.tMap.value = from.texture;
    this.blur.uniforms.uStep.value.set(1 / via.width, 0);
    this.run(this.blur, via);
    this.blur.uniforms.tMap.value = via.texture;
    this.blur.uniforms.uStep.value.set(0, 1 / via.height);
    this.run(this.blur, to);
  }
}
