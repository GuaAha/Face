'use strict';
// Offline only. Read the source, inspect or export a new PNG. Never replace an existing file.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const runtime = path.join(require('node:os').homedir(), '.cache', 'face-sr');
const local = require('node:module').createRequire(path.join(runtime, 'package.json'));
const {width:W, height:H, headroom} = require('./preset.json').output;
const TOP = Math.round(H*headroom);
const raw = (width, height) => ({raw: {width, height, channels: 3}});
const bound = (n, max) => Math.max(0, Math.min(n, max));
const Y = (rgb, i) => 0.299*rgb[i] + 0.587*rgb[i+1] + 0.114*rgb[i+2];
const check = (ok, message) => { if (!ok) throw Error(message); };

// Estimate the first sustained hair edge against a near-uniform studio backdrop.
// Sample the two margins on each row to tolerate a mild lighting gradient.
function crown(rgb, w, h) {
  const band = Math.max(1, Math.floor(w*0.07));
  const run = Math.max(4, Math.round(w*0.006));
  const rows = Math.max(3, Math.round(h*0.002));
  let continuous = 0;
  for (let y=0; y<h*0.3; y++) {
    const start = 3*w*y, a=[0,0,0], b=[0,0,0];
    for (let x=0; x<band; x++) for (let k=0; k<3; k++) {
      a[k] += rgb[start+3*x+k]/band;
      b[k] += rgb[start+3*(w-x-1)+k]/band;
    }
    let count=0;
    for (let x=Math.floor(w*0.16); x<w*0.84; x++) {
      const f=(x-band/2)/(w-band);
      let diff=0;
      for (let k=0; k<3; k++) {
        const d=rgb[start+3*x+k]-(a[k]*(1-f)+b[k]*f);
        diff+=d*d;
      }
      count = diff>3*16*16 ? count+1 : 0;
      if (count>=run) break;
    }
    continuous = count>=run ? continuous+1 : 0;
    if (continuous>=rows) return y-rows+1;
  }
  return null;
}

// ONNX Model Zoo sub_pixel_cnn_2016. Overlap the receptive field of adjacent tiles.
// Apply only the luminance residual to the cubic RGB base. No face synthesis.
async function superResolve(sharp, rgb, w, h) {
  const model=fs.readFileSync(path.join(runtime,'super-resolution-10.onnx'));
  check(createHash('sha256').update(model).digest('hex')===
    '85f36ff88cc504a24af5e0602148bc56a8aa09a58eca8c0da2756f3e8186035e','Model checksum mismatch');
  const ort=local('onnxruntime-node');
  const session=await ort.InferenceSession.create(model,{executionProviders:['cpu'],intraOpNumThreads:4,logSeverityLevel:3});
  try {
    const side=224, margin=8, step=side-margin*2;
    const out=await sharp(rgb,raw(w,h)).resize(3*w,3*h,{kernel:'cubic'}).raw().toBuffer();
    const tile=new Float32Array(side*side);
    for(let y=0; y<h; y+=step) for(let x=0; x<w; x+=step) {
      for(let j=0; j<side; j++) {
        const row=bound(y+j-margin,h-1)*w;
        for(let i=0; i<side; i++) tile[j*side+i]=Y(rgb,3*(row+bound(x+i-margin,w-1)))/255;
      }
      const {output}=await session.run({input:new ort.Tensor('float32',tile,[1,1,side,side])});
      for(let j=0; j<3*Math.min(step,h-y); j++) for(let i=0; i<3*Math.min(step,w-x); i++) {
        const p=3*((3*y+j)*3*w+3*x+i);
        const predicted=output.data[(j+3*margin)*3*side+i+3*margin]*255;
        const delta=Math.round(predicted-Y(out,p));
        for(let c=p;c<p+3;c++) out[c]=bound(out[c]+delta,255);
      }
      output.dispose();
    }
    return sharp(out,raw(w*3,h*3));
  } finally { await session.release(); }
}

