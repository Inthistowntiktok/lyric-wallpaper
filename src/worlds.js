// Realistic worlds, drawn on the graphics card (WebGL 2).
// Planet maps: Solar System Scope (CC BY 4.0, solarsystemscope.com/textures), based on NASA data.
// Europa map: NASA / JPL / USGS (public domain).
// makeWorlds(base) returns { draw(kind, W, H, X, Y, S, time, beat) -> canvas or null, has(kind) }
window.makeWorlds=base=>{
const cv=document.createElement('canvas');
const gl=cv.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'high-performance'});
if(!gl)return null;
const hdr=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');
gl.getExtension('OES_texture_float_linear');
const aniso=gl.getExtension('EXT_texture_filter_anisotropic'),small=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const maxSide=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),small?2048:8192);

const VS=`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD=`#version 300 es
precision highp float;precision highp int;
out vec4 O;uniform vec2 uRes,uC;uniform float uR,uT,uB,uPx,uSt;uniform sampler2D a,b,c,d,s;
#define PI 3.14159265
float h1(vec3 p){uvec3 q=uvec3(ivec3(p)+32768)*uvec3(1597334673u,3812015801u,2798796415u);uint n=(q.x^q.y^q.z)*1597334673u;n^=n>>15;n*=2246822519u;return float(n>>8)/16777216.;}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
const mat3 RM=mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
float fbm(vec3 p,int n){float v=0.,m=.5;for(int i=0;i<n;i++){v+=m*vn(p);p=RM*p*2.03;m*=.5;}return v;}
vec2 sph(vec3 n){return vec2(atan(n.x,n.z)/(2.*PI)+.5,acos(clamp(n.y,-1.,1.))/PI);}
// equirectangular lookup without the seam a jump in longitude would cause
vec4 eq(sampler2D t,vec3 n){vec2 u=sph(n);float v=fract(u.x+.5)-.5;vec2 dx=dFdx(u),dy=dFdy(u);float ex=dFdx(v),ey=dFdy(v);
 if(abs(ex)<abs(dx.x))dx.x=ex;if(abs(ey)<abs(dy.x))dy.x=ey;return textureGrad(t,u,dx,dy);}
vec3 black(float T){T=clamp(T,900.,16000.)/100.;vec3 k;k.r=T<=66.?1.:clamp(1.2929*pow(T-60.,-.1332),0.,1.);
 k.g=T<=66.?clamp(.39008*log(T)-.63184,0.,1.):clamp(1.12989*pow(T-60.,-.07551),0.,1.);k.b=T>=66.?1.:T<=19.?0.:clamp(.54321*log(T-10.)-1.19625,0.,1.);return pow(k,vec3(2.2));}
vec3 sky(vec3 r){vec3 m=texture(s,sph(r)).rgb;vec3 o=pow(m,vec3(1.35))*.55;
 // sharp pin-point stars over the photographed Milky Way
 for(int k=0;k<2;k++){float g=k==0?95.:210.;vec3 q=r*g,i=floor(q+.5),e=q-i;float z=h1(i+float(k)*71.);if(z>.985){vec3 j=vec3(h1(i+3.),h1(i+5.),h1(i+9.))-.5;vec3 w=normalize(i+j*.6);float dd=length(r-w)/uSt;
  float m=pow(h1(i+13.),9.)*(k==0?5.:1.4)+.07;o+=black(mix(3200.,11000.,h1(i+17.)))*m*exp(-dd*dd*1.1);}}
 return o;}
`;
// ---------- planets
const PLANET=HEAD+`uniform vec3 uSun;uniform mat3 uRot,uRotC;uniform vec3 uTau;uniform float uMie,uThick;uniform int uKind;
float opt(vec3 p,float H){ // air between a point and the sun
 float B=dot(p,uSun),Ra=1.+uThick,q=sqrt(max(B*B-dot(p,p)+Ra*Ra,0.))-B,o=0.,l=q/5.;
 for(int i=0;i<5;i++){vec3 x=p+uSun*l*(float(i)+.5);o+=exp(-max(length(x)-1.,0.)/H)*l;}return o;}
float lum(vec3 v){return dot(v,vec3(.3,.59,.11));}
vec3 bump(vec3 n,sampler2D t,float k,mat3 R){ // slopes read from the map's own brightness
 vec3 x=normalize(cross(vec3(0,1,0),n)),y=cross(n,x);float e=max(2.2*uPx/uR,.0007);
 float h=lum(texture(t,sph(R*n)).rgb),hx=lum(eq(t,R*normalize(n+x*e)).rgb),hy=lum(eq(t,R*normalize(n+y*e)).rgb);
 return normalize(n-(x*(hx-h)+y*(hy-h))*k/e*.0011);}
