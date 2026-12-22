import * as THREE from 'three';
export const U = { // bütün malzemelerin paylaştığı değerler
  uNight: { value: 0 }, uTime: { value: 0 }, uCity: { value: null }, uMask: { value: null }, uRegion: { value: null }, uNoise: { value: null },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uPx: { value: 1 },
};
const COMMON = `
varying vec3 vWp; uniform float uNight,uTime; uniform sampler2D uCity,uMask,uRegion,uNoise; uniform vec3 uSun,uSunCol,uHorizon,uZenith;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 cityUv(vec2 p){return vec2((p.x+12400.)/24800.,1.-(p.y+11000.)/19800.);}
const vec3 LAMP=vec3(1.,.56,.22);`;
/** three.js Lambert malzemesine kendi renk/ışıma kodumuzu ekler */
export function patch(mat, { vPars = '', vMain = '', fPars = '', color = '', emissive = '', final = '', pull = false }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + vPars)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      q=instanceMatrix*q;
      #endif
      vWp=(modelMatrix*q).xyz; }
      ${pull ? 'mvPosition.xyz*=1.-min(.0035+.12/length(mvPosition.xyz),.08); gl_Position=projectionMatrix*mvPosition;' : ''}
      ${vMain}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + fPars)
      .replace('#include <map_fragment>', color).replace('#include <emissivemap_fragment>', emissive)
      .replace('#include <opaque_fragment>', final + '\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => vPars + vMain + fPars + color + emissive + final + pull;
  return mat;
}
const WATER = `
vec3 waterShade(vec3 base,float dist){
  vec3 V=normalize(cameraPosition-vWp); vec2 p=vWp.xz;
  float fw=1./(1.+dist*dist*1.6e-7); vec2 n=(texture2D(uNoise,p*.021+uTime*.013).rg-.5)*fw+(texture2D(uNoise,p*.0047-uTime*.004).rg-.5)*1.1*fw+(texture2D(uNoise,p.yx*.00083+uTime*.0011).gb-.5)*.7+(texture2D(uNoise,p*.09+uTime*.05).rg-.5)*.6*smoothstep(900.,50.,dist);
  vec3 N=normalize(vec3(n.x*.055,1.,n.y*.055));
  float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.); fr*=.75;
  vec3 R=reflect(-V,N); vec3 sky=mix(uHorizon,uZenith,smoothstep(0.,.6,max(R.y,0.)));
  float sp=pow(max(dot(R,uSun),0.),260.);
  vec3 deep=mix(base*.9,base*.10,uNight);
  return mix(deep,sky,fr)+uSunCol*sp*mix(5.,1.1,uNight);
}`;
export function terrainMaterial(region) {
  return patch(new THREE.MeshLambertMaterial(), {
    fPars: WATER + 'float gWater,gUrb,gGlow;',
    color: `
    float dist=length(cameraPosition-vWp); vec2 p=vWp.xz; vec2 ruv=vec2(p.x/192000.+.5,.5-p.y/192000.);
    vec3 col=texture2D(uRegion,ruv).rgb; gWater=0.;gUrb=0.;gGlow=0.;
    ${region ? 'gWater=(vWp.y<.6&&p.y>20000.)?1.:0.;' : `
    vec2 uv=cityUv(p); vec3 m=texture2D(uMask,uv).rgb; vec3 cc=texture2D(uCity,uv).rgb;
    float e=smoothstep(0.,900.,min(min(p.x+12400.,12400.-p.x),min(p.y+11000.,8800.-p.y)));
    col=mix(col,cc,e); gWater=smoothstep(.35,.62,m.r); gGlow=m.g*e; gUrb=m.b*e;`}
    float n1=texture2D(uNoise,p*.0113).r,n2=texture2D(uNoise,mat2(.8,.6,-.6,.8)*p*.061).g,n3=texture2D(uNoise,mat2(.54,.84,-.84,.54)*p*.23).b;
    float nf=smoothstep(6000.,300.,dist),nn=smoothstep(700.,60.,dist);
    vec3 dust=mix(vec3(.235,.205,.17),vec3(.17,.165,.155),n1);           // bina aralarında çatı renkleri zemine taşmasın
    col=mix(col,dust,gUrb*.62*nf*(1.-gWater));
    float veg=smoothstep(.0,.05,col.g-col.r*.92); float lu=dot(col,vec3(.3,.55,.15)); col=mix(col,min(lu,.24+lu*.18)*vec3(1.06,.97,.80),(1.-veg)*.62*nf*(1.-gWater));
    col*=1.+((n1-.5)*.5+(n2-.5)*.4)*nf*(1.-gWater)+(n3-.5)*.38*nn*(1.-gWater);
    col=mix(col,col*vec3(.86,1.06,.8),veg*nn*.6);
    col*=mix(.92,.70,nf);
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=LAMP*(gGlow*gGlow*2.1+gGlow*.4)*uNight*(1.-gWater)*(.35+col);',
    final: 'if(gWater>.01) outgoingLight=mix(outgoingLight,waterShade(col,dist)+LAMP*gGlow*uNight*.03,gWater);',
  });
}
export function buildingMaterial() {
  return patch(new THREE.MeshLambertMaterial(), {
    vPars: 'attribute vec2 aUv; attribute vec4 aD; varying vec2 vB; varying vec4 vD;',
    vMain: 'vB=aUv/64.; vD=aD;',
    fPars: `varying vec2 vB; varying vec4 vD; float gLit,gGls; vec3 gWin;
    const vec3 PAL[12]=vec3[12](vec3(.78,.68,.52),vec3(.84,.81,.75),vec3(.74,.56,.36),vec3(.80,.72,.58),vec3(.66,.38,.26),vec3(.82,.68,.38),vec3(.62,.60,.57),vec3(.86,.84,.79),vec3(.76,.59,.46),vec3(.50,.56,.52),vec3(.82,.60,.46),vec3(.68,.65,.57));`,
    color: `
    float part=floor(vD.x+.5),seed=floor(vD.y+.5),typ=floor(vD.z+.5),fl=floor(vD.w+.5); vec3 col; gLit=0.;gGls=0.;gWin=vec3(0.);
    float dist=length(cameraPosition-vWp); vec3 wall=PAL[int(mod(seed,12.))]*(.86+.2*h11(seed+3.));
    if(typ>.5&&typ<1.5) wall=mix(vec3(.62,.63,.63),vec3(.45,.50,.56),h11(seed));
    if(part<.5){
      vec2 c=floor(vB),f=fract(vB),w=fwidth(vB); float far=smoothstep(.25,.75,max(w.x,w.y));
      vec2 aa=w*.7+.001; float style=mod(seed,5.);
      float x0=style<1.5?.16:.26,y0=.30,y1=.80; 
      if(typ>.5&&typ<1.5){x0=.08;y0=.55;y1=.82;}
      float win=smoothstep(x0-aa.x,x0+aa.x,f.x)*smoothstep(1.-x0+aa.x,1.-x0-aa.x,f.x)*smoothstep(y0-aa.y,y0+aa.y,f.y)*smoothstep(y1+aa.y,y1-aa.y,f.y);
      float avg=(1.-2.*x0)*(y1-y0); win=mix(win,avg,far);
      float shop=step(3.5,fl)*step(c.y,.5)*step(typ,.5); win=max(win,shop*.8*smoothstep(.02,.1,f.x)*smoothstep(.92,.84,f.y)*(1.-far*.4));
      float slab=mix(smoothstep(.94-aa.y,.94+aa.y,f.y),.06,far); wall*=1.-slab*.22;
      if(style>2.5&&style<4.5&&typ<.5){ float bal=step(.5,mod(c.x+floor(seed/7.),3.))*smoothstep(.30+aa.y,.30-aa.y,f.y); wall=mix(wall,wall*1.18,bal*(1.-far)); }
      wall*=.70+.30*smoothstep(-.3,2.5,vB.y);
      float r=h21(c+seed*1.7),lit=step(r,shop>.5?.8:.36)*step(0.,vB.y); vec3 warm=mix(vec3(1.,.66,.33),vec3(1.,.86,.66),h21(c.yx+seed)); if(h21(c+9.+seed)>.86) warm=vec3(.62,.80,1.);
      gWin=mix(warm*lit*win*(.5+.8*h21(c*3.1+seed)),vec3(1.,.72,.42)*avg*.36*.9,far)*(typ>.5&&typ<1.5?.25:1.);
      col=mix(wall,vec3(.045,.06,.075)+.05*h21(c+seed),win*.88); gGls=win;
      gLit=exp(-max(vB.y,0.)*1.1)*texture2D(uMask,cityUv(vWp.xz)).g;
    } else if(part<1.5){
      vec3 sat=texture2D(uCity,cityUv(vWp.xz)).rgb; float n=texture2D(uNoise,vWp.xz*.13).r;
      col=mix(vec3(.40,.39,.37)*(.7+.5*h11(seed+1.)),sat*1.15,.55)*(.82+.36*n);
      if(typ>.5&&typ<1.5) col=mix(col,vec3(.55,.57,.58)*(.7+.5*h11(seed+5.)),.4)*(.93+.07*step(.5,fract(vWp.x*.7)));
    } else if(part<2.5){
      col=mix(vec3(.42,.155,.085),vec3(.50,.23,.14),h11(seed+2.))*(.8+.4*texture2D(uNoise,vWp.xz*.09).g);
      col*=1.-.22*smoothstep(260.,40.,dist)*step(.6,fract(vWp.x*1.9+vWp.z*1.9));
    } else col=wall*.86;
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=(gWin*1.7+LAMP*col*(gLit*.9+.012))*uNight;',
    final: `if(gGls>.02){vec3 V=normalize(vWp-cameraPosition);vec3 N=normalize(cross(dFdx(vWp),dFdy(vWp)));vec3 R=reflect(V,N);
      outgoingLight+=gGls*(mix(uHorizon,uZenith,max(R.y,0.))*(.10+.5*pow(1.-abs(dot(V,N)),4.))+uSunCol*pow(max(dot(R,uSun),0.),90.)*1.6*(1.-uNight));}`,
  });
}
export function roadMaterial() {
  return patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    pull: true, vPars: 'attribute vec3 aR; varying vec3 vR;', vMain: 'vR=aR;',
    fPars: 'varying vec3 vR; float gRd;',
    color: `float k=floor(vR.z+.5); bool side=k>31.5; bool br=k>15.5&&!side; k=mod(k,16.); float u=vR.x,s=vR.y,dist=length(cameraPosition-vWp),near=smoothstep(900.,150.,dist);
    vec3 col=vec3(.215,.212,.208)*(.82+.36*texture2D(uNoise,vWp.xz*.07).r); gRd=0.;
    float aw=max(fwidth(u),.02);
    if(side) col=vec3(.42,.40,.37);
    else if(k<7.){
      if(k>4.5) col*=vec3(1.45,1.38,1.26); 
      gRd=k<4.5?(.55+.45*cos(s*.157))*(1.-k*.13):.22;
      if(k<4.5){ float ln=0.; if(k>1.5) ln=smoothstep(.12+aw,.12,abs(u)); else ln=smoothstep(.12+aw,.12,abs(abs(u)-1.8));
        ln*=step(.55,fract(s/9.)); col=mix(col,vec3(.72),ln*near*.85); 
        float hw=k<.5?5.4:k<1.5?4.9:k<2.5?4.4:99.; ln=smoothstep(.12+aw,.12,abs(abs(u)-hw)); col=mix(col,vec3(.72),ln*near*.8); }
    } else if(k<7.5){ col=vec3(.21,.185,.16)*(.8+.4*texture2D(uNoise,vWp.xz*.3).g); float rl=smoothstep(.06+aw,.06,abs(abs(u)-.72)); col=mix(col,vec3(.06),step(.5,fract(s/.65))*step(abs(u),1.25)*smoothstep(250.,60.,dist)*.6); col=mix(col,vec3(.5),rl*near); }
    else { col=vec3(.24,.235,.225)*(.85+.3*texture2D(uNoise,vWp.xz*.05).r); col=mix(col,vec3(.65,.45,.06),smoothstep(.15+aw,.15,abs(u))*near); }
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=LAMP*gRd*(.2+col*.6)*uNight;',
  });
}
export function runwayMaterial(len) {
  return patch(new THREE.MeshLambertMaterial(), {
    pull: true, vPars: 'attribute vec3 aR; varying vec3 vR;', vMain: 'vR=aR;', fPars: 'varying vec3 vR;',
    color: `float u=vR.x,s=vR.y,L=${len.toFixed(1)},e=min(s,L-s); vec3 col=vec3(.105,.105,.108)*(.86+.28*texture2D(uNoise,vWp.xz*.035).r);
    col*=1.-.45*smoothstep(9.,2.,abs(abs(u)-4.))*smoothstep(150.,350.,e)*smoothstep(950.,600.,e);
    float m=0.,a=max(fwidth(u),.03);
    m=max(m,smoothstep(.45+a,.45,abs(u))*step(fract(s/50.),.6)*step(75.,e));
    m=max(m,smoothstep(.45+a,.45,abs(abs(u)-21.6)));
    m=max(m,step(6.,e)*step(e,36.)*step(abs(u),20.)*step(1.6,abs(u))*step(.45,fract((abs(u)-1.6)/3.4)));
    m=max(m,step(300.,e)*step(e,345.)*step(7.5,abs(u))*step(abs(u),15.));
    float q=mod(e-150.,150.); m=max(m,step(140.,e)*step(e,700.)*step(q,22.5)*step(9.,abs(u))*step(abs(u),14.)*step(.4,fract(abs(u)/2.4)));
    diffuseColor.rgb=mix(col*1.5,vec3(.78),m*.88);`,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.9,.75)*uNight*(.10+.25*smoothstep(8.,22.,abs(vR.x)));',
  });
}
/** Işık noktaları: sokak lambası, pist, araç farı */
export function lightMaterial({ size = 1, day = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uSize: { value: size }, uDay: { value: day }, uFog: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aC; uniform float uSize,uNight,uDay,uPx; varying vec4 vC;
    void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float d=length(mv.xyz); mv.xyz*=1.-min(.002+.5/d,.05); gl_Position=projectionMatrix*mv; float s=uSize*aC.a*uPx*900./d;
      gl_PointSize=clamp(s,1.6*uPx,46.*uPx); float dim=clamp(s/(1.6*uPx),.34,1.); vC=vec4(aC.rgb,dim*max(uNight,uDay)*exp(-d*d*2.2e-9)); if(vC.a<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec4 vC; void main(){ vec2 p=gl_PointCoord-.5; float r=dot(p,p)*4.; float a=exp(-r*5.)*1.2+exp(-r*40.); if(r>1.) discard; gl_FragColor=vec4(vC.rgb*a*vC.a,1.);
    #include <colorspace_fragment>
    }`,
  });
}
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position.z=gl_Position.w*.9999; }',
    fragmentShader: `varying vec3 vD; uniform float uNight; uniform vec3 uSun,uSunCol,uHorizon,uZenith;
    float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
    void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-y*4.2)); float s=max(dot(d,uSun),0.);
      c+=uSunCol*(pow(s,8.)*.10+pow(s,90.)*.22)*(1.-uNight); c+=uSunCol*smoothstep(.99985,.99993,s)*30.*(1.-uNight);
      if(uNight>.01){ vec3 g=d*210.,i=floor(g),f=fract(g)-.5; float r=h31(i); float st=step(.9945,r)*smoothstep(.22,.0,length(f))*(.25+.75*fract(r*913.)); c+=vec3(.9,.95,1.)*st*uNight*smoothstep(.03,.25,d.y)*1.3;
        float mn=smoothstep(.99982,.99988,s); c+=uNight*(vec3(1.,.96,.86)*mn*1.1*(.8+.2*h31(floor(d*400.)))+vec3(.35,.42,.6)*pow(s,700.)*.5+vec3(.10,.13,.2)*pow(s,24.)*.25);
        c+=vec3(.20,.105,.045)*exp(-abs(d.y)*9.)*uNight*.32; }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
export function cloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aO; attribute vec2 aS; varying vec2 vU; varying float vA,vS,vL; void main(){ vec4 mv=modelViewMatrix*vec4(aO.xyz,1.); float d=length(mv.xyz);
      float c=cos(aS.x),s=sin(aS.x); vec2 q=mat2(c,s,-s,c)*position.xy; mv.xy+=q*aO.w; vU=uv; vS=aS.x; vL=q.y+.25+aS.y*.5; vA=smoothstep(60.,700.,d)*smoothstep(42000.,20000.,d); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uNight; uniform vec3 uHorizon,uSunCol; varying vec2 vU; varying float vA,vS,vL;
    void main(){ vec2 p=vU-.5; float n=texture2D(uNoise,vU*.45+vS).r*.6+texture2D(uNoise,vU*1.3-vS).g*.4; float a=smoothstep(.5,.08,length(p)+(n-.5)*.42)*vA*.55; if(a<.004) discard;
      vec3 c=mix(vec3(.50,.56,.66),vec3(1.12,1.08,1.02),clamp(vL+.4+(n-.5)*.5,0.,1.)); c=mix(c,vec3(.035,.037,.05),uNight); gl_FragColor=vec4(c,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
