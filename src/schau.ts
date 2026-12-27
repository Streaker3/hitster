/** Startbildschirm in 3D. Alles läuft als WebGL2-Shader ohne Bibliothek:
 *  Brille und Schriftzug entstehen aus ihren 2D-Umrissen. Daraus wird ein Abstandsfeld, das der Shader in die Tiefe zieht
 *  und Strahl für Strahl abtastet. Dazu Platten mit Rillenglanz, spiegelnder Boden, Jahreszahlen im Raum, Funken und Leuchten. */
import { BRILLE } from './wand';
import { FO, aus, br, kl, lw, mi, st, txt } from './malen';

/** Zeitplan des Vorspanns in Sekunden */
export const SCHLAG = 2.15;
export const FERTIG = 2.75;
const WORT = 'HIPSTER';
const TREFFER = [...WORT].map((_, i) => 2.42 + i * 0.07);
const TAUCHEN = 0.8;
const ERSTES = 1954, LETZTES = 2025, JAHRE = LETZTES - ERSTES + 1;

/* ---------- Shader ---------- */
const KOPF = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uRes, uC; uniform float uS, uT, uTakt, uZ, uSchub, uImp; uniform vec3 uRo, uLicht;
const float CY = -.85, BODEN = -3.72;
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
`;

const VOLL = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0, 1); }`;

/** Brille, Platten und Schriftzug. spur() verfolgt einen Strahl und gibt Farbe und Deckung zurück. */
const DING = `
uniform sampler2D uBrille, uWort, uEtikett;
uniform mat3 uM, uMw; uniform vec3 uP; uniform vec4 uPl[2]; uniform float uW[2], uDreh[2];
uniform vec2 uB[7]; uniform float uG[8], uBmax;
const vec2 GB = vec2(9.6, 4.8), GW = vec2(8., 2.); const vec3 PW = vec3(0., -2.78, .35);

float zieh(float d, float z, float h, float r){ vec2 w = vec2(d+r, abs(z)-h+r); return min(max(w.x,w.y),0.) + length(max(w,0.)) - r; }
float brille(vec3 p){
  p.z += .035*p.x*p.x;
  float d = zieh(texture(uBrille, p.xy/GB+.5).r, p.z, .2, .09);
  vec3 q = abs(vec3(abs(p.x)-4.05, p.y-1.45, p.z+3.3)) - vec3(.04,.15,3.2);
  return min(d, length(max(q,0.)) + min(max(q.x,max(q.y,q.z)),0.) - .05);
}
float wort(vec3 p){
  int i = 0; for (int k = 1; k < 7; k++) if (p.x > uG[k]) i = k;
  vec2 b = uB[i];
  return zieh(texture(uWort, (p.xy-vec2(0.,b.x))/GW+.5).r, p.z-b.y, .26, .05);
}
/** Studio, das sich im Lack spiegelt */
vec3 studio(vec3 d){
  float a = atan(d.x, d.z);
  vec3 c = mix(vec3(.012,.01,.03), uLicht*.3, smoothstep(-.5,1.,d.y));
  c += vec3(1.5,1.4,1.7)*smoothstep(.72,.9,d.y)*(1.-smoothstep(.93,.99,d.y));
  float w = sin(uT*.55)*1.3;
  c += vec3(1.,.25,.75)*1.6*exp(-pow((a-w-1.2)/.1,2.))*smoothstep(-.7,.2,d.y);
  c += vec3(.25,.75,1.)*1.6*exp(-pow((a-w+1.2)/.1,2.))*smoothstep(-.7,.2,d.y);
  c += uLicht*exp(-abs(d.y+.12)*11.)*(.5+uTakt*.7);
  // Fenster vorn: wandert beim Drehen als heller Streifen über den Lack
  float fx = d.x*1.1+d.y*.55+sin(uT*.4)*.35;
  c += vec3(1.7,1.6,2.)*step(0.,d.z)*(smoothstep(.0,.03,fx)*smoothstep(.2,.15,fx)+.7*smoothstep(.27,.29,fx)*smoothstep(.34,.32,fx));
  return c;
}
bool kiste(vec3 o, vec3 d, vec3 lo, vec3 hi, out float a, out float b){
  vec3 i = 1./d, u = (lo-o)*i, v = (hi-o)*i, mn = min(u,v), mx = max(u,v);
  a = max(max(mn.x,mn.y),max(mn.z,0.)); b = min(mx.x,min(mx.y,mx.z)); return a < b;
}
void lege(inout vec4 c, vec4 n){ c = n + c*(1.-n.a); }

vec4 platte(int k, vec3 o, vec3 d, out float t){
  t = 1e5; float s = k == 0 ? -1. : 1.;
  o -= vec3(s*2.05,0.,-.13) + uPl[k].xyz;
  float w = s*.14 + uPl[k].w, cw = cos(w), sw = sin(w);
  mat3 m = mat3(cw,0.,-sw, 0.,1.,0., sw,0.,cw); // in die Lage der Platte drehen
  o = o*m; d = d*m;
  float tt = -o.z/d.z; if (tt < 0.) return vec4(0);
  vec2 q = (o+d*tt).xy; float r = length(q), px = tt/(uS*14.);
  float a = 1.-smoothstep(1.55-px, 1.55+px, r); if (a <= 0.) return vec4(0);
  t = tt;
  vec2 e = q/max(r,1e-4); vec3 V = -d, T = vec3(-e.y,e.x,0.);
  float rille = .72+.28*sin(r*210.)*smoothstep(.03,.0,px*2.);
  float band = smoothstep(.0,.012,abs(fract(r*4.3)-.5)-.02);
  // Rillen glänzen quer zu ihrer Richtung: die typischen Lichtfächer einer Schallplatte
  vec3 c = vec3(.016,.015,.026);
  vec3 L[3]; L[0]=normalize(vec3(-.5+sin(uT*.5)*.5,1.,.7)); L[1]=normalize(vec3(1.,.35,.6)); L[2]=normalize(vec3(-1.,-.5,.5));
  vec3 F[3]; F[0]=vec3(1.); F[1]=vec3(1.,.3,.8); F[2]=vec3(.3,.7,1.);
  for (int i=0;i<3;i++){ vec3 H = normalize(L[i]+V); float th = dot(T,H); c += F[i]*pow(max(0.,1.-th*th), 90.)*rille*band*(i==0?.75:.5); }
  c += (.5+.5*cos(6.283*(r*1.4+vec3(0.,.33,.67)+dot(e,V.xy))))*.035*rille;
  c += uLicht*.5*smoothstep(1.4,1.55,r);
  float cd = cos(uW[k]), sd = sin(uW[k]); vec2 z = mat2(cd,-sd,sd,cd)*q;
  // Bei schneller Drehung verwischt das Etikett
  float n = 0.; vec3 l = vec3(0); float wisch = min(abs(uDreh[k])*.012,.5);
  for (int i=-2;i<=2;i++){ float g=float(i)*wisch*.5; float cg=cos(g), sg=sin(g); l += texture(uEtikett, mat2(cg,-sg,sg,cg)*z/1.24+.5).rgb; n++; }
  c = mix(c, l/n*(.62+uTakt*.22), 1.-smoothstep(.6-px,.6+px,r));
  c *= smoothstep(.05,.07,r);
  return vec4(c*a, a);
}

vec4 spur(vec3 ro, vec3 rd, bool fein){
  vec4 c = vec4(0); int N = fein ? 64 : 34;
  vec3 o = uM*(ro-uP), d = uM*rd; float a, b, tb = 1e5, t0, t1; vec4 cb = vec4(0);
  vec4 p0 = platte(0,o,d,t0), p1 = platte(1,o,d,t1);
  // Hinter einer undurchsichtigen Platte muss der Strahl nicht weitersuchen, das spart die meiste Arbeit
  float dicht = min(p0.a > .99 ? t0 : 1e5, p1.a > .99 ? t1 : 1e5);
  if (kiste(o,d,vec3(-4.6,-2.05,-7.3),vec3(4.6,2.2,.45),a,b) && a < dicht){
    b = min(b, dicht);
    float t = a, nah = 1e5, tn = a;
    for (int i=0;i<N;i++){ float s = brille(o+d*t), v = s*uS*14./t; if (v < nah){ nah = v; tn = t; } if (v < .3 || t > b) break; t += s*.9; }
    if (nah < 1.){
      tb = tn; vec3 p = o+d*tn; vec2 e = vec2(.028,-.028);
      vec3 n = normalize(e.xyy*brille(p+e.xyy)+e.yyx*brille(p+e.yyx)+e.yxy*brille(p+e.yxy)+e.xxx*brille(p+e.xxx));
      vec3 r = reflect(d,n); float f = .07+.93*pow(1.-max(0.,dot(n,-d)),5.);
      vec3 k = vec3(.012,.01,.022) + uLicht*.05*(1.+n.y);
      k += studio(r*uM)*(f*1.1+.2);
      k += uLicht*pow(1.-abs(n.z),2.)*.55*(1.+uTakt*.6);
      float al = 1.-smoothstep(.3,1.,nah); cb = vec4(k,1)*al;
    }
  }
  bool v0 = t0 < tb, v1 = t1 < tb;
  if (!v0) lege(c,p0); if (!v1) lege(c,p1);
  lege(c,cb);
  if (v0) lege(c,p0); if (v1) lege(c,p1);

  if (uBmax < 20.){
    o = uMw*(ro-PW); d = uMw*rd;
    if (kiste(o,d,vec3(-GW*.5+.02,-.3),vec3(GW*.5-.02,uBmax+.3),a,b)){
      float t = a, nah = 1e5, tn = a;
      for (int i=0;i<N;i++){ float s = wort(o+d*t), v = s*uS*14./t; if (v < nah){ nah = v; tn = t; } if (v < .3 || t > b) break; t += max(s*.75, .004); }
      if (nah < 1.){
        vec3 p = o+d*tn; vec2 e = vec2(.018,-.018);
        vec3 n = normalize(e.xyy*wort(p+e.xyy)+e.yyx*wort(p+e.yyx)+e.yxy*wort(p+e.yxy)+e.xxx*wort(p+e.xxx));
        vec3 r = reflect(d,n); float f = .1+.9*pow(1.-max(0.,dot(n,-d)),5.), vorn = smoothstep(.75,.97,n.z);
        vec3 k = mix(uLicht*.22, mix(uLicht*.75, vec3(1.35), smoothstep(-.6,.45,p.y)), vorn);
        k += studio(r*uMw)*mix(vec3(.55)*(uLicht+.3), vec3(f*.8), vorn);
        k += vec3(1)*.9*smoothstep(.05,.0,abs(p.x*.35+p.y*.2-fract(uT*.16)*9.+3.))*vorn;
        float al = 1.-smoothstep(.3,1.,nah); lege(c, vec4(k,1)*al);
      }
    }
  }
  return c;
}
`;