void main(){
 vec2 f=(gl_FragCoord.xy-uC)/uR;float r2=dot(f,f),r=sqrt(r2);
 vec3 bgd=normalize(vec3((gl_FragCoord.xy-uRes*.5)/uRes.y*1.15,-1.));bgd=mat3(.82,.21,.53,-.45,.82,.36,-.36,-.53,.77)*bgd;
 vec3 col=sky(bgd)*(uKind==3?.6:.95);
 float cover=smoothstep(1.+.75*uPx/uR,1.-.75*uPx/uR,r);
 vec3 L=uSun;bool hit=r2<1.;
 vec3 sun=vec3(1.,.97,.92)*4.6;float H=uThick*.105;vec3 beta=uTau/max(H,1e-5);float mie=uMie/max(H,1e-5);
 // rings behind the planet are drawn first
 vec4 ring=vec4(0);float rz=-9.;vec3 rn=normalize(vec3(-.30,.88,.27));
 if(uKind==7){rz=-(f.x*rn.x+f.y*rn.y)/rn.z;vec3 q=vec3(f,rz);float d0=length(q);float u=(d0-1.24)/(2.27-1.24);
  if(u>0.&&u<1.){vec4 t=texture(b,vec2(u,.5));float B=dot(q,L);float sh=smoothstep(.985,1.015,length(q-L*B));if(B>0.)sh=1.;
   float grain=.93+.14*vn(vec3(d0*900.,0,0));ring=vec4(t.rgb*grain*sun*.62*(.03+.97*sh),t.a*.96);}}
 if(ring.a>0.&&(!hit||rz<sqrt(max(1.-r2,0.))))col=mix(col,ring.rgb,ring.a);
 if(r<1.+.75*uPx/uR){
  vec3 n=vec3(f,sqrt(max(1.-r2,0.)));n=normalize(n);vec3 o=uRot*n,V=vec3(0,0,1),m=n,alb=vec3(.5),glow=vec3(0),spec=vec3(0);float NL=dot(n,L);
  float lit;
  if(uKind==0){ // Earth
   alb=eq(a,o).rgb;vec4 k=eq(c,o);vec3 t=eq(d,o).rgb*2.-1.;vec3 x=normalize(cross(uRot[1]*0.+vec3(uRot[0][1],uRot[1][1],uRot[2][1]),n)),y=cross(n,x);
   m=normalize(n+(x*t.x+y*t.y)*.85);float sea=smoothstep(.35,.75,k.g);
   alb=mix(pow(alb,vec3(1.06))*1.12,vec3(.006,.022,.058)+alb*.10,sea);
   vec3 oc=uRotC*n;float e=.0022;float cl=eq(b,oc).r;vec3 ld=normalize(L-n*NL);float cs=eq(b,uRotC*normalize(n+ld*.0055)).r,c2=eq(b,uRotC*normalize(n+ld*e)).r;
   float cd=smoothstep(.10,.92,cl);lit=max(dot(m,L),0.);
   vec3 h=normalize(L+V);float nh=max(dot(n,h),0.);spec=vec3(1.,.93,.82)*sea*(pow(nh,90.)*1.5+pow(nh,14.)*.10)*max(NL,0.)*(1.-cd);
   alb*=1.-.62*smoothstep(.15,.9,cs);
   float self=clamp(1.+(cl-c2)*3.2,.55,1.35);float cw=smoothstep(-.10,.22,NL);
   vec3 wc=vec3(.93,.95,.98)*self;alb=mix(alb,wc,cd);lit=mix(lit,cw*max(NL*.92+.06,0.),cd);
   float night=smoothstep(.06,-.16,NL);float cy=pow(max(k.r-.085,0.)*1.1,1.35);glow=(vec3(1.,.66,.31)*cy*2.6+vec3(1.,.85,.6)*cy*cy*3.)*night*(1.-cd*.82);
  }else if(uKind==1){ // Mars
   alb=eq(a,o).rgb;alb=mix(vec3(lum(alb)),alb,.80)*vec3(.98,.95,.90)*1.05;m=bump(n,a,1.5,uRot);lit=max(dot(m,L),0.);
   float du=smoothstep(.56,.8,fbm(uRotC*n*vec3(3.,6.,3.)+4.,5));alb=mix(alb,vec3(.62,.40,.25),du*.35);
  }else if(uKind==2){ // Europa: ice, with rust-coloured cracks
   float g=lum(eq(a,o).rgb);float q=lum(textureLod(a,sph(o),5.).rgb);float dk=smoothstep(.02,-.10,g-q*.98)*.9+smoothstep(.42,.12,g)*.5;
   alb=mix(vec3(.66,.82,.97)*(.20+g*1.05),vec3(.40,.25,.17)*(.55+g),clamp(dk,0.,1.)*.75);m=bump(n,a,2.3,uRot);lit=max(dot(m,L),0.);
   spec=vec3(.8,.92,1.)*pow(max(dot(m,normalize(L+V)),0.),40.)*.30*max(NL,0.);
  }else if(uKind==3){ // lava: dark volcanic ground, split by molten rock
   vec3 g=eq(a,o).rgb;float v=lum(g);vec3 w=o*3.1;vec3 wp=vec3(fbm(w,5),fbm(w+7.3,5),fbm(w+13.1,5));
   float c1=abs(fbm(o*3.6+wp*1.9,7)-.5),c2=abs(fbm(o*9.+wp*3.2+5.,6)-.5);float heat=smoothstep(.030,.0,c1)+.55*smoothstep(.020,.0,c2)*smoothstep(.16,.03,c1);
   heat+=.32*smoothstep(.62,.80,fbm(o*2.2+wp+3.,5))*smoothstep(.25,.6,v);heat*=.55+.9*fbm(o*40.,3);
   float pulse=.88+.12*sin(uT*.6+wp.x*22.)+uB*.35;
   alb=mix(vec3(.030,.026,.026),vec3(.13,.105,.09),smoothstep(.1,.7,v))*(.6+.9*vn(o*160.));m=bump(n,a,2.6,uRot);lit=max(dot(m,L),0.);
   glow=mix(vec3(1.,.07,.004),black(1500.+1100.*clamp(heat-.35,0.,1.)),smoothstep(.15,.95,heat))*pow(clamp(heat,0.,1.5),1.6)*3.2*pulse;glow+=vec3(1.,.16,.02)*.035*smoothstep(.17,.0,c1);alb*=1.-.6*clamp(heat,0.,1.);
  }else if(uKind==4||uKind==7){ // gas giants: bands slide past each other
   vec3 q=o;float la=asin(clamp(o.y,-1.,1.));float zone=uKind==4?sin(la*23.)*.010*sin(uT*.013):0.;
   vec3 k=vec3(vn(o*vec3(26.,60.,26.)+uT*.01),vn(o*vec3(26.,60.,26.)+9.),vn(o*vec3(26.,60.,26.)+uT*.008+17.))-.5;
   float cs=cos(zone),sn=sin(zone);q=vec3(q.x*cs+q.z*sn,q.y,q.z*cs-q.x*sn);q=normalize(q+k*(uKind==4?.0042:.0015));
   if(uKind==7){vec3 e1=normalize(cross(rn,vec3(0,0,1))),e2=cross(rn,e1);q=vec3(dot(n,e1),dot(n,rn),dot(n,e2));q=normalize(q+k*.0015);}alb=eq(a,q).rgb;float fine=fbm(q*vec3(60.,190.,60.)+k*3.,4)-.5;alb*=1.+fine*(uKind==4?.34:.10);
   if(uKind==4)alb=pow(alb,vec3(1.45))*vec3(1.05,.95,.86);else alb=pow(alb,vec3(1.35))*vec3(1.,.90,.74)*.86;float bl=dot(n,rn);alb*=1.+.10*(fbm(vec3(bl*26.,3.,1.),4)-.5)*2.;
   float mu=max(n.z,0.);lit=max(NL,0.);lit=pow(lit,.85)*(.42+.58*pow(mu,.45));
   if(uKind==7){float tt=-dot(n,rn)/dot(L,rn);if(tt>0.){float d0=length(n+L*tt),u=(d0-1.24)/1.03;if(u>0.&&u<1.)lit*=1.-.86*texture(b,vec2(u,.5)).a;}}
  }else if(uKind==5){ // alien: seas, strange forests, real weather
   vec3 w=o*1.7+3.;float hgt=fbm(w+fbm(w*2.1,4)*.9,8);float land=smoothstep(.523,.533,hgt);float el=clamp((hgt-.53)*7.,0.,1.);
   vec3 tx=eq(a,o.zxy).rgb;float g=lum(tx);vec3 ld2=mix(vec3(.012,.115,.095),vec3(.10,.26,.17),fbm(o*14.,5));ld2=mix(ld2,vec3(.30,.17,.24),smoothstep(.30,.72,el+g*.3-.1));ld2=mix(ld2,vec3(.82,.80,.92),smoothstep(.78,1.,el));
   vec3 se=mix(vec3(.05,.20,.26),vec3(.030,.018,.085),smoothstep(0.,.07,.53-hgt));alb=mix(se,ld2*(.55+g*1.3),land);
   m=mix(n,bump(n,a,1.5,uRot*mat3(1)),0.);m=normalize(n+(vec3(vn(o*90.),vn(o*90.+5.),vn(o*90.+9.))-.5)*.35*land);
   vec3 oc=uRotC*n;float cl=eq(b,oc).r;vec3 lt=normalize(L-n*NL);float c2=eq(b,uRotC*normalize(n+lt*.0022)).r,cs=eq(b,uRotC*normalize(n+lt*.0055)).r;float cd=smoothstep(.16,.95,cl)*.92;
   lit=max(dot(m,L),0.);vec3 h=normalize(L+V);float nh=max(dot(n,h),0.);spec=vec3(1.,.85,.95)*(1.-land)*(pow(nh,80.)*1.4+pow(nh,12.)*.10)*max(NL,0.)*(1.-cd);
   alb*=1.-.55*smoothstep(.15,.9,cs);alb=mix(alb,vec3(.96,.88,.97)*clamp(1.+(cl-c2)*3.,.55,1.3),cd);lit=mix(lit,smoothstep(-.1,.22,NL)*max(NL*.92+.06,0.),cd);
   float bio=smoothstep(.56,.72,fbm(o*21.,6))*land*smoothstep(.10,.55,fbm(o*6.+2.,4))+.6*smoothstep(.012,.0,abs(hgt-.528));glow=vec3(.06,.95,.72)*bio*smoothstep(.10,-.14,NL)*(1.-cd*.85)*.55*(1.+uB*.5);
  }else if(uKind==8){ // calm, hazy worlds: Venus, Uranus, Neptune
   vec3 q=normalize(o+(vec3(vn(o*vec3(9.,30.,9.)+uT*.01),vn(o*vec3(9.,30.,9.)+9.),vn(o*vec3(9.,30.,9.)+17.))-.5)*.006);alb=eq(a,q).rgb;
   alb*=1.+(fbm(q*vec3(5.,34.,5.)+3.,5)-.5)*.30;alb*=.86;float mu=max(n.z,0.);lit=pow(max(NL,0.),.8)*(.45+.55*pow(mu,.5));
  }else if(uKind==10){ // the Sun: boiling, and lit from within
   vec3 w=o*9.+vec3(0.,uT*.03,0.);float g=lum(eq(a,o).rgb),b1=fbm(o*46.+fbm(w,4)*2.+uT*.05,5),b2=fbm(o*130.-uT*.09,3);float h=clamp(g*1.05+(b1-.5)*.75+(b2-.5)*.4,0.,1.4);
   float mu=max(n.z,0.);glow=mix(vec3(1.05,.13,.012),vec3(1.9,.62,.13),smoothstep(.05,1.05,h));glow+=vec3(1.5,1.,.5)*pow(max(h-.62,0.),2.)*5.;glow*=(.42+.72*pow(mu,.55))*(1.+uB*.22);alb=vec3(0);lit=0.;
  }else if(uKind==11){ // Pluto and other rocky worlds in colour
   alb=pow(eq(a,o).rgb,vec3(1.12))*1.5;m=bump(n,a,2.0,uRot);lit=max(dot(m,L),0.);lit=pow(lit,.9);
  }else{ // Moon
   float g=lum(eq(a,o).rgb);alb=vec3(1.,.975,.94)*pow(g,1.5)*1.9;m=bump(n,a,3.0,uRot);lit=max(dot(m,L),0.)*smoothstep(-.05,.10,NL);lit=pow(lit,.86);
  }
  vec3 tr=vec3(1);if(uThick>0.){float q=opt(n*1.0006,H);tr=exp(-(beta+mie)*min(q,1.));tr*=smoothstep(-.18,.06,NL)*.999+.001;}
  col=mix(col,(alb*(lit*tr*sun/PI*1.9+vec3(.0016,.0019,.0026))+spec*tr*sun*.55+glow),cover);
 }
 if(uThick>0.&&r<1.+uThick){ // light scattered by the air, sampled along the line of sight
  float Ra=1.+uThick,z1=sqrt(Ra*Ra-r2),z0=hit?sqrt(1.-r2):-z1;const int N=20;float l=(z1-z0)/float(N),od=0.;vec3 sc=vec3(0),ms=vec3(0);
  float j=.5+(h1(vec3(gl_FragCoord.xy,1.))-.5)*.35;
  for(int i=0;i<N;i++){vec3 p=vec3(f,z1-l*(float(i)+j));float h=max(length(p)-1.,0.),de=exp(-h/H)*l;od+=de*.5;float B=dot(p,L),mn=length(p-L*B);
   float vis=B>0.?1.:smoothstep(.985,1.004,mn);if(vis>0.){vec3 T=exp(-(beta+mie*1.1)*(od+opt(p,H)));sc+=de*T*vis;ms+=de*T*vis;}od+=de*.5;}
  float mu=dot(vec3(0,0,-1),L),g=.72;float pr=3./(16.*PI)*(1.+mu*mu),pm=.1193662*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  col=col*exp(-(beta+mie)*od*.9)+sun*(sc*beta*pr+ms*mie*pm+sc*beta*.035)*3.1*(1.+uB*.25);
  if(uKind==3)col+=vec3(1.,.20,.03)*od*beta.r*.012*(1.+uB*.6);
 }
 if(uKind==10){float e=max(r-1.,0.),an=atan(f.y,f.x);float ray=.55+.9*fbm(vec3(cos(an)*3.4,sin(an)*3.4,e*2.2-uT*.035),5);float k=exp(-e*13.)*1.1*ray+exp(-e*3.4)*.16;col+=vec3(1.5,.36,.055)*k*(hit?0.:1.)*(1.+uB*.5);if(hit)col+=vec3(1.2,.36,.05)*pow(r,9.)*.35;}
 if(uKind==7&&ring.a>0.&&hit&&rz>=sqrt(max(1.-r2,0.)))col=mix(col,ring.rgb,ring.a);
 O=vec4(col,1);}`;
// ---------- black hole: light follows curved paths around it (Schwarzschild geodesics, lengths in event-horizon radii)
const HOLE=HEAD+`
float gas(float r,float an,float t){float w=t*1.5*pow(r,-1.5);float q=0.,ph=fract(t*.02);
 for(int k=0;k<2;k++){float f=fract(ph+float(k)*.5),wt=1.-abs(f*2.-1.);float A=an-1.5*pow(r,-1.5)*(f-.5)*50.-t*.05;vec3 p=vec3(cos(A)*2.6,sin(A)*2.6,r*2.9);q+=wt*(fbm(p*vec3(1.,1.,1.6)+float(k)*9.,6)*.62+fbm(p*vec3(2.1,2.1,7.),5)*.38);}
 return q;}
