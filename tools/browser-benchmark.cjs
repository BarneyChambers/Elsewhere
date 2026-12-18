const { launchReview } = require('./check.cjs');
// Optional browser benchmark. Requires Playwright and Chrome.
// node tools/browser-benchmark.cjs [screenshot-prefix] [width] [height] [seed] [zoom] [x] [y] [--revisit]
// Each request ends two animation frames after delivery. The second frame
// follows viewer paint. Only the first measurement includes opening the file.
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),path=require('node:path');
(async()=>{
 const [,,dest='',W='1440',H='930',seed='Halcyon',Z='14.25',X='-188466',Y='293757']=process.argv.filter(v=>v!=='--revisit');
 const file=path.resolve(__dirname,'../Elsewhere.html');
 const errors=[];
 const b=await launchReview(chromium, {channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const p=await b.newPage({viewport:{width:+W,height:+H}});
  p.on('pageerror',e=>errors.push(e.stack));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.addInitScript(()=>{
   window.metrics={requests:[],tasks:[]};
   new PerformanceObserver(l=>{for(let e of l.getEntries())window.metrics.tasks.push(Math.round(e.duration))}).observe({type:'longtask',buffered:true});
   class TimedWorker extends Worker{
     constructor(...args){super(...args);this.addEventListener('message',({data:q})=>{
       if(q.cmd==='preview'){requestAnimationFrame(()=>requestAnimationFrame(()=>{metrics.preview=Math.round(performance.now())}));return}
       if(q.cmd!=='map')return;
       const item=window.metrics.requests.find(k=>k.id===q.id);
       item.reply=performance.now();item.n=q.payload.fs.length+(q.payload.houses?.count||0);
       requestAnimationFrame(()=>requestAnimationFrame(()=>{item.ready=performance.now();item.heap=Math.round(performance.memory.usedJSHeapSize/1048576)}));
     })}
     postMessage(...args){if(args[0].cmd==='map')window.metrics.requests.push({id:args[0].id,start:performance.now()});super.postMessage(...args)}
   }
   window.Worker=TimedWorker;
  });
  await p.goto(pathToFileURL(path.resolve(file)).href+'#seed='+encodeURIComponent(seed)+'&x='+X+'&y='+Y+'&z='+Z);
  async function settle(n){
    await p.waitForFunction(n=>window.metrics.requests.filter(r=>r.ready).length>=n,n,{timeout:60000});
    await p.waitForTimeout(170)
  }
  await settle(1);if(dest)await p.screenshot({path:dest+'-cold.png'});
  for(let i=0;i<3;i++){
    let n=await p.evaluate(()=>window.metrics.requests.length);await p.mouse.move(W*.55,H*.6);await p.mouse.down();
    await p.mouse.move(W*.55-140,H*.6,{steps:12});await p.mouse.up();await settle(n+1);
  }
  if(dest)await p.screenshot({path:dest+'-pan.png'});
  const revisits=[]
  if(process.argv.includes('--revisit')){
    for(const key of ['ArrowRight','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','ArrowLeft']){
      revisits.push(await p.evaluate(async key=>{
        const old=location.hash,start=performance.now(),before=metrics.requests.length
        window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))
        const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        while(location.hash===old || document.querySelector('#map').getAttribute('aria-busy')!=='false'){
          await next()
          if(performance.now()-start>60000)throw Error('Pan did not settle')
        }
        await next()
        return {key,totalMs:Math.round(performance.now()-start),requests:metrics.requests.length-before}
      },key))
    }
  }
  const result=await p.evaluate(()=>({preview:metrics.preview,first:Math.round(metrics.requests[0]?.ready),requests:metrics.requests.map(q=>({features:q.n,workerMs:Math.round(q.reply-q.start),paintMs:Math.round(q.ready-q.reply),totalMs:Math.round(q.ready-q.start),heapMiB:q.heap})),tasks:metrics.tasks}));if(errors.length)throw Error(errors.join('\n'));console.log(JSON.stringify({seed,width:+W,height:+H,z:+Z,x:+X,y:+Y,...result,...(revisits.length?{revisits}:{})},null,2));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