const RAUM = KOPF + DING + `
out vec4 o4;
float kegel(vec2 p, vec2 a, float w, float b){ p -= a; float c=cos(w), s=sin(w); p = vec2(c*p.x-s*p.y, s*p.x+c*p.y); float y=-p.y; if (y<0.) return 0.; float q = abs(p.x)/(.08+y*b); return q<1. ? pow(1.-q*q,1.7)*exp(-y*.13) : 0.; }
void main(){
  vec2 p = (gl_FragCoord.xy-uC)/uS; vec3 ziel = vec3(p.x,p.y+CY,0.), rd = normalize(ziel-uRo);
  vec3 c = vec3(.012,.012,.035);
  c += uLicht*(.34+uTakt*.1)*exp(-dot(p*vec2(.16,.24),p*vec2(.16,.24)));
  for (int i=0;i<7;i++){ float f=float(i), s = i%2==0?-1.:1.; c += mix(uLicht, i%3==0?vec3(1.,.9,.8):vec3(1.,.35,.85), i%3==1?.0:.45)*kegel(ziel.xy, vec2(s*(2.+f*1.5),8.5), s*(.15+.22*sin(uT*.45+f*1.9)), .13)*.26; }
  if (rd.y < 0.){
    float t = (BODEN-uRo.y)/rd.y; vec3 h = uRo+rd*t; float weit = exp(-max(0.,-h.z)*.035);
    // LED-Boden: Felder tanzen im Takt, Fugen laufen mit dem Flug
    vec2 g = vec2(h.x, h.z-uZ)/1.1, f = fract(g), id = floor(g);
    float fuge = smoothstep(.07,.1,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
    float an = step(.62,h1(id.x*3.1+id.y*17.7+floor(uT*1.866+h1(id.x+id.y*7.)))) ;
    vec3 b = vec3(.012,.01,.03) + uLicht*(.05+.42*an*(.25+uTakt))*fuge*weit;
    b += uLicht*.5*exp(-abs(h.x)*2.6)*weit*.6;
    float ring = length(h.xz)-uImp*17.; b += mix(uLicht,vec3(1),.5)*exp(-ring*ring*1.6)*exp(-uImp*2.2)*2.2*step(0.,uImp);
    vec3 n = normalize(vec3(sin(h.x*9.+h.z*3.)*.0025,1.,sin(h.z*11.)*.0025)), r = reflect(rd,n);
    vec4 s = spur(h,r,false); float fr = .22+.6*pow(1.-max(0.,-rd.y),4.);
    b = b*(1.-s.a*.5)+s.rgb*fr;
    c = mix(c, b, smoothstep(.0,.05,-rd.y)*weit+(1.-weit)*.0);
  }
  o4 = vec4(c,1);
}`;

