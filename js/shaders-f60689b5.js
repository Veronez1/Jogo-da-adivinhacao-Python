'use strict';
// ===== Shaders =====
// F = dados do quadro, compartilhados por todos os programas (ver R.frameData)
const S_FRAME = `
uniform vec4 F[44];
#define VP mat4(F[0],F[1],F[2],F[3])
#define CAM F[4].xyz
#define TIME F[4].w
#define FOG F[5]
#define SKYC F[6].rgb
#define WET F[6].w
#define MOONC F[7].rgb
#define FLASH F[7].w
#define SUNC F[8].rgb
#define DAWN F[8].w
#define LAMP F[9].x
#define EMI F[9].y
#define RAIN F[9].z
#define FOGH F[9].w
#define MOOND F[10].xyz
#define NL int(F[10].w)
#define SUND F[11].xyz
#define SMX mat4(F[12],F[13],F[14],F[15])
#define FLP F[16]
#define FLD F[17]
#define FLC F[18]
#define RES F[19]
`;
const S_LIGHT = `
uniform sampler2D uNoise; uniform highp sampler2DShadow uShadow; uniform sampler3D uPA,uPD,uPS; uniform sampler2D uEnv;
const vec3 POR=vec3(-48.,0.,-48.);
vec3 probeUV(vec3 p){ float y=p.y; float v= y<1.35?(y-.45)/.9*.2+.1 : y<2.6?(y-1.35)/1.25*.2+.3 : y<4.6?(y-2.6)/2.*.2+.5 : (y-4.6)/3.4*.2+.7; return vec3((p.x+48.)/96.,clamp(v,.1,.9),(p.z+48.)/96.); }
vec3 decL(vec3 c){ return pow(c,vec3(2.4))*8.; }
float D_G(float nh,float a){ float a2=a*a; float d=nh*nh*(a2-1.)+1.; return a2/(3.1416*d*d+1e-5); }
float specG(vec3 N,vec3 V,vec3 L,float r){ vec3 H=normalize(V+L); float nh=max(dot(N,H),0.); float a=max(r*r,.012); float lh=max(dot(L,H),.1); return D_G(nh,a)/(4.*lh*lh*(a+.5)); }
vec3 envCol(vec3 R,float rough){ // céu simples + brilho quente da cidade
  float h=R.y; vec2 uv=vec2(atan(R.x,R.z)/6.2832+.5, clamp(h*.5+.5,.02,.98)); return textureLod(uEnv,uv,rough*6.).rgb; }
float flashShadow(vec3 P,vec3 N){
#ifdef SHADOWS
  if(F[11].w<.5) return 1.; vec4 s=SMX*vec4(P+N*.03,1.); vec3 q=s.xyz/s.w*.5+.5; if(q.x<.0||q.y<.0||q.x>1.||q.y>1.||q.z>1.) return 1.; q.z-=.0009; float t=1./F[11].w;
  return .25*(texture(uShadow,q+vec3(-.6,-.35,0.)*t)+texture(uShadow,q+vec3(.35,-.6,0.)*t)+texture(uShadow,q+vec3(.6,.35,0.)*t)+texture(uShadow,q+vec3(-.35,.6,0.)*t));
#else
  return 1.;
#endif
}
struct Surf{ vec3 P,N,V,alb; float rough,metal,occ; };
void addL(inout vec3 dif,inout vec3 spe,Surf s,vec3 L,vec3 E,vec3 f0){ float nl=dot(s.N,L); if(nl<=0.) return; dif+=E*nl; spe+=E*nl*specG(s.N,s.V,L,s.rough)*f0; }
vec3 lightAll(Surf s,vec3 art,vec3 sms,vec3 dom,vec3 refl,float reflA){
  vec3 f0=mix(vec3(.04),s.alb,s.metal); vec3 dif=art*LAMP+SKYC*sms.x; vec3 spe=vec3(0.);
  dif+=(MOONC+vec3(.7,.8,1.)*FLASH*2.2)*sms.y+SUNC*sms.z;
  // brilho das lâmpadas pela direção dominante
  float dl=length(dom); if(dl>.05){ vec3 d=dom/dl; float nl=max(dot(s.N,d),0.); spe+=art*LAMP*specG(s.N,s.V,d,max(s.rough,.16))*nl*min(dl,1.)*f0*2.2; }
  if(sms.y>.02) spe+=MOONC*sms.y*specG(s.N,s.V,MOOND,max(s.rough,.12))*f0; if(sms.z>.02&&DAWN>.01) spe+=SUNC*sms.z*specG(s.N,s.V,SUND,max(s.rough,.1))*f0;
  // lanterna
  if(FLP.w>0.){ vec3 d=FLP.xyz-s.P; float r2=dot(d,d); float r=sqrt(r2); vec3 L=d/r; float c=dot(-L,FLD.xyz); if(c>FLD.w&&r<34.){ float k=smoothstep(FLD.w,FLC.w,c); k*=.72+.28*smoothstep(.975,.995,c)+.12*sin(c*520.)*smoothstep(.97,1.,c)*0.; float at=FLP.w*k/(1.+r2*.032)*smoothstep(34.,18.,r)*(.42+.58*smoothstep(1.,8.,r)); at*=flashShadow(s.P,s.N); addL(dif,spe,s,L,FLC.rgb*at,f0); } }
  for(int i=0;i<8;i++){ if(i>=NL) break; vec4 p=F[20+i],c=F[28+i],w=F[36+i]; vec3 d=p.xyz-s.P; float r2=dot(d,d); float R=p.w; if(r2>R*R) continue; float r=sqrt(r2); vec3 L=d/max(r,.001); float at=1.-r2/(R*R); at=at*at/(r2*.35+.35); if(c.w>-1.) at*=smoothstep(c.w,w.w,dot(-L,w.xyz)); addL(dif,spe,s,L,c.rgb*at,f0); }
  // reflexo do ambiente
  float nv=max(dot(s.N,s.V),0.); vec3 fr=f0+(max(vec3(1.-s.rough),f0)-f0)*pow(1.-nv,5.); vec3 R=reflect(-s.V,s.N); float la=dot(art,vec3(.35,.45,.2))*LAMP; vec3 ev=envCol(R,s.rough)*(.35+.65*sms.x)*(.5+min(la,1.4))+art*LAMP*.10; ev=mix(ev,refl,reflA); 
  return s.alb*(1.-s.metal)*dif*s.occ+spe*s.occ+ev*fr*s.occ; }
vec3 fogIt(vec3 c,vec3 P){ vec3 d=P-CAM; float r=length(d); vec3 v=d/max(r,.001); float k=FOG.w; float h=FOGH; float y0=CAM.y,dy=v.y; float a=abs(dy)<.001?exp(-y0*h)*r:exp(-y0*h)*(1.-exp(-dy*h*r))/(dy*h); float f=1.-exp(-k*(a+r*.22)); float gl=pow(max(dot(v,MOOND),0.),6.)*.35; float sg=pow(max(dot(v,SUND),0.),5.)*1.7*DAWN; vec3 fc=FOG.rgb*(1.+gl)+SUNC*sg*.25+vec3(.5,.6,.8)*FLASH*.30; return mix(c,fc,clamp(f,0.,.985)); }
`;
// ---------- cenário fixo ----------
const VS_STATIC = S_FRAME + `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aLF; layout(location=2) in vec3 aN; layout(location=3) in float aE; layout(location=4) in vec2 aUV; layout(location=5) in vec4 aLM; layout(location=6) in vec4 aT; layout(location=7) in vec4 aL;
uniform vec4 uMir; centroid out vec3 vP; out vec3 vN; centroid out vec3 vUV; out float vE; out vec3 vT;
#ifdef LM
centroid out vec2 vLM;
#else
centroid out vec3 vL; centroid out vec3 vS;
#endif
void main(){ vec3 P=vec3(aP.x*260.-130.,aP.y*68.-4.,aP.z*260.-130.); vN=aN; float fl=aLF.y;
#ifdef FOLIAGE
  float sw=sin(TIME*1.7+P.x*.7+P.z*.9)*.5+sin(TIME*3.1+P.x*2.1)*.25; if(fl==1.) P+=vec3(sw,.15*sw,sw*.6)*.09*(1.+RAIN); else if(fl==7.) P+=vec3(sw*.7,0.,sw)*.10*(1.+RAIN*1.5); else if(fl==5.) P.xz+=vec2(sw,sw*.7)*.07;
#endif
  vP=P; vE=aE; vT=aT.rgb*aT.rgb;
#ifdef ATLAS
  vUV=vec3(aUV/65535.,fl);
#else
  vUV=vec3(aUV/2048.,aLF.x);
#endif
#ifdef LM
  vLM=aLM.xy/65535.;
#else
  vS=aLM.xyz/255.; vS*=vS; vL=pow(aL.rgb,vec3(2.4))*8.;
#endif
  if(uMir.w>0.) P.y=2.*uMir.y-P.y; gl_Position=VP*vec4(P,1.); }`;