async function read(sharp, src) {
  const {data,info}=await sharp(src).autoOrient().toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true});
  check(info.channels===3,'Expected RGB');
  return {rgb:data,w:info.width,h:info.height,detectedTop:crown(data,info.width,info.height)};
}

async function main(args) {
  let top;
  const idx=args.indexOf('--top');
  if (idx!==-1) {
    top=Number(args[idx+1]);
    check(Number.isInteger(top),'--top requires an integer pixel row');
    args.splice(idx,2);
  }
  const [src,dst]=args;
  check(src && args.length<=2,'node finish.cjs source [new.png] [--top row]');
  const sharp=local('sharp');
  const {rgb,w,h,detectedTop}=await read(sharp,src);
  const manual=top!==undefined;
  const report={width:w,height:h,detectedTop,top:top??detectedTop};
  if (!dst) return report;
  check(/\.png$/i.test(dst) && !fs.existsSync(dst),'Use a new .png file path');
  top=report.top;
  check(top!==null && top>=0.02*h && top<=0.25*h,'Inspect the original crown and supply --top if visible. Preserve the source if cropped.');
  // Cover the canvas below the crown. Only the blank region above may be extended.
  const scale=Math.max(W/w,(H-TOP)/(h-top));
  check(scale<=3 && w*scale<=1.18*W && h*scale<=1.26*H,'Source too small or crop excessive. Keep the original and report the framing issue.');
  const width=Math.ceil(w*scale-1e-7);
  // Preserve near-native 4K detail. Tiny aspect or headroom corrections need only resampling.
  const useSR=width/w>1.08;
  const frame=useSR ? await superResolve(sharp,rgb,w,h) : sharp(rgb,raw(w,h));
  const scaled=await frame.resize({width,kernel:'lanczos3'}).raw().toBuffer({resolveWithObject:true});
  const height=scaled.info.height, left=Math.floor((width-W)/2);
  const mapped=Math.round(top*height/h);
  const measuredAfterScale=manual ? null : crown(scaled.data,width,height);
  // Resampling can shift the first visible wisps by a few rows. Respect manual picks.
  const aligned=measuredAfterScale!==null && Math.abs(measuredAfterScale-mapped)<=12
    ? measuredAfterScale : mapped;
  const shift=Math.min(aligned-TOP,height-H);
  const pad=Math.max(0,-shift);
  check(pad<=H*0.085,'Insufficient background above head');
  let output=sharp(scaled.data,raw(width,height)).extract({left,top:Math.max(0,shift),width:W,height:H-pad});
  if (pad) {
    // Reflect only the clear strip above the hair. Stretching one row streaks studio backgrounds.
    const visible=await output.raw().toBuffer();
    const row=W*3, canvas=Buffer.alloc(H*row);
    const blank=Math.max(1,Math.floor(Math.min(mapped,aligned)*0.78));
    visible.copy(canvas,pad*row);
    for(let i=0;i<pad;i++){
      const p=i%(blank*2), j=p<blank?p:blank*2-1-p;
      visible.copy(canvas,(pad-1-i)*row,j*row,(j+1)*row);
    }
    output=sharp(canvas,raw(W,H));
  }
  const png=await output.png().toBuffer();
  const verified=await read(sharp,png);
  check(verified.w===W && verified.h===H,'Unexpected output dimensions');
  const measured=verified.detectedTop;
  const review=measured===null || Math.abs(measured-TOP)>Math.round(0.005*H);
  fs.writeFileSync(dst,png,{flag:'wx'});
  return {source:report,output:path.resolve(dst),width:W,height:H,
    method:useSR?'local ESPCN x3 luminance + Lanczos3':
      width===w?'original scale':width<w?'Lanczos3 downsample':'Lanczos3 enlargement',
    targetTop:TOP,
    cropLeft:left,cropTop:Math.max(0,shift),backgroundExtension:pad,
    mappedTop:mapped-shift,detectedTop:measured,
    headroomPercent:measured===null?null:Number((100*measured/H).toFixed(2)),
    review:review?'Check top manually before delivery':'Confirm visually'};
}
main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2)))
.catch(err=>{console.error(err.message);process.exitCode=1;});