void main(){
 vec2 f=(gl_FragCoord.xy-uC)/uR;float ti=.30;f=mat2(cos(ti),-sin(ti),sin(ti),cos(ti))*f;
 const float D=26.,inc=.135;vec3 ro=vec3(0,sin(inc),cos(inc))*D,fw=-normalize(ro),rt=vec3(1,0,0),up=cross(rt,fw);
 float k=2.598/D*1.02;vec3 v=normalize(fw+(rt*f.x+up*f.y)*k),p=ro;
 vec3 h=cross(p,v);float h2=dot(h,h);vec3 col=vec3(0);float tr=1.;bool out_=false;float mn=99.;
 p+=v*(D-15.);
 float jit=h1(vec3(gl_FragCoord.xy,2.));
 for(int i=0;i<230;i++){
  float r=length(p);mn=min(mn,r);if(r<1.){tr=0.;break;}if(r>15.5&&dot(p,v)>0.){out_=true;break;}
  float dt=clamp(.075*(r-.55),.022,.55);if(i==0)dt*=.5+jit*.5;
  vec3 ac=-1.5*h2*p/pow(r,5.);vec3 v2=v+ac*dt*.5,q=p+v2*dt;float r1=length(q);vec3 nv=v2-1.5*h2*q/pow(r1,5.)*dt*.5;
  if(p.y*q.y<0.&&tr>.01){float u=p.y/(p.y-q.y);vec3 x=mix(p,q,u);float R=length(x);
   if(R>2.6&&R<10.5){float g=gas(R,atan(x.z,x.x),uT);float ed=smoothstep(2.6,3.5,R)*pow(smoothstep(10.5,4.6,R),1.25);float den=ed*smoothstep(.30,.70,g);
    vec3 vel=normalize(cross(vec3(0,1,0),x))*sqrt(.5/(R-1.));float gg=sqrt(max(1.-1./R,0.))*sqrt(1.-dot(vel,vel))/(1.+dot(vel,normalize(v2)));
    float T=6100.*pow(R/3.,-.62)*pow(gg,.9);float I=pow(gg,2.6)*pow(R/3.,-1.9);
    float a=clamp(den*1.25,0.,.97);col+=tr*black(T)*I*(den*5.2+ed*.25)*(1.+uB*.55);tr*=1.-a;}}
  p=q;v=nv;}
 if(out_)col+=tr*sky(normalize(v)*mat3(.6,0,.8,0,1,0,-.8,0,.6))*.9;
 O=vec4(col,1);}`;
const DOWN=`#version 300 es
precision highp float;out vec4 O;uniform sampler2D t;uniform vec2 uRes,uD;uniform float uTh;
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 c=vec3(0);float w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);vec3 q=min(texture(t,u+uD*float(i)).rgb,vec3(24.));float l=max(q.r,max(q.g,q.b));q*=uTh>0.?smoothstep(uTh,uTh*3.,l):1.;c+=q*g;w+=g;}O=vec4(c/w,1);}`;
const FINAL=`#version 300 es
precision highp float;out vec4 O;uniform sampler2D a,b,c;uniform vec2 uRes;uniform float uT,uBl;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 k=texture(a,u).rgb+(texture(b,u).rgb*.55+texture(c,u).rgb*.45)*uBl;
 vec2 q=u-.5;k*=1.-dot(q,q)*.38;k=aces(k*.50);float g=dot(k,vec3(.3,.59,.11));k=clamp(mix(vec3(g),k,1.14),0.,1.);k=pow(k,vec3(1./2.2));
 float n=fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453);O=vec4(k+(n-.5)*.014,1);}`;
const prog=(fs)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);gl.attachShader(p,h)}
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const e=gl.getAttachedShaders(p).map(h=>gl.getShaderInfoLog(h)).join('\n');throw Error('shader: '+e)}
 const u={};return{p,u:n=>n in u?u[n]:u[n]=gl.getUniformLocation(p,n)}};
let P={};const need=(n,s)=>P[n]||(P[n]=prog(s));
gl.bindVertexArray(gl.createVertexArray());

// ---------- maps: [file, one channel?, colour?]
const MAPS={earth_day:1,earth_clouds:0,earth_mask:2,earth_normal:2,mars:1,moon:0,jupiter:1,saturn:1,saturn_ring:1,europa:0,venus:1,venusair:1,uranus:1,neptune:1,mercury:0,sun:1,pluto:1,stars:1};
const tex={};let use=0;
function load(n){
 let t=tex[n];if(t){t.used=++use;return t.ok?t.t:null}
 t=tex[n]={ok:false,used:++use,bad:false};
 fetch(base+n+(n==='saturn_ring'?'.png':'.jpg')).then(r=>{if(!r.ok)throw Error(r.status);return r.blob()}).then(async b=>{
  let im=await createImageBitmap(b,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
  if(im.width>maxSide){const o=im;im=await createImageBitmap(o,{resizeWidth:maxSide,resizeHeight:Math.max(1,Math.round(o.height*maxSide/o.width)),resizeQuality:'high'});o.close()}
  const g=gl.createTexture(),k=MAPS[n],f=k===0?[gl.R8,gl.RED]:k===1?[gl.SRGB8_ALPHA8,gl.RGBA]:[gl.RGBA8,gl.RGBA];
  gl.bindTexture(gl.TEXTURE_2D,g);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,f[0],f[1],gl.UNSIGNED_BYTE,im);im.close();
  if(k===0)for(const s of[gl.TEXTURE_SWIZZLE_G,gl.TEXTURE_SWIZZLE_B])if(s!==undefined)gl.texParameteri(gl.TEXTURE_2D,s,gl.RED);
  gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,n==='saturn_ring'?gl.CLAMP_TO_EDGE:gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  t.t=g;t.ok=true;
 }).catch(e=>{t.bad=true;console.warn('map',n,e)});
 return null;
}
function tidy(keep){for(const n in tex)if(tex[n].ok&&!keep.includes(n)&&n!=='stars'&&use-tex[n].used>400){gl.deleteTexture(tex[n].t);delete tex[n]}}

// kind, maps, spin (radians a second), start longitude, tilt, air [r,g,b], haze, thickness, sun
const W={
 earth:{k:0,m:['earth_day','earth_clouds','earth_mask','earth_normal'],spin:.0045,lon:.95,tilt:.30,lat:.12,tau:[.030,.072,.175],mie:.010,th:.045,sun:[.78,.40,.12]},
 mars:{k:1,m:['mars'],spin:.0045,lon:4.1,tilt:.42,lat:.10,tau:[.060,.050,.040],mie:.030,th:.034,sun:[.76,.36,.20]},
 ice:{k:2,m:['europa'],spin:.0035,lon:2.3,tilt:-.3,lat:.2,tau:[0,0,0],mie:0,th:0,sun:[.78,.32,.16]},
 lava:{k:3,m:['venus'],spin:.0035,lon:1.2,tilt:.25,lat:.1,tau:[.060,.016,.005],mie:.008,th:.040,sun:[.66,.56,-.22]},
 gas:{k:4,m:['jupiter'],spin:.007,lon:3.35,tilt:-.18,lat:-.62,tau:[.030,.040,.060],mie:.008,th:.020,sun:[.74,.42,.24]},
 alien:{k:5,m:['mars','earth_clouds'],spin:.0045,lon:.9,tilt:.5,lat:.35,tau:[.066,.030,.125],mie:.010,th:.050,sun:[.74,.42,.10]},
 moon:{k:6,m:['moon'],spin:.0025,lon:2.9,tilt:1.25,lat:.35,tau:[0,0,0],mie:0,th:0,sun:[.84,.30,.10]},
 saturn:{k:7,m:['saturn','saturn_ring'],spin:.006,lon:0,tilt:0,lat:0,tau:[.026,.028,.030],mie:.010,th:.018,sun:[.66,.40,.52]},
 sun:{k:10,m:['sun'],spin:.0035,lon:1.1,tilt:.12,lat:.1,tau:[0,0,0],mie:0,th:0,sun:[.5,.5,.7]},
 mercury:{k:6,m:['mercury'],spin:.0025,lon:.6,tilt:.05,lat:.2,tau:[0,0,0],mie:0,th:0,sun:[.80,.36,.18]},
 venus:{k:8,m:['venusair'],spin:.006,lon:1.7,tilt:.1,lat:.1,tau:[.075,.055,.030],mie:.030,th:.042,sun:[.72,.42,.30]},
 uranus:{k:8,m:['uranus'],spin:.005,lon:0,tilt:1.35,lat:.35,tau:[.020,.050,.066],mie:.008,th:.030,sun:[.70,.46,.34]},
 neptune:{k:8,m:['neptune'],spin:.005,lon:3.3,tilt:-.45,lat:-.45,tau:[.024,.048,.110],mie:.006,th:.034,sun:[.74,.44,.28]},
 pluto:{k:11,m:['pluto'],spin:.003,lon:3.0,tilt:.35,lat:.62,tau:[.010,.022,.052],mie:.002,th:.030,sun:[.74,.46,.32]},
 hole:{k:9,m:[]}
};
const mul=(A,B)=>{const o=[];for(let c=0;c<3;c++)for(let r=0;r<3;r++)o.push(A[r]*B[c*3]+A[3+r]*B[c*3+1]+A[6+r]*B[c*3+2]);return o}; // column-major
const rx=a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,c,s,0,-s,c]},ry=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,1,0,s,0,c]},rz=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,s,0,-s,c,0,0,0,1]};
let fb=[],fw=0,fh=0;
function target(w,h){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,hdr?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,hdr?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
 for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f,w,h}}
const bind=(p,n,t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(p.u(n),i)};
const tri=(t)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,t?t.f:null);gl.viewport(0,0,t?t.w:cv.width,t?t.h:cv.height);gl.drawArrays(gl.TRIANGLES,0,3)};
let scale=1,tried=0,slow=16,lastT=0,drawn='',drawnAt=-1e9,lost=false,broken=false;
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
cv.addEventListener('webglcontextrestored',()=>{lost=false;for(const n in tex)delete tex[n];fb=[];P={};fw=0;gl.bindVertexArray(gl.createVertexArray())});
// weak graphics chips get fewer pixels instead of a stutter
function pace(now){const d=now-lastT;lastT=now;if(d>3&&d<120){slow=slow*.96+d*.04;if(slow>27&&scale>.4){scale=Math.max(.4,scale*.85);slow=17;tried=now}else if(slow<19&&scale<1&&now-tried>20000){scale=Math.min(1,scale*1.18);tried=now}}}
function draw(kind,WW,HH,X,Y,S,t,beat,opt={}){
 const w=W[kind];if(!w||lost||broken)return null;
 const maps=[...w.m,'stars'].map(load);if(maps.some(m=>!m))return null;
 const now=performance.now();if(!opt.still)pace(now);
 const cap=Math.min(1,(kind==='hole'?1600:2560)/Math.max(WW,HH))*(opt.still?1:scale),cw=Math.max(2,Math.round(WW*cap)),ch=Math.max(2,Math.round(HH*cap)),key=kind+cw+'x'+ch;
 if(!opt.still&&key===drawn&&now-drawnAt<30)return cv;
 try{
  if(cv.width!==cw||cv.height!==ch){cv.width=cw;cv.height=ch}
  if(fw!==cw||fh!==ch){for(const f of fb){gl.deleteTexture(f.t);gl.deleteFramebuffer(f.f)}const q=n=>[Math.max(2,cw/n|0),Math.max(2,ch/n|0)];gl.activeTexture(gl.TEXTURE0);fb=[target(cw,ch),target(...q(4)),target(...q(4)),target(...q(16)),target(...q(16))];fw=cw;fh=ch}
  const p=kind==='hole'?need('h',HOLE):need('p',PLANET);gl.useProgram(p.p);
  gl.uniform2f(p.u('uRes'),cw,ch);gl.uniform1f(p.u('uT'),t);gl.uniform1f(p.u('uB'),beat);gl.uniform2f(p.u('uC'),X*cap,ch-Y*cap);gl.uniform1f(p.u('uR'),S*cap);
  bind(p,'s',maps.at(-1),4);
  if(kind==='hole'){const q=2.598/26/(S*cap);gl.uniform1f(p.u('uPx'),q);gl.uniform1f(p.u('uSt'),q*1.1)}
  else{
   gl.uniform1f(p.u('uPx'),1);gl.uniform1f(p.u('uSt'),1.15/ch*Math.max(.85,ch/1300));['a','b','c','d'].forEach((n,i)=>bind(p,n,maps[Math.min(i,w.m.length-1)],i));
   const L=Math.hypot(...w.sun);gl.uniform3f(p.u('uSun'),...w.sun.map(v=>v/L));gl.uniform1i(p.u('uKind'),w.k);gl.uniform3f(p.u('uTau'),...w.tau);gl.uniform1f(p.u('uMie'),w.mie);gl.uniform1f(p.u('uThick'),w.th);
   const v=mul(rx(-w.lat),rz(w.tilt)),lon=w.lon+t*w.spin;
   gl.uniformMatrix3fv(p.u('uRot'),false,mul(ry(lon),v));gl.uniformMatrix3fv(p.u('uRotC'),false,mul(ry(lon*1.0+t*w.spin*.35+(kind==='alien'?2.2:0)),v));
  }
  tri(fb[0]);
  const d=need('d',DOWN);gl.useProgram(d.p);
  const pass=(from,to,dx,dy,th)=>{gl.uniform2f(d.u('uRes'),to.w,to.h);gl.uniform2f(d.u('uD'),dx/to.w,dy/to.h);gl.uniform1f(d.u('uTh'),th);bind(d,'t',from.t,0);tri(to)};
  pass(fb[0],fb[1],.9,0,.75);pass(fb[1],fb[2],0,.9,0);pass(fb[2],fb[3],1,0,0);pass(fb[3],fb[4],0,1,0);
  const f=need('f',FINAL);gl.useProgram(f.p);gl.uniform2f(f.u('uRes'),cw,ch);gl.uniform1f(f.u('uT'),t);gl.uniform1f(f.u('uBl'),kind==='hole'?.62:kind==='lava'||kind==='sun'?.55:.26);
  bind(f,'a',fb[0].t,0);bind(f,'b',fb[2].t,1);bind(f,'c',fb[4].t,2);tri(null);
  drawn=key;drawnAt=now;tidy([...w.m,'stars']);return cv;
 }catch(e){console.warn(e);broken=true;return null}
}
return{draw,has:k=>!!W[k],failed:k=>broken||[...W[k].m,'stars'].some(n=>tex[n]?.bad),error:()=>gl.getError()};
};