const VORNE = KOPF + DING + `
out vec4 o4;
void main(){ vec2 p = (gl_FragCoord.xy-uC)/uS; o4 = spur(uRo, normalize(vec3(p.x,p.y+CY,0.)-uRo), true); }`;

/** Viele Vierecke: 0 Jahresschilder, 1 großer Jahreszähler, 2 Funken, 3 Staub und Lichtstreifen */
const VIELE_V = KOPF + `
uniform int uArt; uniform ivec4 uZiffer; uniform vec2 uZaehl; uniform vec4 uOrt; uniform float uKraft; uniform vec3 uAera[8];
out vec2 vU; out vec4 vF; flat out int vA;
vec2 bild(vec3 q){ vec2 s = uRo.xy+(q.xy-uRo.xy)*uRo.z/(uRo.z-q.z); return uC+(s-vec2(0.,CY))*uS; }
void main(){
  vec2 e = vec2(gl_VertexID&1, gl_VertexID>>1); float i = float(gl_InstanceID); vA = uArt; vec2 s = vec2(-9e4); vF = vec4(1);
  if (uArt == 0){
    float z = 10.-mod(i*1.9+5.-uZ, ${(JAHRE * 1.9).toFixed(1)});
    float seite = mod(i,2.)*2.-1.; vec3 q = vec3(seite*(4.6+h1(i)*6.5), -2.4+h1(i+40.)*7.4, z);
    vec2 m = vec2(1.5,.66)*(1.+h1(i+9.)*.5);
    if (z < uRo.z-1.) s = bild(q+vec3((e-.5)*2.*m,0.));
    float k = i/9.; vec3 f = mix(uAera[int(min(k,6.))], uAera[int(min(k,6.))+1], fract(k));
    float nah = mix(-3., 9., uSchub);
    vF = vec4(mix(f,vec3(1),.15), exp(min(0.,z)*.028)*(1.-smoothstep(nah-3.,nah,z))*mix(.5,1.1,uSchub));
    vU = (vec2(mod(i,8.),floor(i/8.))+vec2(e.x,1.-e.y))/vec2(8.,9.);
  } else if (uArt == 1){
    vec2 m = vec2(1.02,1.9)*uZaehl.x; s = bild(vec3((i-1.5)*1.72*uZaehl.x+(e.x-.5)*2.*m.x, -.6+(e.y-.5)*2.*m.y, 0.));
    vU = vec2((float(uZiffer[gl_InstanceID])+e.x)/10., 1.-e.y); vF = vec4(mix(uLicht,vec3(1),.25), uZaehl.y);
  } else {
    vec3 A, B; float al, dicke;
    if (uArt == 2){
      float t = uOrt.w - h1(i+3.)*.05, w = h1(i)*6.283, v = (2.5+h1(i+1.)*9.)*uKraft, seite = uOrt.z > .5 ? (mod(i,2.)*2.-1.)*2.05 : 0.;
      vec3 r = vec3(cos(w),sin(w),0.), v0 = r*v+vec3(0.,1.5,(h1(i+2.)-.25)*11.*uKraft), p0 = vec3(uOrt.xy+vec2(seite,0.),.1)+r*(uOrt.z>.5?1.55:.1);
      float t2 = max(0.,t-.045); float l = .5+h1(i+5.)*1.1;
      #define BAHN(x) (p0+v0*(1.-exp(-2.2*(x)))/2.2+vec3(0.,-4.5*(x)*(x),0.))
      A = BAHN(t); B = BAHN(t2); A.y = max(A.y,BODEN); B.y = max(B.y,BODEN);
      al = t > 0. ? pow(max(0.,1.-t/l),1.5)*2.2 : 0.; dicke = .035; vF = vec4(mix(vec3(1.,.75,.35),mix(uLicht,vec3(1),.4),h1(i+8.)),al);
    } else {
      float L = 70., z = 9.-mod(h1(i)*L-uZ*1.6-uT*.4, L); vec2 q = (vec2(h1(i+11.),h1(i+23.))-.5)*vec2(34.,17.); q += normalize(q+1e-3)*2.5*uSchub;
      q += vec2(sin(uT*.3+i),cos(uT*.23+i*2.))*.3*(1.-uSchub);
      A = vec3(q,z); B = vec3(q,z-uSchub*5.-.001); al = (1.-smoothstep(6.,9.,z))*exp(z*.03)*(.35+.5*uSchub); dicke = .02+.025*h1(i+4.);
      vF = vec4(mix(uLicht,vec3(1),h1(i+6.)*.8), al);
    }
    if (max(A.z,B.z) < uRo.z-1. && al > 0.){
      vec2 a = bild(A), b = bild(B), r = a-b; float g = length(r); r = g > .01 ? r/g : vec2(1,0); float w = max(1.2, dicke*uS*uRo.z/(uRo.z-A.z));
      s = mix(b-r*w*2., a+r*w*2., e.x)+vec2(-r.y,r.x)*(e.y-.5)*4.*w;
    }
    vU = e;
  }
  gl_Position = vec4(s/uRes*2.-1.,0,1);
}`;
const VIELE_F = `#version 300 es
precision highp float; in vec2 vU; in vec4 vF; flat in int vA; uniform sampler2D uSchilder, uZahlen; out vec4 o4;
void main(){ float a; if (vA == 0) a = texture(uSchilder,vU).r; else if (vA == 1) a = texture(uZahlen,vU).r; else { vec2 q = abs(vU*2.-1.); a = pow(1.-q.y,2.)*(1.-q.x*q.x*q.x); }
  o4 = vec4(vF.rgb*vF.a*a + (vA<2 ? vec3(vF.a*a*a*a*.35) : vec3(0)), 0); }`;