const FS_STATIC = S_FRAME + S_LIGHT + `
uniform sampler2DArray uC,uN; uniform sampler2D uLA,uLB,uAtlas,uRefl,uTr; uniform vec4 uMir;
centroid in vec3 vP; in vec3 vN; centroid in vec3 vUV; in float vE; in vec3 vT;
#ifdef LM
centroid in vec2 vLM;
#else
centroid in vec3 vL; centroid in vec3 vS;
#endif
out vec4 o;
float ripple(vec2 p,float t){ vec2 c=floor(p),f=fract(p)-.5; vec3 h=fract(sin(vec3(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(419.2,371.9))))*43758.5453); float k=fract(t*(.7+h.z*.5)+h.z*7.); vec2 q=f-(h.xy-.5)*.5; float d=length(q); return sin(clamp((d-k*.45)*42.,-3.14,3.14))*(1.-k)*smoothstep(.5,.35,d)*step(d,k*.5+.08); }
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(CAM-vP); vec3 alb; float rough=.85,metal=0.; vec3 Ng=N; float occ=1.;
#ifdef FOLIAGE
  if(!gl_FrontFacing) N=-N;
#endif
#ifdef LM
  vec3 art=decL(texture(uLA,vLM).rgb); vec3 sms=texture(uLB,vLM).rgb; sms*=sms; sms.yz*=1.25;
#else
  vec3 art=vL; vec3 sms=vS; sms.yz*=1.25;
#endif
  float eA=1.;
#ifdef ATLAS
  vec4 t=texture(uAtlas,vUV.xy);
 #ifdef FOLIAGE
  float a=(t.a-.42)/max(fwidth(t.a),.06)+.5; if(a<.35) discard; eA=clamp(a,0.,1.); alb=t.rgb/max(t.a,.05)*vT; rough=.8; art*=1.15;
 #else
  if(t.a<.02) discard; eA=t.a; alb=t.rgb/max(t.a,.02)*vT; rough=.62; if(vUV.z==4.){ rough=mix(.8,.18,WET); alb*=1.-.4*WET; }
 #endif
#else
  vec4 tc=texture(uC,vUV); alb=tc.rgb*vT;
  #ifndef LM
  float nv17=0.; if(vUV.z>16.5&&vUV.z<17.5){ // rocha: a neve assenta onde é plano
    vec2 nq=vP.xz*.045+vP.y*.021; float nn=texture(uNoise,nq).r*.6+texture(uNoise,vP.xz*.19).g*.4; nv17=smoothstep(.56,.74,Ng.y+(nn-.5)*.55+(dot(tc.rgb,vec3(.33))-.17)*.5); alb=mix(alb,vec3(.76,.80,.86),nv17); }
  #endif
  #ifdef GROUND
  float pis=0.; vec2 pg=vec2(0.); if(vUV.z<.5){ float ds=length(vP-CAM); if(ds<46.){ vec2 q=(vP.xz+48.)/96.; vec2 e=vec2(1./float(textureSize(uTr,0).x),0.); pis=texture(uTr,q).r; pg=vec2(texture(uTr,q+e.xy).r-texture(uTr,q-e.xy).r,texture(uTr,q+e.yx).r-texture(uTr,q-e.yx).r); float fd=smoothstep(46.,22.,ds); pis*=fd; pg*=fd*.085/(192.*e.x); alb*=1.-pis*vec3(.34,.29,.22); 
   #ifdef LOWQ
    alb*=clamp(1.+dot(pg,normalize(MOOND.xz+vec2(.001)))*.55,.55,1.35);
   #endif
  } }
  #endif
 #ifndef LOWQ
  vec3 tn=texture(uN,vUV).rgb; rough=tn.b; vec2 nxy=(tn.rg*2.-1.); vec3 T=abs(Ng.y)>.9?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),Ng)); vec3 B=abs(Ng.y)>.9?vec3(0.,0.,sign(Ng.y)):-cross(Ng,T); 
  float nk=1.; vec3 refl=vec3(0.); float ra=0.;
  #ifdef GROUND
  float big=texture(uNoise,vP.xz*.021).r, md=texture(uNoise,vP.xz*.083+.3).g; float lay=vUV.z; float wetK=lay==3.?.35:1.; float hgt=dot(tc.rgb,vec3(.33)); float pud=smoothstep(.50,.64,big*.72+md*.34-hgt*.12+(lay==0.?.06:-.05))*smoothstep(.05,.7,WET)*wetK; float wet=WET*wetK;
  alb*=mix(1.,lay==0.?.52:.62,wet*.85); rough=mix(rough,rough*.42,wet); nk=mix(1.,.55,wet)*(1.-.94*pud); rough=mix(rough,.045,pud); alb*=1.-.35*pud; 
  vec2 rp=vec2(0.); 
   #ifdef RIPPLES
  if(RAIN>.02&&pud>.05){ vec2 e=vec2(.03,0.); vec2 q=vP.xz*2.6; float t0=TIME; float h0=ripple(q,t0)+ripple(q*1.7+3.3,t0*1.1); rp=vec2(ripple(q+e.xy,t0)+ripple((q+e.xy)*1.7+3.3,t0*1.1)-h0,ripple(q+e.yx,t0)+ripple((q+e.yx)*1.7+3.3,t0*1.1)-h0)*.55*RAIN; }
   #endif
  nxy=nxy*nk*(1.-.7*pis)+rp*pud*.35+pg*.9; { float l2=dot(nxy,nxy); if(l2>.72) nxy*=sqrt(.72/l2); } 
  #endif
  N=normalize(Ng*sqrt(max(1.-dot(nxy,nxy),.1))+T*nxy.x+B*nxy.y);
  #ifdef GROUND
   #ifdef REFL
  if(uMir.w<=0.){ vec2 suv=gl_FragCoord.xy/RES.xy; vec2 off=(N.xz)*vec2(.055,.13)*(1.-.35*pud); float lod=clamp(rough*7.5,0.,4.5); refl=textureLod(uRefl,suv+off,lod).rgb; ra=smoothstep(.62,.16,rough)*wet; }
   #endif
  #endif
  #ifndef LM
  if(nv17>0.) { N=normalize(mix(N,Ng,nv17*.75)); rough=mix(rough,.8,nv17); }
  #endif
  // relevo reage à direção principal da luz
  vec3 dom=(texture(uPD,probeUV(vP)).rgb*2.-1.)*1.4; float r0=.55+.45*dot(Ng,dom),r1=.55+.45*dot(N,dom); art*=clamp(r1/max(r0,.18),.35,1.9); sms.y*=clamp((.3+dot(N,MOOND))/max(.3+dot(Ng,MOOND),.1),.0,1.7); sms.z*=clamp((.12+dot(N,SUND))/max(.12+dot(Ng,SUND),.05),.0,2.2);
  occ=1.;
 #endif
#endif
#if defined(LOWQ)||defined(ATLAS)
  vec3 dom=vec3(0.,.5,0.); vec3 refl=vec3(0.); float ra=0.;
#endif
  Surf s=Surf(vP,N,V,alb,clamp(rough,.03,1.),metal,occ);
#ifdef LOWQ
  vec3 c=alb*(art*LAMP+SKYC*sms.x+(MOONC+vec3(.7,.8,1.)*FLASH*2.2)*sms.y+SUNC*sms.z); for(int i=0;i<4;i++){ if(i>=NL) break; vec4 p=F[20+i],q=F[28+i]; vec3 d=p.xyz-vP; float r2=dot(d,d); if(r2>p.w*p.w||q.w>-1.) continue; float at=1.-r2/(p.w*p.w); c+=alb*q.rgb*at*at/(r2*.35+.35)*max(dot(N,normalize(d)),0.); }
#else
  vec3 c=lightAll(s,art,sms,dom,refl,ra);
 #ifndef ATLAS
  #ifndef LM
  if(vUV.z>10.5&&vUV.z<13.5){ // vidro das janelas
    vec3 R=reflect(-V,N); float fr=.04+.96*pow(1.-max(dot(N,V),0.),5.); c+=envCol(R,.08)*fr*.7; }
  #endif
 #endif
#endif
#if defined(GROUND)&&!defined(LOWQ)
  if(vUV.z<.5){ float dg=length(vP-CAM); if(dg<13.){ vec2 cl=floor(vP.xz*64.); vec3 h=fract(sin(vec3(dot(cl,vec2(12.99,78.23)),dot(cl,vec2(39.35,11.14)),dot(cl,vec2(73.16,52.24))))*43758.5); float bril=step(.972,h.x)*pow(max(sin(h.y*6.28+dot(V.xz,vec2(23.,31.))+h.z*9.),0.),14.); c+=bril*smoothstep(13.,5.,dg)*(art*LAMP*1.6+MOONC*sms.y*3.+SUNC*sms.z*1.2)*(1.-pis); } }
#endif
  if(vE>0.) c+=alb*vE*vE*EMI*
#ifdef ATLAS
  4.2;
#else
  (vUV.z>15.5?6.5:vUV.z>12.5?1.7:2.6);
#endif
  o=vec4(fogIt(c,vP),1.);
#ifdef ATLAS
 #ifdef FOLIAGE
  o.a=eA;
 #else
  o=vec4(o.rgb*eA,eA);
 #endif
#endif
}`;
// ---------- objetos (rígidos e com ossos) ----------
const VS_OBJ = S_FRAME + `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec4 aBI; layout(location=3) in vec4 aBW;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; layout(location=7) in vec4 iT; layout(location=8) in vec4 iX; layout(location=9) in vec4 iG;
uniform vec3 uLo,uHi,uOff; uniform vec4 uMir; uniform highp sampler2D uBones; uniform vec4 uPlane; // sombra plana
out vec3 vP; out vec2 vUV; flat out vec4 vT,vX,vG; out vec3 vR0,vR1,vR2; out vec3 vB;
void main(){ vec3 p=uLo+aP*(uHi-uLo)-uOff; vB=p; vec4 r0,r1,r2;
#ifdef SKIN
  int row=int(iX.w); r0=vec4(0.);r1=r0;r2=r0; for(int k=0;k<4;k++){ float w=aBW[k]; if(w<=0.) continue; int b=int(aBI[k])*3; r0+=texelFetch(uBones,ivec2(b,row),0)*w; r1+=texelFetch(uBones,ivec2(b+1,row),0)*w; r2+=texelFetch(uBones,ivec2(b+2,row),0)*w; }
#else
  r0=iA;r1=iB;r2=iC;
#endif
  vec4 q=vec4(p,1.); vec3 P=vec3(dot(r0,q),dot(r1,q),dot(r2,q)); vR0=r0.xyz; vR1=r1.xyz; vR2=r2.xyz; vUV=aUV; vT=iT; vX=iX; vG=iG;
#ifdef PLANAR
  // iG: direção da luz (xyz) e altura do chão (w)
  float h=max(P.y-iG.w,0.); P=vec3(P.x-iG.x/iG.y*h, iG.w+.022, P.z-iG.z/iG.y*h);
#endif
  vP=P; if(uMir.w>0.) P.y=2.*uMir.y-P.y; gl_Position=VP*vec4(P,1.); }`;
