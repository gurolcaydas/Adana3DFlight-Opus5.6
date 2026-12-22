import * as THREE from 'three';
export const U = { // bütün malzemelerin paylaştığı değerler
  uNight: { value: 0 }, uTime: { value: 0 }, uCity: { value: null }, uMask: { value: null }, uRegion: { value: null }, uCover: { value: null }, uNoise: { value: null },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uPx: { value: 1 },
  uHaze: { value: 2.2e-5 }, uFog: { value: new THREE.Vector2(0, 90) }, uWx: { value: new THREE.Vector3() }, uDusk: { value: new THREE.Vector4(-1, 0, 0, 0) }, // sis: yoğunluk, kalınlık; hava: kapalılık, ıslaklık, yağmur; alacakaranlık yönü ve gücü
  uFoot: { value: null }, uFootR: { value: new THREE.Vector4(0, 0, 1, 0) }, // ayak izi haritası: merkez x,z, yarı genişlik, açık mı
};
// Zemin sisi: yükseldikçe seyrelen katmanın bakış doğrultusundaki optik kalınlığı
const FOG = `uniform vec2 uFog; uniform vec3 uWx; uniform vec4 uDusk;
float fogDepth(float ya,float yb,float D){ float a=max(ya-20.,0.)/uFog.y,b=max(yb-20.,0.)/uFog.y,e=b-a; return uFog.x*D*(abs(e)<.01?exp(-a):(exp(-a)-exp(-b))/e); }
vec3 duskGlow(vec3 d){ float s=max(dot(normalize(d.xz+1e-5),uDusk.xz),0.); return (vec3(1.0,.36,.10)*pow(s,3.)*exp(-abs(d.y)*7.)+vec3(.46,.19,.13)*(.25+.75*s)*exp(-abs(d.y)*3.2)*.45)*uDusk.w; }
`;
const COMMON = FOG + `
varying vec3 vWp; uniform float uNight,uTime; uniform sampler2D uCity,uMask,uRegion,uNoise,uCover; uniform vec3 uSun,uSunCol,uHorizon,uZenith; uniform float uHaze; uniform sampler2D uFoot; uniform vec4 uFootR;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 cityUv(vec2 p){return vec2((p.x+12400.)/24800.,1.-(p.y+11000.)/19800.);}
const vec3 LAMP=vec3(1.,.56,.22);
vec3 hazeCol(vec3 d){ float s=max(dot(d,uSun),0.); return uHorizon+uSunCol*(pow(s,5.)*.16+pow(s,40.)*.16)*(1.-uNight)*(1.-uWx.x)+duskGlow(d)*.8; }
// Hava perspektifi: alçakta yoğun, mavi ışığı daha çok saçan pus
vec3 aerial(vec3 c){ vec3 v=vWp-cameraPosition; float D=length(v),a=max(cameraPosition.y,0.)/1500.,b=max(vWp.y,0.)/1500.,e=b-a;
  float m=abs(e)<.01?exp(-a):(exp(-a)-exp(-b))/e; vec3 T=exp(-vec3(.78,1.,1.32)*uHaze*D*m-fogDepth(cameraPosition.y,vWp.y,D)); return c*T+hazeCol(v/D)*(1.-T); }
// Bina ve ağaç diplerindeki çevresel karartma (r: bina, g: ağaç)
vec3 foot(vec2 p,float lod){ vec2 q=(p-uFootR.xy)/uFootR.z; float e=smoothstep(1.,.86,max(abs(q.x),abs(q.y)))*uFootR.w; return vec3(textureLod(uFoot,vec2(q.x,-q.y)*.5+.5,lod).rg*e,e); }
float cloudShade(vec2 p){ return 1.-.42*smoothstep(.60,.74,texture2D(uNoise,p*.000085+vec2(uTime*.0006,.3)).r)*(1.-uNight)*(1.-uWx.x)*(1.-uDusk.w*.7); }`;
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
      ${pull ? `mvPosition.xyz*=1.-min((.0035+.12/length(mvPosition.xyz))*${(+pull).toFixed(2)},.08); gl_Position=projectionMatrix*mvPosition;` : ''}
      ${vMain}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + fPars)
      .replace('#include <map_fragment>', color).replace('#include <emissivemap_fragment>', emissive)
      .replace('#include <opaque_fragment>', final + '\noutgoingLight*=cloudShade(vWp.xz)*(1.-.22*uWx.y);\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=aerial(gl_FragColor.rgb);');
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
  vec3 R=reflect(-V,N); vec3 sky=mix(uHorizon,uZenith,smoothstep(0.,.6,max(R.y,0.)))+duskGlow(R)*1.3;
  float sp=pow(max(dot(R,uSun),0.),260.);
  vec3 deep=mix(mix(base*.55,vec3(.030,.062,.058),.35),base*.10,uNight);
  return mix(deep,sky*.92,fr)+uSunCol*sp*mix(5.,1.1,uNight)*(1.-uWx.x)*(1.-smoothstep(.0,.6,uDusk.w)*.4);
}`;
export function terrainMaterial(region) {
  return patch(new THREE.MeshLambertMaterial(), {
    fPars: WATER + 'float gWater,gUrb,gGlow;' + (region === 'varda' ? 'uniform sampler2D uVarda;' : ''),
    color: `
    float dist=length(cameraPosition-vWp); vec2 p=vWp.xz; vec2 ruv=vec2(p.x/192000.+.5,.5-p.y/192000.);
    vec3 col=texture2D(uRegion,ruv).rgb; gWater=0.;gUrb=0.;gGlow=0.;
    ${region === 'varda' ? 'vec2 vq=(p-vec2(-31437.,-27004.))/6000.; col=mix(col,texture2D(uVarda,vec2(vq.x+.5,.5-vq.y)).rgb,smoothstep(.49,.41,max(abs(vq.x),abs(vq.y))));' : ''}
    ${region ? 'gWater=(vWp.y<.6&&p.y>20000.)?1.:0.;' : `
    vec2 uv=cityUv(p); vec3 m=texture2D(uMask,uv).rgb; vec3 cc=texture2D(uCity,uv).rgb;
    float e=smoothstep(0.,900.,min(min(p.x+12400.,12400.-p.x),min(p.y+11000.,8800.-p.y)));
    col=mix(col,cc,e); gWater=smoothstep(.35,.62,m.r); gGlow=m.g*e; gUrb=m.b*e;`}
    vec2 pw=p+(texture2D(uNoise,p*.0067).rg-.5)*11.+(texture2D(uNoise,p.yx*.0009).gb-.5)*60.;      // doku tekrarını bozan kaydırma
    float n1=texture2D(uNoise,p*.0113).r,n2=texture2D(uNoise,mat2(.8,.6,-.6,.8)*pw*.061).g,n3=texture2D(uNoise,mat2(.54,.84,-.84,.54)*pw*.23).b*.35+texture2D(uNoise,mat2(.21,-.98,.98,.21)*pw*.047).r*.65,n4=texture2D(uNoise,pw*1.3).r;
    float nf=smoothstep(7000.,900.,dist)*(1.-gWater),nn=smoothstep(900.,120.,dist)*(1.-gWater),n0=smoothstep(140.,20.,dist)*(1.-gWater);
    ${region ? 'vec3 lowc=col; vec3 ft=vec3(0.),cv=vec3(0.); float dens=0.;' : `
    vec3 cv=texture2D(uCover,uv).rgb*e;
    vec3 lowc=mix(texture2D(uRegion,ruv).rgb,textureLod(uCity,uv,2.6).rgb,e); vec3 ft=foot(p,2.6); float dens=max(foot(p,5.2).r,gUrb*.35*(1.-ft.z));`}
    // 10 m'lik uydu pikseli yerine: yumuşak uydu rengi + malzemeye göre üretilen ince doku
    float vg=(lowc.g-lowc.r)/(lowc.r+lowc.g+lowc.b+.02), grass=smoothstep(-.035,.055,vg+(n2-.5)*.11+(n1-.5)*.05), lum=dot(lowc,vec3(.3,.55,.15));
    grass=clamp(max(grass*(1.-cv.b),cv.r*(.55+.9*n1)),0.,1.); lowc*=.72;
    vec3 soil=mix(lowc,vec3(1.18,1.0,.76)*lum,.45)*(.86+.28*n2), lawn=mix(lowc*vec3(.82,1.,.72),vec3(.074,.098,.036),.5+.4*cv.r)*(.62+.76*n3);
    vec3 pav=mix(vec3(.185,.178,.165),vec3(.27,.245,.205),smoothstep(.35,.65,n1))*(.86+.28*n2);
    vec2 pc=mat2(.94,.34,-.34,.94)*p/19.; float cell=h21(floor(pc+(n1-.5)*.6)); pav*=.80+.36*cell; pav=mix(pav,vec3(.215,.165,.115)*(.8+.4*n2),step(.66,cell)*.8);
    float jn=min(min(fract(p.x*.5),fract(p.y*.5)),1.)/max(fwidth(p.x*.5)+fwidth(p.y*.5),.03); pav*=mix(1.,.84+.16*min(jn,1.),n0*step(cell,.72));
    float paved=smoothstep(.05,.24,dens+(n2-.5)*.10)*(1.-grass*.72)*(1.-cv.r*.8);
    float rows=.5+.5*sin(dot(p,vec2(.93,.37))*2.1); rows*=smoothstep(260.,60.,dist); soil*=1.-cv.g*.20*rows*nn; lawn*=1.-cv.g*.22*rows*nn;
    vec3 fine=mix(mix(soil,lawn,grass),pav,paved); fine*=1.+(n3-.5)*.34*nn+(n4-.5)*.45*n0*(1.-paved*.5);
    col=mix(col,fine,nf*${region ? '.5' : '.94'}*smoothstep(30.,0.,vWp.y<.6&&p.y>20000.?99.:0.));
    col*=mix(${region ? '.62' : '.80'},1.,nf*.8); col*=1.-ft.r*.62-ft.g*.34;
    ${region === 'varda' ? 'col=col*1.45+vec3(.030,.028,.012); float sl=1.-normalize(vNormal*mat3(viewMatrix)).y; float rk=smoothstep(.13,.30,sl+(n2-.5)*.22); col=mix(col,mix(vec3(.42,.36,.28),vec3(.27,.245,.21),n3)*(.62+.6*n1)*(.8+.3*smoothstep(.3,.7,fract(vWp.y*.11+n2))),rk*.85);' : ''}
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=LAMP*(gGlow*gGlow*2.1+gGlow*.4)*uNight*(1.-gWater)*(.35+col);',
    final: 'if(gWater>.01) outgoingLight=mix(outgoingLight,waterShade(col,dist)+LAMP*gGlow*uNight*.03,gWater);',
  });
}
/** Havuz ve küçük su yüzeyleri */
export function pondMaterial() { return patch(new THREE.MeshLambertMaterial(), { pull: true, fPars: WATER, color: 'diffuseColor.rgb=vec3(.05,.16,.17);', final: 'outgoingLight=waterShade(vec3(.06,.19,.20),length(cameraPosition-vWp))+vec3(.02,.10,.11)*uNight;' }); }
export const PAL = 'const vec3 PAL[12]=vec3[12](vec3(.60,.51,.38),vec3(.68,.65,.59),vec3(.55,.43,.30),vec3(.63,.56,.45),vec3(.44,.29,.22),vec3(.62,.52,.33),vec3(.46,.445,.42),vec3(.72,.70,.65),vec3(.57,.45,.36),vec3(.40,.43,.40),vec3(.60,.46,.37),vec3(.52,.49,.43));vec3 wallCol(float s){return PAL[int(mod(s,12.))]*(.84+.22*fract(sin(s*12.9)*437.5));}';
export function buildingMaterial() {
  return patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, shadowSide: THREE.FrontSide }), {
    vPars: 'attribute vec2 aUv; attribute vec4 aD; varying vec2 vB; varying vec4 vD;',
    vMain: 'vB=aUv/64.; vD=aD;',
    fPars: `varying vec2 vB; varying vec4 vD; float gLit,gGls; vec3 gWin;
    ${PAL}`,
    color: `
    float part=floor(vD.x+.5),seed=floor(vD.y+.5),typ=floor(vD.z+.5),fl=floor(vD.w+.5); vec3 col; gLit=0.;gGls=0.;gWin=vec3(0.);
    float dist=length(cameraPosition-vWp); vec3 wall=wallCol(seed);
    if(typ>.5&&typ<1.5) wall=mix(vec3(.62,.63,.63),vec3(.45,.50,.56),h11(seed)); if(typ>2.5) wall=mix(vec3(.74,.73,.70),vec3(.62,.57,.49),h11(seed));
    if(part<.5){
      if(vB.y>fl||!gl_FrontFacing){ col=mix(wall*.92,vec3(.40,.385,.36),gl_FrontFacing?.12:.6)*(.8+.3*texture2D(uNoise,vWp.xz*.11).r); if(vB.y>fl+.22) col*=1.12; }
      else {
      vec2 c=floor(vB),f=fract(vB),w=fwidth(vB); float far=smoothstep(.25,.75,max(w.x,w.y)),near=smoothstep(.09,.02,max(w.x,w.y));
      vec2 aa=w*.7+.001; float style=mod(seed,5.); bool ind=typ>.5&&typ<1.5; float k3=mod(c.x+floor(seed/7.),3.); bool bal=style>1.5&&typ<.5&&fl>2.5&&k3>.5&&c.y>.5;
      float x0=style<1.5?.17:.25,y0=.30,y1=.80; if(ind){x0=.08;y0=.55;y1=.82;} if(typ>2.5){x0=.03;y0=.30;y1=.84;} if(bal){x0=.14;y0=.02;y1=.80;}
      float win=smoothstep(x0-aa.x,x0+aa.x,f.x)*smoothstep(1.-x0+aa.x,1.-x0-aa.x,f.x)*smoothstep(y0-aa.y,y0+aa.y,f.y)*smoothstep(y1+aa.y,y1-aa.y,f.y);
      float avg=(1.-2.*x0)*(y1-y0); win=mix(win,avg,far);
      float shop=step(3.5,fl)*step(c.y,.5)*step(typ,.5); win=max(win,shop*.8*smoothstep(.02,.1,f.x)*smoothstep(.92,.84,f.y)*(1.-far*.4));
      vec2 g=(f-vec2(x0,y0))/vec2(1.-2.*x0,y1-y0);                                   // pencere içi koordinat
      float fr=ind?0.:(1.-smoothstep(.035,.05,min(min(g.x,1.-g.x)*1.5,min(g.y,1.-g.y)))+smoothstep(.025,.012,abs(g.x-.5)))*near*win*(1.-shop);
      float slab=mix(smoothstep(.95-aa.y,.95+aa.y,f.y),.05,far); wall*=1.-slab*.20;
      wall*=1.-near*.28*smoothstep(.10,.0,y0-f.y)*step(f.y,y0)*step(x0,f.x)*step(f.x,1.-x0);   // denizlik altı kiri
      float st=texture2D(uNoise,vec2(vB.x*.21+seed*.37,vB.y*.017)).g; wall*=.80+.34*st; wall*=1.-.22*smoothstep(1.8,0.,fl-vB.y)*smoothstep(.45,.7,st);
      wall*=.66+.34*smoothstep(-.3,2.6,vB.y); if(bal) wall*=mix(.72,.86,far);
      float r=h21(c+seed*1.7),lit=step(r,shop>.5?.8:.36)*step(0.,vB.y); vec3 warm=mix(vec3(1.,.66,.33),vec3(1.,.86,.66),h21(c.yx+seed)); if(h21(c+9.+seed)>.86) warm=vec3(.62,.80,1.);
      gWin=mix(warm*lit*win*(1.-fr)*(.35+.9*h21(c*3.1+seed))*(.55+.6*g.y*(1.-far)),vec3(1.,.72,.42)*avg*.30,far)*(ind?.25:1.);
      float cu=h21(c+seed*2.3),cw=smoothstep(.04,.0,min(g.x,1.-g.x)-cu*.42)*step(.35,cu)*(1.-far)*(1.-shop);              // perde
      vec3 glass=mix(vec3(.028,.036,.044)+.05*cu,vec3(.40,.37,.32)*(.6+.5*cu),cw*.55)*mix(1.,.45+.55*smoothstep(1.,.72,g.y),near);
      if(shop>.5) glass=mix(glass,mix(vec3(.30,.05,.04),vec3(.05,.13,.25),step(.5,h21(c+seed)))*(.6+.8*h11(c.x+seed)),step(.78,f.y)*(1.-far));
      col=mix(wall,glass,win*.94); col=mix(col,vec3(.62,.61,.58)*(seed>128.?1.:.35),clamp(fr,0.,1.)*.9); gGls=win*(1.-clamp(fr,0.,1.))*(1.-cw*.4);
      gLit=exp(-max(vB.y,0.)*1.1)*texture2D(uMask,cityUv(vWp.xz)).g; }
    } else if(part<1.5){
      vec3 sat=textureLod(uCity,cityUv(vWp.xz),1.).rgb; float n=texture2D(uNoise,vWp.xz*.13).r,n2=texture2D(uNoise,vWp.xz*.031+seed*.13).g,rr=h11(seed+1.);
      vec3 rf=rr<.55?vec3(.37,.355,.33):rr<.75?vec3(.50,.49,.47):rr<.9?vec3(.30,.19,.14):vec3(.20,.205,.21); // beton, beyaz yalıtım, kiremit rengi boya, membran
      col=mix(rf*(.75+.4*h11(seed+4.)),sat,.30)*(.70+.30*n+.34*n2); col*=1.-.20*smoothstep(.55,.72,n2);
      if(typ>.5&&typ<1.5) col=mix(col,vec3(.55,.57,.58)*(.7+.5*h11(seed+5.)),.4)*(.93+.07*step(.5,fract(vWp.x*.7)));
    } else if(part<2.5){
      col=mix(vec3(.30,.125,.075),vec3(.36,.20,.14),h11(seed+2.))*(.62+.62*texture2D(uNoise,vWp.xz*.09).g);
      col*=1.-.22*smoothstep(260.,40.,dist)*step(.6,fract(vWp.x*1.9+vWp.z*1.9));
    } else col=wall*.86;
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=(gWin*1.05*vec3(1.,.92,.80)+LAMP*col*(gLit*.9+.012))*uNight;',
    final: `if(gGls>.02){vec3 V=normalize(vWp-cameraPosition);vec3 N=normalize(cross(dFdx(vWp),dFdy(vWp)));vec3 R=reflect(V,N);
      outgoingLight+=gGls*(mix(uHorizon,uZenith,max(R.y,0.))*(.10+.5*pow(1.-abs(dot(V,N)),4.))+uSunCol*pow(max(dot(R,uSun),0.),90.)*1.6*(1.-uNight)*(1.-uWx.x));}`,
  });
}
// Kaldırım: vR.x yol ekseninden uzaklık, vR.z kaldırım dış kenarı
const WALK = `float dist=length(cameraPosition-vWp),n=texture2D(uNoise,vWp.xz*.09).g; gRd=.35;
    vec3 col=mix(vec3(.36,.345,.32),vec3(.34,.27,.235),step(.6,texture2D(uNoise,vWp.xz*.0021).r))*(.76+.42*n);
    vec2 t=fract(vec2(vR.x,vR.y)*vec2(2.5,2.5)),w=fwidth(vR.xy)*2.5; float j=smoothstep(.0,.06,min(t.x,t.y)); col*=mix(1.,.82+.18*j,smoothstep(.6,.1,max(w.x,w.y)));
    float hb=vR.z-abs(vR.x); col=mix(col,vec3(.50,.49,.46),smoothstep(.05,.0,abs(abs(vR.x)-vR.z+1.45)-.12)*smoothstep(300.,60.,dist));
    vec3 ft=foot(vWp.xz,2.4); col*=1.-ft.r*.5-ft.g*.34; diffuseColor.rgb=col;`;
export function roadMaterial(walk = false) {
  return patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    pull: walk ? 0.72 : 1, vPars: 'attribute vec3 aR; varying vec3 vR;', vMain: 'vR=aR;',
    fPars: 'varying vec3 vR; float gRd;',
    color: walk ? WALK : `float k=floor(vR.z+.5); bool side=k>31.5; bool br=k>15.5&&!side; k=mod(k,16.); float u=vR.x,s=vR.y,dist=length(cameraPosition-vWp),near=smoothstep(900.,150.,dist);
    vec3 col=mix(vec3(.105,.106,.108),vec3(.175,.170,.162),smoothstep(.3,.7,texture2D(uNoise,vWp.xz*.0035).g))*(.74+.36*texture2D(uNoise,vWp.xz*.07).r+.18*texture2D(uNoise,vWp.xz*.9).g*near); gRd=0.;
    if(!side&&k<4.5) col*=1.-.16*smoothstep(.55,.15,abs(abs(mod(abs(u),3.4)-1.7)-.85))*near;       // tekerlek izleri
    if(!side&&k>1.5&&k<6.5){ float pt=texture2D(uNoise,vWp.xz*.017).b; col=mix(col,vec3(.075),smoothstep(.70,.72,pt)*.55*near); }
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
    vec3 ft=foot(vWp.xz,2.4); if(k<6.5&&!br) col*=1.-ft.r*.35-ft.g*.36;
    diffuseColor.rgb=col;`,
    emissive: 'totalEmissiveRadiance+=LAMP*gRd*(.2+col*.6)*uNight;',
    final: `if(uWx.y>.01){ vec3 V=normalize(cameraPosition-vWp); float pd=smoothstep(.42,.62,texture2D(uNoise,vWp.xz*.031).r),fr=(.06+.94*pow(1.-max(V.y,0.),4.))*(.45+.55*pd)*uWx.y;
      outgoingLight=mix(outgoingLight*(1.-.3*uWx.y),uHorizon*1.05+duskGlow(-V)*.6,clamp(fr,0.,.85))+LAMP*gRd*uNight*fr*.9; }`,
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
    uniforms: { ...U, uSize: { value: size }, uDay: { value: day } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: FOG + `attribute vec4 aC; uniform float uSize,uNight,uDay,uPx; varying vec4 vC;
    void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float d=length(mv.xyz); mv.xyz*=1.-min(.002+.5/d,.05); gl_Position=projectionMatrix*mv; float s=uSize*aC.a*uPx*900./d;
      gl_PointSize=clamp(s,1.6*uPx,46.*uPx); float dim=clamp(s/(1.6*uPx),.34,1.); vC=vec4(aC.rgb,dim*max(uNight,uDay+uWx.x*.25*step(.01,uDay))*exp(-d*d*2.2e-9-fogDepth(cameraPosition.y,(modelMatrix*vec4(position,1.)).y,d)*.7)); if(vC.a<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec4 vC; void main(){ vec2 p=gl_PointCoord-.5; float r=dot(p,p)*4.; float a=exp(-r*5.)*1.2+exp(-r*40.); if(r>1.) discard; gl_FragColor=vec4(vC.rgb*a*vC.a,1.);
    #include <colorspace_fragment>
    }`,
  });
}
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position.z=gl_Position.w*.9999; }',
    fragmentShader: FOG + `varying vec3 vD; uniform float uNight,uTime; uniform vec3 uSun,uSunCol,uHorizon,uZenith; uniform sampler2D uNoise;
    float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
    void main(){ vec3 d=normalize(vD); float y=max(d.y,0.),s=max(dot(d,uSun),0.),day=(1.-uNight)*(1.-uWx.x*.97);
      // ufukta pus bandı, yukarıda koyulaşan Rayleigh mavisi
      vec3 mid=mix(uHorizon,uZenith,.62)*mix(vec3(1.),vec3(.86,1.02,1.16),day); vec3 c=mix(uHorizon,mid,1.-exp(-y*9.)); c=mix(c,uZenith,1.-exp(-y*y*3.2-y*.9));
      c+=duskGlow(d); c+=uSunCol*(pow(s,5.)*.16*exp(-y*1.6)+pow(s,40.)*.16+pow(s,350.)*.8)*day; c+=uSunCol*smoothstep(.99985,.99993,s)*60.*day;
      if(d.y>.02){ vec2 q=d.xz/(d.y+.12); vec2 w=(texture2D(uNoise,q*.02).rg-.5)*.6; float ci=texture2D(uNoise,q*vec2(.035,.11)+w+uTime*.0002).r*.65+texture2D(uNoise,q*vec2(.13,.31)+w*2.).g*.35;
        ci=smoothstep(.50,.86,ci)*smoothstep(.02,.22,d.y)*.42; vec3 cc=mix(vec3(.95,.97,1.)*(1.+pow(s,6.)*1.2),vec3(1.25,.52,.26)*(.55+1.3*pow(s,2.)),uDusk.w); c=mix(c,mix(cc,uHorizon*1.6,smoothstep(.5,1.,uNight)),ci*(1.+uDusk.w)*mix(1.,.35,uNight)); }
      if(uNight>.4){ vec3 g=d*210.,i=floor(g),f=fract(g)-.5; float r=h31(i); float st=step(.9945,r)*smoothstep(.22,.0,length(f))*(.25+.75*fract(r*913.)); c+=vec3(.9,.95,1.)*st*smoothstep(.5,1.,uNight)*(1.-uWx.x)*smoothstep(.03,.25,d.y)*1.3;
        float mn=smoothstep(.99982,.99988,s); c+=smoothstep(.7,1.,uNight)*(1.-uWx.x)*(vec3(1.,.96,.86)*mn*1.6*(.8+.2*h31(floor(d*400.)))+vec3(.35,.42,.6)*pow(s,700.)*.5+vec3(.10,.13,.2)*pow(s,24.)*.25);
        c+=vec3(.20,.105,.045)*exp(-abs(d.y)*9.)*uNight*.32; }
      c=mix(c,uHorizon,1.-exp(-fogDepth(cameraPosition.y,cameraPosition.y+d.y*20000.,20000.)));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
/** Kapalı havanın bulut tavanı: alttan gri, üstten güneşli beyaz */
export function deckMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: FOG + `varying vec3 vW; uniform float uNight,uTime,uHaze; uniform vec3 uHorizon,uZenith,uSunCol,uSun; uniform sampler2D uNoise;
    void main(){ vec2 p=vW.xz+uTime*vec2(6.,2.); float n=texture2D(uNoise,p*.000043).r*.5+texture2D(uNoise,p*.00017).g*.32+texture2D(uNoise,p*.0008).b*.18; float D=distance(vW,cameraPosition);
      float a=smoothstep(1.02-uWx.x*1.05,1.22-uWx.x*1.05,n+.12*uWx.x)*smoothstep(58000.,30000.,D); if(a<.004) discard; bool top=cameraPosition.y>vW.y;
      vec3 g=mix(uHorizon,uZenith,.25); float l=dot(g,vec3(.3,.5,.2)); vec3 c=top?mix(g,uSunCol*1.35*max(uSun.y,.1)+.25,.75)*(.75+.5*n):mix(vec3(l),g,.4)*(1.32-.75*n)*(1.-.25*uWx.z);
      c=mix(c,vec3(.022,.024,.032)*(1.4-n),uNight); c+=top?vec3(0.):duskGlow(normalize(vW-cameraPosition))*.55; float hz=1.-exp(-uHaze*D*.8); c=mix(c,uHorizon,hz); gl_FragColor=vec4(c,a*.96);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
export function cloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aO; attribute vec2 aS; varying vec2 vU; varying float vA,vS,vH,vHz; varying vec2 vSun; varying float vBk; uniform vec3 uSun; uniform float uHaze; void main(){ vec4 mv=modelViewMatrix*vec4(aO.xyz,1.); float d=length(mv.xyz);
      vec2 q=position.xy; vec3 sv=(viewMatrix*vec4(uSun,0.)).xyz; vSun=sv.xy; vBk=pow(max(dot(normalize(mv.xyz),sv),0.),6.); vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; vH=aS.y+dot(q,up.xy)*.55; mv.xy+=q*aO.w; vU=q; vS=aS.x; vHz=1.-exp(-uHaze*d*.42);
      vA=smoothstep(60.,700.,d)*smoothstep(42000.,20000.,d); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uNight; uniform vec4 uDusk; uniform vec3 uWx,uHorizon,uZenith,uSunCol; varying vec2 vU; varying float vA,vS,vH,vHz,vBk; varying vec2 vSun;
    float den(vec2 p){ float n=texture2D(uNoise,p*.33+vS).r*.55+texture2D(uNoise,p*.95-vS).g*.3+texture2D(uNoise,p*2.6+vS*1.7).b*.15; return smoothstep(.47,.02,length(p)+(n-.5)*.62); }
    void main(){ float a=den(vU); if(a*vA<.004) discard; float l=clamp(.62+(a-den(vU+vSun*.13))*1.5+(vH-.42)*.75,0.,1.);     // güneş yönünde yoğunluk farkı: kendi gölgesi
      vec3 c=mix(mix(uHorizon,uZenith,.35)*.86+.08,uSunCol*1.5+.10,l); c+=uSunCol*vBk*(1.-a)*1.1; c=mix(c,mix(vec3(.20,.13,.20),vec3(1.5,.62,.30),l)*(1.-uNight*.6),uDusk.w*.75); c=mix(c,vec3(.030,.032,.044)*(1.+l),smoothstep(.35,1.,uNight)); c=mix(c,vec3(dot(c,vec3(.33)))*.62,uWx.x*.8); c=mix(c,uHorizon,vHz); gl_FragColor=vec4(c,min(a*1.5,1.)*vA*.72);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