const RUNTER = `#version 300 es
precision highp float; uniform sampler2D uB; uniform vec2 uPx; uniform float uErst; out vec4 o4;
void main(){ vec2 u = gl_FragCoord.xy*uPx*2.; vec3 c = texture(uB,u).rgb*4.; for (int i=0;i<4;i++) c += texture(uB,u+(vec2(i&1,i>>1)*2.-1.)*uPx).rgb; c /= 8.;
  if (uErst > .5) c *= smoothstep(.55,1.5,max(c.r,max(c.g,c.b))); o4 = vec4(c,1); }`;
const HOCH = `#version 300 es
precision highp float; uniform sampler2D uB; uniform vec2 uPx; out vec4 o4;
void main(){ vec2 u = gl_FragCoord.xy*uPx*.5; vec3 c = vec3(0); for (int i=0;i<4;i++){ vec2 d = vec2(i&1,i>>1)*2.-1.; c += texture(uB,u+d*uPx*.5).rgb*2.; c += texture(uB,u+(i<2?vec2(d.x,0):vec2(0,d.x))*uPx).rgb; } o4 = vec4(c/12.,1); }`;
const ENDE = KOPF + `
uniform sampler2D uB, uH; uniform float uBlitz, uBruch, uRaster, uTauch; out vec4 o4;
void main(){
  vec2 u = gl_FragCoord.xy/uRes, m = uC/uRes, d = u-m; d.x *= uRes.x/uRes.y; float r = length(d);
  // Druckwelle verbiegt das Bild, Farben brechen auseinander
  float w = uImp > 0. ? exp(-pow((r-uImp*1.5)*9.,2.))*exp(-uImp*3.)*.05 : 0.;
  vec2 v = (u-m)*(-w) , q = (u-m)*uBruch*r;
  vec3 c = vec3(texture(uB,u+v+q).r, texture(uB,u+v).g, texture(uB,u+v-q).b) + texture(uH,u+v).rgb*.7;
  if (uTauch > 0.){ vec3 s = vec3(0); for (int i=1;i<=10;i++) s += texture(uB, m+(u-m)*(1.-float(i)*.03*uTauch)).rgb; c = mix(c, s/10.+texture(uH,u).rgb, .75*min(1.,uTauch*2.)); }
  c = 1.-exp(-c*1.7); c = mix(c, c*c*(3.-2.*c), .65);
  vec2 g = fract(gl_FragCoord.xy/uRaster); c *= .92+.1*step(1./uRaster,g.x)*step(1./uRaster,g.y);
  c *= 1.-.45*pow(length((u-.5)*vec2(1.,.9))*1.3,2.5);
  c += mix(uLicht,vec3(1),.6)*uBlitz*1.3;
  o4 = vec4(c+(h1(dot(gl_FragCoord.xy,vec2(.1231,.7177))+uT)-.5)/200.,1);
}`;

/* ---------- Bausteine ---------- */

/** Vorzeichenbehafteter Abstand zum Rand (exakte euklidische Abstandstransformation in zwei Durchgängen) */
function abstandsfeld(c: HTMLCanvasElement, jeEinheit: number): Float32Array {
  const { width: w, height: h } = c, bild = c.getContext('2d')!.getImageData(0, 0, w, h).data, INF = 1e12;
  const auss = new Float64Array(w * h), inn = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = bild[i * 4 + 3]! / 255, d = 0.5 - a;
    auss[i] = a === 1 ? 0 : a === 0 ? INF : Math.max(0, d) ** 2;
    inn[i] = a === 1 ? INF : a === 0 ? 0 : Math.max(0, -d) ** 2;
  }
  const n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const reihe = (g: Float64Array, von: number, schritt: number, len: number) => {
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 0; q < len; q++) f[q] = g[von + q * schritt]!;
    for (let q = 1, k = 0; q < len; q++) {
      let s: number;
      do {
        const r = v[k]!;
        s = (f[q]! - f[r]! + q * q - r * r) / (q - r) / 2;
      } while (s <= z[k]! && --k > -1);
      k++;
      v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, k = 0; q < len; q++) {
      while (z[k + 1]! < q) k++;
      g[von + q * schritt] = f[v[k]!]! + (q - v[k]!) ** 2;
    }
  };
  for (const g of [auss, inn]) {
    for (let x = 0; x < w; x++) reihe(g, x, w, h);
    for (let y = 0; y < h; y++) reihe(g, y * w, 1, w);
  }
  // Zeilen umdrehen, WebGL zählt von unten
  return Float32Array.from({ length: w * h }, (_, i) => { const j = (h - 1 - Math.floor(i / w)) * w + (i % w); return (Math.sqrt(auss[j]!) - Math.sqrt(inn[j]!)) / jeEinheit; });
}

const AERA = ['#2fd3c5', '#ff8a3c', '#ffc53d', '#ff4fb8', '#7ee04a', '#3d9bff', '#b06bff', '#9670ff'].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));
const farbe = (jahr: number) => { const k = kl((jahr - ERSTES) / 9, 0, 6.999), i = Math.floor(k); return AERA[i]!.map((v, j) => mi(v, AERA[i + 1]![j]!, k - i)); };
/** Zeilenweise Drehmatrix Welt → Ding, als Spalten für WebGL */
const drehung = (gier: number, nick: number) => { const a = Math.cos(gier), b = Math.sin(gier), c = Math.cos(nick), d = Math.sin(nick); return [a, b * d, b * c, 0, c, -d, -b, a * d, a * c]; };

/** Kratzen auf der Platte: gefiltertes Rauschen, dessen Tonhöhe der Hand folgt */
function kratzer() {
  let ctx: AudioContext | null = null, laut: GainNode, band: BiquadFilterNode, ton: OscillatorNode;
  return {
    an() {
      if (ctx) return void ctx.resume();
      ctx = new AudioContext();
      const puffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = puffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const rausch = ctx.createBufferSource(); rausch.buffer = puffer; rausch.loop = true;
      ton = ctx.createOscillator(); ton.type = 'sawtooth'; ton.frequency.value = 80;
      band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.Q.value = 2.4;
      laut = ctx.createGain(); laut.gain.value = 0;
      const leise = ctx.createGain(); leise.gain.value = 0.35;
      rausch.connect(band); ton.connect(leise).connect(band); band.connect(laut).connect(ctx.destination);
      rausch.start(); ton.start();
    },
    tempo(v: number) {
      if (!ctx) return;
      const a = Math.min(1, Math.abs(v) / 14), t = ctx.currentTime;
      laut.gain.setTargetAtTime(a > 0.02 ? 0.1 + a * 0.4 : 0, t, 0.012);
      band.frequency.setTargetAtTime(260 + a * 2300, t, 0.02);
      ton.frequency.setTargetAtTime(50 + a * 420, t, 0.02);
    },
    zu() { void ctx?.close(); },
  };
}