const FS_OBJ = S_FRAME + S_LIGHT + `
uniform sampler2DArray uC,uN,uM; in vec3 vP; in vec2 vUV; flat in vec4 vT,vX,vG; in vec3 vR0,vR1,vR2; in vec3 vB; out vec4 o;
void main(){
#ifdef PLANAR
  o=vec4(0.,0.,0.,vT.w); return;
#else
  vec3 uv=vec3(vUV,vX.x); float dis=vX.z; float nz=0.,ed=0.;
  if(dis>0.){ nz=texture(uNoise,vB.xy*1.9+vB.z*.7).r*.65+texture(uNoise,vB.zy*4.3+.4).g*.35; nz=nz*.8+(1.-clamp(vB.y/1.9,0.,1.))*.2; float k=dis*1.12-.06; if(nz<k) discard; ed=smoothstep(k+.10,k,nz); }
  vec3 alb=texture(uC,uv).rgb; vec3 m=texture(uM,uv).rgb; 
 #ifdef LOWQ
  vec3 nb=normalize(texture(uN,uv).rgb*2.-1.);
 #else
  vec3 nb=normalize(texture(uN,uv).rgb*2.-1.);
 #endif
  vec3 N=normalize(vec3(dot(vR0,nb),dot(vR1,nb),dot(vR2,nb))); vec3 V=normalize(CAM-vP);
  float emis=clamp((m.b-.53)*2.2,0.,1.), metal=smoothstep(.16,.06,m.b), geada=0.;
 #ifndef SKIN
  if(vX.z<-.5){ float nn=texture(uNoise,vP.xz*.35+vP.y*.13).r; geada=smoothstep(.62,.84,N.y+(nn-.5)*.5); alb=mix(alb,vec3(.74,.78,.84),geada); metal*=1.-geada; m.r=mix(m.r,.85,geada); }
 #endif
  float mask=clamp(1.-abs(m.b-.25)*7.,0.,1.)*(1.-geada); float ice=step(1.5,vT.w); alb=mix(alb,alb*vT.rgb*1.22,mask)*min(vT.w,1.); alb=mix(alb,vec3(.30,.52,.68)*(.55+1.1*dot(alb,vec3(.4))),ice*.8);
  vec3 pu=probeUV(vP); vec3 A=decL(texture(uPA,pu).rgb); vec3 D=(texture(uPD,pu).rgb*2.-1.)*1.4; vec3 S=texture(uPS,pu).rgb; S.x*=S.x;
  vec3 art=A*max(.18,1.+dot(N,D)); vec3 sms=vec3(S.x*(.62+.38*N.y),S.y*max(dot(N,MOOND),0.),S.z*max(dot(N,SUND),0.));
  float rough=clamp(m.r,.05,1.)*mix(1.,.38,ice); float wet=WET*S.x; rough=mix(rough,rough*.6,wet*.8); alb*=1.-.22*wet;
 #ifdef LOWQ
  vec3 c=alb*(art*LAMP+SKYC*sms.x+(MOONC+vec3(.7,.8,1.)*FLASH*2.2)*sms.y+SUNC*sms.z)*m.g; for(int i=0;i<4;i++){ if(i>=NL) break; vec4 p=F[20+i],q=F[28+i]; vec3 d=p.xyz-vP; float r2=dot(d,d); if(r2>p.w*p.w||q.w>-1.) continue; float at=1.-r2/(p.w*p.w); c+=alb*q.rgb*at*at/(r2*.35+.35)*max(dot(N,normalize(d)),0.); }
 #else
  Surf s=Surf(vP,N,V,alb,rough,metal,mix(.35,1.,m.g)); vec3 c=lightAll(s,art,sms,D,vec3(0.),0.);
  // contorno de luz para destacar do fundo
  float rim=pow(1.-max(dot(N,V),0.),3.5)*(.5+.5*N.y); c+=(SKYC*1.1+art*LAMP*.55+MOONC*.6*S.y)*rim*m.g*(.35+alb);
 #endif
 #ifdef SKIN
  c+=alb*(art*LAMP*.30+SKYC*(.55+.45*N.y)*.55+vec3(.010,.013,.020))*m.g; // luz de preenchimento: ninguém vira silhueta preta
 #endif
  c+=ice*vec3(.22,.55,.85)*(pow(1.-max(dot(N,V),0.),2.2)*.85+.07);
  c+=vG.rgb*emis*vG.w; c+=vec3(1.,.66,.36)*vX.y*(.05+alb*.85); c+=vG.rgb*ed*7.+vec3(1.,.42,.10)*ed*ed*5.*step(.001,dis);
  o=vec4(fogIt(c,vP),1.);
#endif
}`;
const FS_DEPTH = `uniform sampler2D uAtlas; void main(){}`;
// ---------- céu ----------
const VS_FS = `out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,1.,1.); }`;
const FS_SKY = S_FRAME + `
uniform mat4 uIVP; uniform sampler2D uNoise; uniform vec4 uSky[4]; in vec2 vUV; out vec4 o; // 0 topo,1 meio,2 horizonte,3 nuvem
void main(){ vec4 a=uIVP*vec4(vUV*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-CAM); float y=max(d.y,0.); vec3 c=mix(uSky[2].rgb,uSky[1].rgb,smoothstep(0.,.22,y)); c=mix(c,uSky[0].rgb,smoothstep(.15,.75,y));
  float md=dot(d,MOOND); vec3 mc=vec3(.95,.93,.85); 
  vec2 q=d.xz/max(d.y+.12,.06); float n1=texture(uNoise,q*.045+TIME*.0011).r,n2=texture(uNoise,q*.13-TIME*.0017).g,n3=texture(uNoise,q*.37+TIME*.002).b; float cl=smoothstep(uSky[3].w,uSky[3].w+.30,n1*.58+n2*.28+n3*.14)*smoothstep(.0,.13,d.y);
  // estrelas
  vec2 su=vec2(atan(d.x,d.z)*58.,asin(clamp(d.y,-1.,1.))*62.); vec2 sc=floor(su); vec3 sh=fract(sin(vec3(dot(sc,vec2(12.99,78.23)),dot(sc,vec2(39.35,11.14)),dot(sc,vec2(73.16,52.24))))*43758.5); vec2 sf=fract(su)-.5-(sh.xy-.5)*.7; float st=smoothstep(.10+.06*sh.x,.0,length(sf))*step(.80,sh.z)*smoothstep(.05,.35,d.y)*(.55+.45*sin(TIME*(1.5+sh.x*3.)+sh.y*30.)); c+=mix(vec3(.7,.82,1.),vec3(1.,.86,.7),sh.y)*st*(.35+.9*sh.x*sh.x)*uSky[0].w;
  // lua
  float disc=smoothstep(.99935,.99955,md); vec3 mt=mc*(.78+.35*texture(uNoise,d.xy*9.).r); float halo=pow(max(md,0.),240.)*.55+pow(max(md,0.),18.)*.10; c+=vec3(.55,.68,.95)*halo*uSky[1].w; c=mix(c,mt*2.4*uSky[1].w+c,disc);
  // sol
  float sn=dot(d,SUND); c+=SUNC*(pow(max(sn,0.),420.)*5.+pow(max(sn,0.),14.)*.28+pow(max(sn,0.),3.)*.10)*DAWN; 
  float lit=.35+.65*pow(max(md,0.),5.)*uSky[1].w; vec3 cc=uSky[3].rgb*(.45+.75*n2)*(lit+.35)+SUNC*pow(max(sn,0.),4.)*.55*DAWN; cc+=vec3(.6,.7,1.)*FLASH*1.6*(.25+n1); c=mix(c,cc,cl*.93);
  c=mix(c,FOG.rgb+SUNC*pow(max(sn,0.),5.)*.42*DAWN,smoothstep(.16,-.02,d.y)*.92); c+=vec3(.5,.6,.9)*FLASH*.35; o=vec4(c,1.); }`;
