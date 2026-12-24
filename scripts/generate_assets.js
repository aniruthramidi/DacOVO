// Dependency-free Trackly icon/splash generator (cyan parcel on black).
// Runs on prestart + EAS post-install so assets exist even though the
// GitHub snapshot push cannot carry binary PNGs.
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const CYAN=[0,229,255,255],MID=[0,172,193,255],DARK=[0,131,143,255],BLACK=[0,0,0,255],CLEAR=[0,0,0,0];
const CRC=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(buf){let c=0xffffffff;for(const b of buf)c=CRC[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0}
function chunk(type,data){const len=Buffer.alloc(4);len.writeUInt32BE(data.length);
  const body=Buffer.concat([Buffer.from(type),data]);const crc=Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));return Buffer.concat([len,body,crc])}
function png(w,h,rgba){const raw=Buffer.alloc(h*(1+w*4));
  for(let y=0;y<h;y++){raw[y*(1+w*4)]=0;rgba.copy(raw,y*(1+w*4)+1,y*w*4,(y+1)*w*4)}
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);
  ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR",ihdr),chunk("IDAT",zlib.deflateSync(raw,{level:9})),chunk("IEND",Buffer.alloc(0))])}
function inPoly(x,y,poly){let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){const[xi,yi]=poly[i],[xj,yj]=poly[j];
    if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))inside=!inside}return inside}
function mark(size,bg){const buf=Buffer.alloc(size*size*4);const s=size;
  const cx=s*0.5,cy=s*0.52,w=s*0.30,h=s*0.17,v=s*0.30;
  const top=[[cx,cy-v],[cx+w,cy-v+h],[cx,cy-v+2*h],[cx-w,cy-v+h]];
  const left=[[cx-w,cy-v+h],[cx,cy-v+2*h],[cx,cy+v],[cx-w,cy+v-h]];
  const right=[[cx,cy-v+2*h],[cx+w,cy-v+h],[cx+w,cy+v-h],[cx,cy+v]];
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){let c=bg;
    if(inPoly(x,y,left))c=MID; if(inPoly(x,y,right))c=DARK; if(inPoly(x,y,top))c=CYAN;
    if(Math.abs(x-cx)<s*0.006&&y>cy-v&&y<cy-v+2*h)c=BLACK;
    const dx=x-(cx+w*0.45),dy=y-(cy+v*0.25);
    if(dx*dx+dy*dy<(s*0.045)**2)c=CYAN;
    buf.set(c,(y*s+x)*4)}
  return buf}
fs.mkdirSync(path.join(__dirname,"..","assets"),{recursive:true});
const out=(n,b)=>fs.writeFileSync(path.join(__dirname,"..","assets",n),b);
out("icon.png",png(1024,1024,mark(1024,BLACK)));
out("adaptive-icon.png",png(1024,1024,mark(1024,CLEAR)));
const W=1284,H=2778,splash=Buffer.alloc(W*H*4);
for(let i=0;i<W*H;i++)splash.set(BLACK,i*4);
const m=mark(640,BLACK);
for(let y=0;y<640;y++)m.copy(splash,((950+y)*W+322)*4,y*640*4,(y+1)*640*4);
out("splash.png",png(W,H,splash));
fs.mkdirSync(path.join(__dirname,"..","public","icons"),{recursive:true});
const pout=(n,b)=>fs.writeFileSync(path.join(__dirname,"..","public","icons",n),b);
pout("icon-192.png",png(192,192,mark(192,BLACK)));
pout("icon-512.png",png(512,512,mark(512,BLACK)));
pout("maskable-512.png",png(512,512,mark(512,BLACK)));
pout("apple-touch-icon.png",png(180,180,mark(180,BLACK)));
console.log("assets + public/icons PWA icons");