export interface Regie {
  /** Vorspann sofort beenden */
  ueberspringe(): void;
  /** Brille schaut zu einer Seite, die Platte dort dreht schneller */
  blick(seite: -1 | 0 | 1): void;
  /** Buchstabe getippt: alles zuckt kurz */
  puls(): void;
  /** Durch ein Glas fliegen, danach geht es weiter */
  tauche(seite: -1 | 1, dann: () => void): void;
  stopp(): void;
}

/** Startet die Schau. `null`, wenn der Browser kein WebGL2 kann, dann bleibt die einfache Startseite. */
export function starteSchau(leinwand: HTMLCanvasElement, rahmen: HTMLElement, { ab, ruhig, bereit, kaputt }: { ab: number; ruhig: boolean; /** Ab jetzt läuft der Vorspann */ bereit: () => void; kaputt: () => void }): Regie | null {
  const g = leinwand.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!g) return null;
  const hdr = !!g.getExtension('EXT_color_buffer_float') || !!g.getExtension('EXT_color_buffer_half_float');

  const programm = (v: string, f: string) => {
    const p = g.createProgram()!;
    for (const [art, code] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]] as const) {
      const s = g.createShader(art)!;
      g.shaderSource(s, code); g.compileShader(s); g.attachShader(p, s);
    }
    g.linkProgram(p);
    const orte: Record<string, WebGLUniformLocation | null> = {};
    return { p, o: (n: string) => (n in orte ? orte[n]! : (orte[n] = g.getUniformLocation(p, n))) };
  };
  type P = ReturnType<typeof programm>;
  // Übersetzt im Hintergrund. Nach dem Ergebnis fragt erst `warte`, sonst stünde die Seite so lange still.
  const nebenher = g.getExtension('KHR_parallel_shader_compile');
  const raum = programm(VOLL, RAUM), vorne = programm(VOLL, VORNE), viele = programm(VIELE_V, VIELE_F), runter = programm(VOLL, RUNTER), hoch = programm(VOLL, HOCH), ende = programm(VOLL, ENDE);
  const alle = [raum, vorne, viele, runter, hoch, ende];
  g.bindVertexArray(g.createVertexArray());

  /* Texturen */
  const textur = (platz: number, lade: () => void, art: number = g.LINEAR) => {
    g.activeTexture(g.TEXTURE0 + platz);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    lade();
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, art);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    if (art !== g.LINEAR) g.generateMipmap(g.TEXTURE_2D);
  };
  const feld = (c: HTMLCanvasElement, je: number) => () => g.texImage2D(g.TEXTURE_2D, 0, g.R16F, c.width, c.height, 0, g.RED, g.FLOAT, abstandsfeld(c, je));
  const bildDaten = (c: HTMLCanvasElement) => () => g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
  g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
  textur(0, feld(lw(640, 320, (y) => { y.translate(320, 160); y.scale(2 / 3, 2 / 3); y.fill(new Path2D(BRILLE), 'evenodd'); }), 200 / 3));
  // Schriftzug mit etwas Luft zwischen den Buchstaben, damit jeder einzeln springen kann
  const HB = 1.32, luft = 0.17, breiten = [...WORT].map((b) => br(b, HB)), grenzen = [-4];
  let lauf = -(breiten.reduce((a, b) => a + b, 0) + luft * 6) / 2;
  const mitten = breiten.map((b) => { const m = lauf + b / 2; lauf += b + luft; grenzen.push(lauf - luft / 2); return m; });
  textur(1, feld(lw(768, 192, (y) => { y.font = FO(HB * 96); y.textAlign = 'center'; [...WORT].forEach((b, i) => y.fillText(b, 384 + mitten[i]! * 96, 96 + (HB * 96) / 2)); }), 96));
  textur(2, bildDaten(lw(512, 512, (y) => {
    // Kopfüber, weil WebGL die Bildzeilen von unten zählt
    y.translate(256, 256); y.scale(1, -1);
    const v = y.createLinearGradient(0, -256, 0, 256);
    v.addColorStop(0, '#8a5cf5'); v.addColorStop(1, '#3d1a9c');
    y.fillStyle = v; y.fillRect(-256, -256, 512, 512);
    y.strokeStyle = '#ffffffb0'; y.lineWidth = 5; y.beginPath(); y.arc(0, 0, 222, 0, 7); y.stroke();
    txt(y, 'Hipster', 0, -112, 76); txt(y, '33⅓', 0, 84, 40, { al: 0.9 }); txt(y, 'Seite A', 0, 146, 44, { al: 0.9 });
  })), g.LINEAR_MIPMAP_LINEAR);
  textur(3, bildDaten(lw(2048, 1008, (y) => {
    y.fillStyle = '#000'; y.fillRect(0, 0, 2048, 1008);
    for (let i = 0; i < JAHRE; i++) {
      const cx = (i % 8) * 256 + 128, cy = Math.floor(i / 8) * 112 + 56;
      y.strokeStyle = '#ffffff'; y.lineWidth = 3; y.shadowColor = '#fff'; y.shadowBlur = 12;
      y.beginPath(); y.roundRect(cx - 98, cy - 40, 196, 80, 13); y.stroke();
      txt(y, String(ERSTES + i), cx, cy, 52, { gl: 12 });
    }
  })), g.LINEAR_MIPMAP_LINEAR);
  textur(4, bildDaten(lw(2000, 372, (y) => { y.fillStyle = '#000'; y.fillRect(0, 0, 2000, 372); for (let i = 0; i < 10; i++) txt(y, String(i), i * 200 + 100, 186, 268, { gl: 22 }); })), g.LINEAR_MIPMAP_LINEAR);

  /* Zwischenbilder: Szene plus fünf immer kleinere Stufen für das Leuchten */
  interface Ziel { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number }
  let ziele: Ziel[] = [];
  const baue = (w: number, h: number) => {
    for (const z of ziele) { g.deleteTexture(z.t); g.deleteFramebuffer(z.f); }
    ziele = [];
    g.activeTexture(g.TEXTURE7);
    for (let i = 0; i < 6; i++) {
      const zw = Math.max(2, w >> i), zh = Math.max(2, h >> i), t = g.createTexture()!, f = g.createFramebuffer()!;
      g.bindTexture(g.TEXTURE_2D, t);
      g.texStorage2D(g.TEXTURE_2D, 1, hdr ? g.RGBA16F : g.RGBA8, zw, zh);
      for (const [n, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]] as const) g.texParameteri(g.TEXTURE_2D, n, v);
      g.bindFramebuffer(g.FRAMEBUFFER, f);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
      ziele.push({ t, f, w: zw, h: zh });
    }
  };

  /* ---------- Zustand ---------- */
  let anfang = performance.now() / 1000 - (ruhig ? 9 : ab), letzt = anfang, bild = 0, feinheit = 1, zZeit = 0, langsam = 0, gemessen = 0;
  const maus = { x: 0, y: 0, zx: 0, zy: 0 };
  let warm = false, fluessig = 1, decke = 1;
  let blickZu = 0, blick = 0, funke = { x: 0, y: 0, t: -9, kraft: 1 }, stoss = -9, sprung = -1;
  let tauch: { seite: number; t: number; dann: () => void; weg: boolean } | null = null;
  const teller = [-1, 1].map((seite) => ({ seite, w: seite, v: 3.5 }));
  let hand: { teller: number; winkel: number; t: number } | null = null;
  let lage = { cx: 0, cy: 0, s: 1 };
  const laut = kratzer();
  const jetzt = () => performance.now() / 1000;

  /** Bildschirmpunkt → Punkt auf Höhe der Brille */
  const punkt = (e: PointerEvent) => [(e.clientX - lage.cx) / lage.s, -(e.clientY - lage.cy) / lage.s - 0.85] as const;
  const trifftTeller = (x: number, y: number) => teller.findIndex((p) => Math.hypot(x - p.seite * 2.05, y) < 1.6);
  const bedient = (e: Event) => e.target instanceof HTMLElement && !!e.target.closest('.glas');
  const bewegt = (e: PointerEvent) => {
    maus.zx = (e.clientX / innerWidth) * 2 - 1;
    maus.zy = 1 - (e.clientY / innerHeight) * 2;
    const [x, y] = punkt(e);
    if (hand) {
      const p = teller[hand.teller]!, w = Math.atan2(y, x - p.seite * 2.05), t = jetzt(), dt = Math.max(0.004, t - hand.t);
      const d = Math.atan2(Math.sin(w - hand.winkel), Math.cos(w - hand.winkel));
      p.w += d;
      p.v = mi(p.v, kl(d / dt, -45, 45), 0.5);
      if (Math.abs(p.v) > 16 && t - funke.t > 0.35) funke = { x, y, t, kraft: 0.45 };
      hand.winkel = w; hand.t = t;
      return;
    }
    const ueber = !bedient(e), t = ueber ? trifftTeller(x, y) : -1;
    document.documentElement.style.cursor = t >= 0 ? 'grab' : '';
    // Buchstaben hüpfen unter dem Zeiger
    const b = ueber && Math.abs(y + 2.78) < 0.75 ? mitten.findIndex((m, i) => Math.abs(x - m) < breiten[i]! / 2 + 0.08) : -1;
    if (b !== sprung && b >= 0) huepf[b] = jetzt();
    sprung = b;
  };
  const huepf: number[] = [...WORT].map(() => -9);
  const gedrueckt = (e: PointerEvent) => {
    if (bedient(e) || tauch || jetzt() - anfang < FERTIG) return;
    const [x, y] = punkt(e), t = trifftTeller(x, y);
    if (t < 0) return;
    e.preventDefault();
    hand = { teller: t, winkel: Math.atan2(y, x - teller[t]!.seite * 2.05), t: jetzt() };
    laut.an();
    document.documentElement.style.cursor = 'grabbing';
  };
  const los = () => { if (hand) { hand = null; laut.tempo(0); document.documentElement.style.cursor = ''; } };
  // Finger auf der Platte soll drehen und nicht die Seite schieben
  const keinRollen = (e: TouchEvent) => { if (hand) e.preventDefault(); };
  // Zurück-Taste: Der Browser zeigt die alte Seite wieder, dann soll sie nicht mitten im Tauchgang stehen
  const zurueck = (e: PageTransitionEvent) => { if (e.persisted) tauch = null; };
  const verloren = (e: Event) => { e.preventDefault(); regie.stopp(); kaputt(); };

  const male = () => {
    bild = requestAnimationFrame(male);
    const uhr = jetzt(), t = uhr - anfang, roh = uhr - letzt, dt = Math.min(0.05, roh);
    // Bei „Bewegung reduzieren“ genügt ein Standbild, das nur auf Größenänderungen reagiert
    if (ruhig && !tauch && uhr - letzt < 0.25) return;
    letzt = uhr;
    const tt = ruhig ? 9 : t;

    /* Auflösung anpassen: Schafft die Grafikkarte es nicht flüssig, wird etwas gröber gerechnet */
    // Ein einzelner Aussetzer (Fenster war verdeckt) zählt nicht
    if (!ruhig && roh < 0.25 && t > 0.2) {
      langsam += roh;
      if (++gemessen === 10) {
        const m = langsam / 10;
        if (m > 0.0205) {
          // War die letzte Erhöhung zu viel, bleibt es künftig darunter
          if (fluessig === 0 && feinheit > 0.5) decke = Math.min(decke, feinheit * 0.95);
          feinheit = Math.max(0.4, feinheit * Math.max(0.7, Math.sqrt(0.0175 / m)));
          fluessig = 0;
        } else if (++fluessig >= 5 && feinheit < decke) { feinheit = Math.min(decke, feinheit * 1.15); fluessig = 0; }
        langsam = gemessen = 0;
      }
    }
    const flaeche = Math.max(1, innerWidth * innerHeight), voll = Math.min(devicePixelRatio, 2, Math.sqrt(1.5e6 / flaeche));
    // Rund eine halbe Million Bildpunkte schafft jedes Gerät, darunter würde es pixelig
    const q = Math.min(voll, Math.max(voll * feinheit, Math.sqrt(5e5 / flaeche)));
    const W = Math.max(2, Math.round(innerWidth * q)), H = Math.max(2, Math.round(innerHeight * q));
    if (leinwand.width !== W || leinwand.height !== H || !ziele.length) { leinwand.width = W; leinwand.height = H; baue(W, H); }

    /* Lage: Die Szene sitzt genau im Platzhalter der Seite */
    const r = rahmen.getBoundingClientRect(), s0 = Math.max(12, Math.min(r.width / 9.2, r.height / 5.9));
    lage = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, s: s0 };
    let { cx, cy, s } = lage, blitz = 0, tauchK = 0;
    if (tauch) {
      const k = kl((uhr - tauch.t) / TAUCHEN), e = k * k * k;
      tauchK = k;
      s = s0 * (1 + e * 16);
      const m = st(0, 0.75, k);
      cx = mi(cx, innerWidth / 2 - tauch.seite * 2.05 * s, m);
      cy = mi(cy, innerHeight / 2 + 0.85 * s, m);
      blitz = Math.pow(k, 7);
      if (k >= 1 && !tauch.weg) { tauch.weg = true; tauch.dann(); }
    }

    const imp = tt - SCHLAG, takt = ruhig ? 0.3 : Math.exp(-(((t * 112) / 60) % 1) * 4.5), pulsT = uhr - stoss;
    const schub = 1 - st(1.45, 2.2, tt), jahr = Math.round(mi(ERSTES, LETZTES, aus(0.1, 1.9, tt) * 0.35 + st(0.05, 1.75, tt) * 0.65));
    const zZiel = tt < 2.4 ? 128 * (0.35 * aus(0.1, 2.3, tt) + 0.65 * st(0, 1.9, tt)) : 0;
    zZeit = tt < 2.4 ? Math.max(zZeit, zZiel) : zZeit + dt * 1.3;
    if (zZeit === 0 && ruhig) zZeit = 40;
    const licht = farbe(tt < 1.9 ? jahr : LETZTES).map((v, i) => mi(v, AERA[7]![i]!, st(1.6, 2.1, tt)));

    for (const k of ['x', 'y'] as const) maus[k] += (maus[k === 'x' ? 'zx' : 'zy'] - maus[k]) * kl(dt * 5);
    blick += (blickZu - blick) * kl(dt * 6);
    const nach = imp > 0 ? Math.exp(-imp * 4.5) * Math.sin(imp * 19) : 0;
    let wackel = imp > 0 ? Math.exp(-imp * 6) * 0.16 : 0;
    for (const z of TREFFER) if (tt > z) wackel += Math.exp(-(tt - z) * 16) * 0.035;
    if (ruhig) wackel = 0;
    const z = ruhig ? 0 : 1, nx = Math.sin(uhr * 97) * wackel, ny = Math.sin(uhr * 131) * wackel;

    /* Brille kommt aus der Tiefe und dreht sich einmal, Platten schießen von vorn hinein */
    const an = aus(1.25, 2.12, tt);
    const gier = (1 - an) * -6.283 + z * 0.2 * Math.sin(t * 0.6) + maus.x * 0.3 + blick * 0.3;
    const nick = z * 0.05 * Math.sin(t * 0.9) - maus.y * 0.16 + nach * 0.22 - (pulsT < 1 ? Math.exp(-pulsT * 6) * 0.12 : 0);
    const ein = 1 - Math.pow(kl((tt - 1.5) / (SCHLAG - 1.5)), 2.6);
    const M = drehung(gier, nick), Mw = drehung(maus.x * 0.14 + z * 0.05 * Math.sin(t * 0.6), -maus.y * 0.08);

    for (const [i, p] of teller.entries()) {
      if (hand?.teller === i) { if (uhr - hand.t > 0.05) p.v *= Math.exp(-dt * 25); laut.tempo(p.v); }
      else { const soll = tauch ? 40 : 3.5 + (blick * p.seite > 0.3 ? 11 : 0); p.v += (soll * -1 - p.v) * kl(dt * 2.2); p.w += p.v * dt * z; }
    }

    const setze = (pr: P) => {
      g.useProgram(pr.p);
      g.uniform2f(pr.o('uRes'), W, H);
      g.uniform2f(pr.o('uC'), (cx + nx * s) * q, H - (cy + ny * s) * q);
      g.uniform1f(pr.o('uS'), s * q);
      g.uniform1f(pr.o('uT'), ruhig ? 3 : t);
      g.uniform1f(pr.o('uTakt'), takt * st(2.1, 3, tt) + (pulsT < 1 ? Math.exp(-pulsT * 5) * 0.9 : 0));
      g.uniform1f(pr.o('uZ'), zZeit);
      g.uniform1f(pr.o('uSchub'), schub);
      g.uniform1f(pr.o('uImp'), ruhig || imp > 4 ? -1 : imp);
      g.uniform3f(pr.o('uRo'), maus.x * 1.5, -0.6 + maus.y * 0.8, 14);
      g.uniform3fv(pr.o('uLicht'), licht);
    };
    const buchst = TREFFER.map((h, i) => {
      const k = kl((tt - h + 0.3) / 0.3), hup = uhr - huepf[i]!, tip = pulsT - i * 0.03;
      const y = (hup > 0 && hup < 0.9 ? Math.abs(Math.sin(hup * 7)) * Math.exp(-hup * 3.4) * 0.5 : 0) + (tip > 0 && tip < 0.6 ? Math.sin(tip * 5.2) * Math.exp(-tip * 5) * 0.3 : 0);
      return [y, k <= 0 ? 99 : 10 * (1 - k * k * k)];
    });
    const setzeDing = (pr: P) => {
      setze(pr);
      g.uniform1i(pr.o('uBrille'), 0); g.uniform1i(pr.o('uWort'), 1); g.uniform1i(pr.o('uEtikett'), 2);
      g.uniformMatrix3fv(pr.o('uM'), false, M); g.uniformMatrix3fv(pr.o('uMw'), false, Mw);
      g.uniform3f(pr.o('uP'), 0, z * 0.07 * Math.sin(t * 1.1), mi(-75, 0, an) - Math.abs(nach) * 0.8);
      g.uniform4fv(pr.o('uPl'), teller.flatMap((p) => [p.seite * 7 * ein, tt < 1.5 ? 1e4 : 1.6 * ein, 13 * ein, p.seite * 4.4 * ein]));
      g.uniform1fv(pr.o('uW'), teller.map((p) => p.w)); g.uniform1fv(pr.o('uDreh'), teller.map((p) => p.v));
      g.uniform2fv(pr.o('uB'), buchst.flat()); g.uniform1fv(pr.o('uG'), grenzen);
      const da = buchst.filter((b) => b[1]! < 20).map((b) => b[1]!);
      g.uniform1f(pr.o('uBmax'), da.length ? Math.max(...da) : 99);
    };

    /* 1. Szene */
    g.bindFramebuffer(g.FRAMEBUFFER, ziele[0]!.f);
    g.viewport(0, 0, W, H);
    g.disable(g.BLEND);
    setzeDing(raum); g.drawArrays(g.TRIANGLES, 0, 3);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE);
    setze(viele);
    g.uniform1i(viele.o('uSchilder'), 3); g.uniform1i(viele.o('uZahlen'), 4); g.uniform3fv(viele.o('uAera'), AERA.flat());
    const schar = (art: number, n: number) => { g.uniform1i(viele.o('uArt'), art); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, n); };
    schar(3, 260);
    schar(0, JAHRE);
    if (tt < 2.2) {
      g.uniform4iv(viele.o('uZiffer'), [...String(jahr)].map(Number));
      const raus = st(1.7, 2.1, tt);
      g.uniform2f(viele.o('uZaehl'), mi(0.72, 1, aus(0, 0.5, tt)) + raus * 1.6, st(0, 0.15, tt) * (1 - raus) * 0.85);
      schar(1, 4);
    }
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    // Im ersten Bild auch unsichtbar mitzeichnen: Sonst ruckelt es, wenn die Grafikkarte sie mitten im Flug einrichtet
    if (tt > 1.25 || !warm) { warm = true; setzeDing(vorne); g.drawArrays(g.TRIANGLES, 0, 3); }
    g.blendFunc(g.ONE, g.ONE);
    if (!ruhig) {
      setze(viele);
      if (imp > 0 && imp < 2) { g.uniform4f(viele.o('uOrt'), 0, 0, 1, imp); g.uniform1f(viele.o('uKraft'), 1); schar(2, 420); }
      if (uhr - funke.t < 2) { g.uniform4f(viele.o('uOrt'), funke.x, funke.y, 0, uhr - funke.t); g.uniform1f(viele.o('uKraft'), funke.kraft); schar(2, 46); }
    }

    /* 2. Leuchten: verkleinern, wieder vergrößern */
    g.activeTexture(g.TEXTURE7);
    g.disable(g.BLEND);
    g.useProgram(runter.p); g.uniform1i(runter.o('uB'), 7);
    for (let i = 1; i < 6; i++) {
      const v = ziele[i - 1]!, n = ziele[i]!;
      g.bindFramebuffer(g.FRAMEBUFFER, n.f); g.viewport(0, 0, n.w, n.h); g.bindTexture(g.TEXTURE_2D, v.t);
      g.uniform2f(runter.o('uPx'), 0.5 / n.w, 0.5 / n.h); g.uniform1f(runter.o('uErst'), i === 1 ? 1 : 0);
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    g.enable(g.BLEND);
    g.useProgram(hoch.p); g.uniform1i(hoch.o('uB'), 7);
    for (let i = 4; i > 0; i--) {
      const v = ziele[i + 1]!, n = ziele[i]!;
      g.bindFramebuffer(g.FRAMEBUFFER, n.f); g.viewport(0, 0, n.w, n.h); g.bindTexture(g.TEXTURE_2D, v.t);
      g.uniform2f(hoch.o('uPx'), 2 / n.w, 2 / n.h);
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    g.disable(g.BLEND);

    /* 3. Zusammensetzen */
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, W, H);
    setze(ende);
    g.activeTexture(g.TEXTURE6); g.bindTexture(g.TEXTURE_2D, ziele[0]!.t); g.uniform1i(ende.o('uB'), 6);
    g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, ziele[1]!.t); g.uniform1i(ende.o('uH'), 7);
    g.uniform1f(ende.o('uBlitz'), ruhig ? blitz : Math.max(blitz, imp > 0 ? Math.exp(-imp * 12) * 0.8 : 0));
    g.uniform1f(ende.o('uBruch'), 0.002 + schub * 0.014 + (imp > 0 ? Math.exp(-imp * 5) * 0.03 : 0) + tauchK * 0.03 + (pulsT < 1 ? Math.exp(-pulsT * 7) * 0.008 : 0));
    g.uniform1f(ende.o('uRaster'), Math.max(3, Math.round(3 * q)));
    g.uniform1f(ende.o('uTauch'), tauchK);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindTexture(g.TEXTURE_2D, null); g.activeTexture(g.TEXTURE6); g.bindTexture(g.TEXTURE_2D, null);
  };

  addEventListener('pointermove', bewegt);
  addEventListener('pointerdown', gedrueckt);
  addEventListener('pointerup', los);
  addEventListener('pointercancel', los);
  addEventListener('touchmove', keinRollen, { passive: false });
  addEventListener('pageshow', zurueck);
  leinwand.addEventListener('webglcontextlost', verloren);
  const regie: Regie = {
    ueberspringe() { if (jetzt() - anfang < SCHLAG - 0.25) anfang = jetzt() - (SCHLAG - 0.25); },
    blick(seite) { blickZu = seite; },
    puls() { stoss = jetzt(); },
    tauche(seite, dann) { if (!tauch) tauch = { seite, t: jetzt(), dann, weg: false }; },
    stopp() {
      cancelAnimationFrame(bild);
      removeEventListener('pointermove', bewegt);
      removeEventListener('pointerdown', gedrueckt);
      removeEventListener('pointerup', los);
      removeEventListener('pointercancel', los);
      removeEventListener('touchmove', keinRollen);
      removeEventListener('pageshow', zurueck);
      leinwand.removeEventListener('webglcontextlost', verloren);
      document.documentElement.style.cursor = '';
      laut.zu();
    },
  };
  const warte = () => {
    if (nebenher && !alle.every((p) => g.getProgramParameter(p.p, nebenher.COMPLETION_STATUS_KHR))) { bild = requestAnimationFrame(warte); return; }
    const schlecht = alle.find((p) => !g.getProgramParameter(p.p, g.LINK_STATUS));
    if (schlecht) {
      console.warn('Startschau aus:', g.getProgramInfoLog(schlecht.p));
      regie.stopp();
      kaputt();
      return;
    }
    anfang = jetzt() - (ruhig ? 9 : ab);
    letzt = jetzt();
    bereit();
    male();
  };
  warte();
  return regie;
}