// ---------- brilhos, cones de luz, partículas ----------
const VS_GLOW = S_FRAME + `
layout(location=0) in vec4 iP; layout(location=1) in vec4 iC; uniform vec4 uMir; uniform vec4 uR,uU; out vec2 q; out vec4 c;
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=k; vec3 P=iP.xyz; if(uMir.w>0.) P.y=2.*uMir.y-P.y; vec3 d=CAM-P; float r=length(d); float s=iP.w*(1.+min(r*.008,.5)); P+=d/r*min(.35,r*.3); P+=(uR.xyz*k.x+uU.xyz*k.y)*s; c=iC; float kd=iC.a; float fl=kd>2.5&&kd<3.5?step(.5,fract(TIME*1.5+iP.x*3.7+iP.z*2.3+iP.y)):kd>3.5?smoothstep(.4,.6,sin(TIME*2.5)*.5+.5):1.; c.rgb*=(kd<.5||kd>4.5?1.:1.)*(kd<4.5?EMI:1.)*mix(.55,1.,fl)*exp(-r*FOG.w*.55)*smoothstep(s*.55,s*1.9+.1,r); c.a=1.; gl_Position=VP*vec4(P,1.); }`;
const FS_GLOW = `in vec2 q; in vec4 c; out vec4 o; uniform float uK; void main(){ float d=dot(q,q); if(d>1.) discard; float r=max(1.-d,0.); float g=r*r*r*r*.10+pow(r,16.)*.60; o=vec4(c.rgb*g*uK,0.); }`;
const VS_BEAM = S_FRAME + `
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; out vec2 q; out vec4 c; out vec3 P0; // A: origem+raio0, B: direção+comprimento, C: cor + raio1
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 d=iB.xyz; vec3 v=normalize(CAM-(iA.xyz+d*iB.w*.4)); vec3 s=normalize(cross(d,v)); float w=mix(iA.w,iC.w,k.y); vec3 P=iA.xyz+d*(iB.w*k.y)+s*((k.x*2.-1.)*w); q=vec2(k.x*2.-1.,k.y); float al=abs(dot(d,v)); c=vec4(iC.rgb*smoothstep(1.,.72,al),1.); P0=P; gl_Position=VP*vec4(P,1.); }`;
const FS_BEAM = S_FRAME + `uniform sampler2D uNoise; in vec2 q; in vec4 c; in vec3 P0; out vec4 o; void main(){ float e=max(1.-q.x*q.x,0.); e=e*e; float f=smoothstep(0.,.03,q.y)*pow(clamp(1.-q.y,0.,1.),1.6); float n=.55+.9*texture(uNoise,P0.xy*.11+vec2(TIME*.012,-TIME*.01)+P0.z*.07).r*texture(uNoise,P0.zy*.23-TIME*.013).g*1.6; o=vec4(c.rgb*e*f*n,0.); }`;
const VS_PART = S_FRAME + `
layout(location=0) in vec4 iP; layout(location=1) in vec4 iC; layout(location=2) in vec4 iX; uniform vec4 uR,uU; uniform vec4 uMir; out vec2 uv; out vec4 c; out vec3 vP; // X: rot, celula, esticar, luz
void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float a=iX.x; float ky=k.y*(1.+max(iX.z,0.)); vec2 r=vec2(k.x*cos(a)-ky*sin(a),k.x*sin(a)+ky*cos(a)); vec3 P=iP.xyz; if(iX.z>=0.){ P+=(uR.xyz*r.x+uU.xyz*r.y)*iP.w; } else { P+=vec3(r.x,0.,r.y)*iP.w; } float ce=iX.y; vec2 cl=vec2(mod(ce,8.),floor(ce/8.)); uv=(cl+vec2(k.x*.5+.5,.5-k.y*.5)*.96+.02)/8.; c=iC; vP=P; float nr=length(iP.xyz-CAM); c*=smoothstep(iP.w*1.0+.10,iP.w*3.4+.45,nr); if(uMir.w>0.) P.y=2.*uMir.y-P.y; c.rgb*=iX.w; gl_Position=VP*vec4(P,1.); }`;
const FS_PART = S_FRAME + `uniform sampler2D uPart; in vec2 uv; in vec4 c; in vec3 vP; out vec4 o; void main(){ vec4 t=texture(uPart,uv); float r=length(vP-CAM); float f=exp(-r*FOG.w*.7)*smoothstep(.25,.8,r); o=vec4(t.rgb*c.rgb*t.a,t.a*c.a)*f; }`;
// linhas: rastros de bala e chuva
const VS_TRAC = S_FRAME + `layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; out vec2 q; out vec4 c; void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 P=mix(iA.xyz,iB.xyz,k.y); vec3 d=normalize(iB.xyz-iA.xyz),v=normalize(CAM-P); vec3 s=normalize(cross(d,v)); P+=s*(k.x*2.-1.)*iA.w; q=vec2(k.x*2.-1.,k.y); c=iC; gl_Position=VP*vec4(P,1.); }`;
const FS_TRAC = `in vec2 q; in vec4 c; out vec4 o; void main(){ float e=1.-q.x*q.x; o=vec4(c.rgb*e*e*mix(.15,1.,q.y)*c.a,0.); }`;
const VS_RAIN = S_FRAME + `uniform vec4 uBox; out float a; out vec2 q; float h(float n){return fract(sin(n)*43758.5453);} void main(){ float id=float(gl_InstanceID); vec3 r=vec3(h(id*1.31),h(id*2.17+3.),h(id*3.73+7.)); vec3 b=vec3(uBox.x,uBox.y,uBox.x); vec3 vel=vec3(1.2,-15.-4.*r.x,.5); vec3 P=r*b*2.+vel*TIME; P=mod(P-CAM+b,b*2.)-b+CAM; vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1); vec3 d=normalize(vel); vec3 v=normalize(CAM-P); vec3 s=normalize(cross(d,v)); float ds=length(CAM-P); P+=-d*k.y*(.42+.25*r.y)+s*(k.x*2.-1.)*(.0035+ds*.0006); q=vec2(k.x*2.-1.,k.y); a=smoothstep(uBox.x,uBox.x*.5,ds)*smoothstep(.5,1.6,ds)*uBox.z*step(0.,P.y); gl_Position=VP*vec4(P,1.); }`;
const FS_RAIN = S_FRAME + `in float a; in vec2 q; out vec4 o; uniform vec4 uRC; void main(){ o=vec4((uRC.rgb+vec3(.6,.7,.9)*FLASH)*a*(1.-q.x*q.x)*q.y,0.); }`;
// decalques no chão e nas paredes
const VS_DECAL = S_FRAME + `layout(location=0) in vec4 iP; layout(location=1) in vec4 iN; layout(location=2) in vec4 iC; layout(location=3) in vec4 iX; out vec2 uv; out vec4 c; out vec3 vP; flat out vec3 n; flat out float glw; void main(){ vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec3 N=iN.xyz; vec3 T=normalize(abs(N.y)>.9?vec3(cos(iN.w),0.,sin(iN.w)):cross(vec3(0.,1.,0.),N)); vec3 B=cross(N,T); vec3 P=iP.xyz+(T*k.x*iX.z+B*k.y)*iP.w+N*.012; float ce=iX.x; vec2 cl=vec2(mod(ce,8.),floor(ce/8.)); uv=(cl+vec2(k.x*.5+.5,.5-k.y*.5)*.94+.03)/8.; c=iC; vP=P; n=N; glw=iX.y; gl_Position=VP*vec4(P,1.); }`;
const FS_DECAL = S_FRAME + S_LIGHT + `uniform sampler2D uPart; in vec2 uv; in vec4 c; in vec3 vP; flat in vec3 n; flat in float glw; out vec4 o; void main(){ vec4 t=texture(uPart,uv); float a=t.a*c.a; if(a<.01) discard; vec3 pu=probeUV(vP); vec3 A=decL(texture(uPA,pu).rgb); vec3 S=texture(uPS,pu).rgb; vec3 col=c.rgb*t.rgb*(A*LAMP*1.3+SKYC*S.x+MOONC*S.y*.6+SUNC*S.z*.5); if(FLP.w>0.){ vec3 d=FLP.xyz-vP; float r=length(d); float k=smoothstep(FLD.w,FLC.w,dot(-d/r,FLD.xyz)); col+=c.rgb*t.rgb*FLC.rgb*FLP.w*k*max(dot(n,d/r),0.)/(1.+r*r*.032); } col+=c.rgb*t.rgb*glw; o=vec4(fogIt(col,vP)*a,a); }`;
// ---------- pós-processamento ----------
const FS_DOWN = `uniform sampler2D uT; uniform vec4 uP; in vec2 vUV; out vec4 o; void main(){ vec2 h=uP.xy; vec3 c=texture(uT,vUV).rgb*4.; c+=texture(uT,vUV-h).rgb+texture(uT,vUV+h).rgb+texture(uT,vUV+vec2(h.x,-h.y)).rgb+texture(uT,vUV-vec2(h.x,-h.y)).rgb; c/=8.; if(uP.z>0.){ c=min(c,vec3(24.)); float l=max(c.r,max(c.g,c.b)); float k=max(l-uP.z,0.); k=k*k/(k*k+uP.w*l+.0001)*0.+max(l-uP.z,0.)/max(l,.0001); c*=k; } o=vec4(c,1.); }`;
const FS_UP = `uniform sampler2D uT; uniform vec4 uP; in vec2 vUV; out vec4 o; void main(){ vec2 h=uP.xy; vec3 c=texture(uT,vUV+vec2(-h.x*2.,0.)).rgb+texture(uT,vUV+vec2(0.,h.y*2.)).rgb+texture(uT,vUV+vec2(h.x*2.,0.)).rgb+texture(uT,vUV+vec2(0.,-h.y*2.)).rgb; c+=(texture(uT,vUV+vec2(-h.x,h.y)).rgb+texture(uT,vUV+h).rgb+texture(uT,vUV+vec2(h.x,-h.y)).rgb+texture(uT,vUV-h).rgb)*2.; o=vec4(c/12.*uP.z,1.); }`;
const FS_POST = `uniform sampler2D uT,uB,uNoise; uniform vec4 uP[5]; in vec2 vUV; out vec4 o; // 0: res,tempo,expo 1: dano,baixaVida,vinheta,granulação 2: tinta sombra rgb, contraste 3: tinta luz rgb, saturação 4: flash, aberração, bloom, nitidez
vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
void main(){ vec2 px=1./uP[0].xy; vec2 d=vUV-.5; float r2=dot(d,d); vec3 c; float ab=uP[4].y*(.3+r2*3.); if(ab>.0001){ c=vec3(texture(uT,vUV+d*ab).r,texture(uT,vUV).g,texture(uT,vUV-d*ab).b); } else c=texture(uT,vUV).rgb;
  if(uP[4].w>0.){ vec3 a=texture(uT,vUV+vec2(px.x,0.)).rgb+texture(uT,vUV-vec2(px.x,0.)).rgb+texture(uT,vUV+vec2(0.,px.y)).rgb+texture(uT,vUV-vec2(0.,px.y)).rgb; vec3 e=c-a*.25; c+=clamp(e,-c*.35,c*.35)*uP[4].w; c=max(c,0.); }
  c+=texture(uB,vUV).rgb*uP[4].z; c*=uP[0].w; c=aces(c*1.35); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uP[3].w*(1.-.55*uP[1].y)); c*=mix(uP[2].rgb,uP[3].rgb,smoothstep(.0,.7,l)); c=mix(vec3(.18),c,uP[2].w); c=max(c,0.); c=pow(c,vec3(1./2.2));
  float vg=1.-smoothstep(.18,.62,r2*1.35)*uP[1].z; c*=vg; float edge=smoothstep(.10,.42,r2); float pul=.75+.25*sin(uP[0].z*5.); c=mix(c,vec3(.55,.03,.02)*(.25+l),edge*clamp(uP[1].x+uP[1].y*.65*pul,0.,.85)); 
  float g=fract(sin(dot(vUV*uP[0].xy+fract(uP[0].z)*61.,vec2(12.9898,78.233)))*43758.5453)-.5; c+=g*uP[1].w*(1.-l*.7); c=mix(c,vec3(1.),uP[4].x); o=vec4(c,1.); }`;
