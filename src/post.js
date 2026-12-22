// HDR görüntü zinciri: çok örneklemeli hedef, parlama (bloom), ton eşleme ve hafif renk düzeltme.
import * as THREE from 'three';
const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, ...o });
export class Post {
  constructor(renderer, samples = 4) {
    this.r = renderer; const small = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat }, hdr = { ...small, depthBuffer: false }; // 32 bit HDR: yarım bant genişliği
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...small, samples }); this.mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, hdr));
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.size = new THREE.Vector2();
    // Küçültürken eşik uygulanır, büyütürken üst üste toplanır (çift filtre)
    this.down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 g(vec2 o){ vec3 c=min(texture2D(t,vU+o*px).rgb,vec3(24.)); if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(1.05,2.6,l)/(1.+l*.12); } return c; }
      void main(){ gl_FragColor=vec4(g(vec2(0.))*.25+(g(vec2(1.,1.))+g(vec2(-1.,1.))+g(vec2(1.,-1.))+g(vec2(-1.,-1.)))*.1875,1.); }`);
    this.up = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float k; vec3 g(float x,float y){ return texture2D(t,vU+vec2(x,y)*px).rgb; }
      void main(){ gl_FragColor=vec4((g(-2.,0.)+g(2.,0.)+g(0.,2.)+g(0.,-2.)+2.*(g(-1.,1.)+g(1.,1.)+g(1.,-1.)+g(-1.,-1.)))/12.*k,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.out = pass({ t: { value: this.main.texture }, b: { value: this.mips[0].texture }, uNight: { value: 0 }, uT: { value: 0 } }, `varying vec2 vU; uniform sampler2D t,b; uniform float uNight,uT;
      void main(){ vec3 c=texture2D(t,vU).rgb+texture2D(b,vU).rgb*mix(.30,.42,uNight); vec2 q=vU-.5; c*=1.-dot(q,q)*.42;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        vec3 x=gl_FragColor.rgb; float l=dot(x,vec3(.2126,.7152,.0722)); x=mix(vec3(l),x,1.06); gl_FragColor.rgb=x;
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; }`);
  }
  resize() { const s = this.r.getDrawingBufferSize(this.size); if (this.main.width === s.x && this.main.height === s.y) return; this.main.setSize(s.x, s.y); let w = s.x, h = s.y; for (const m of this.mips) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); m.setSize(w, h); } }
  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(draw, night) {
    const r = this.r, M = this.mips; this.resize(); r.setRenderTarget(this.main); draw(); const auto = r.autoClear; r.autoClear = false;
    M.forEach((m, i) => { const src = i ? M[i - 1] : this.main; this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.first.value = i ? 0 : 1; this.draw(this.down, m); });
    for (let i = M.length - 1; i > 0; i--) { this.up.uniforms.t.value = M[i].texture; this.up.uniforms.px.value.set(0.5 / M[i].width, 0.5 / M[i].height); this.up.uniforms.k.value = 0.9; this.draw(this.up, M[i - 1]); }
    this.out.uniforms.uNight.value = night; this.out.uniforms.uT.value = (this.out.uniforms.uT.value + 1) % 97; this.draw(this.out, null); r.autoClear = auto;
  }
}
