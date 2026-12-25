import {DiscordSDK} from '@discord/embedded-app-sdk'
let postAccess,autoToggle,sdk,session, personal=0, prefix='demo-',profile='Práctica local'
async function post(path,data){
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(!r.ok)throw Error('Discord')
 return r.json()
}
async function connect(){
 const {id,autoResults}=await (await fetch('/config')).json()
 if(!id||!new URLSearchParams(location.search).has('frame_id')){
 personal=load(prefix+'best',0);return
 }
 sdk=new DiscordSDK(id)
 await sdk.ready()
 const {code}=await sdk.commands.authorize({client_id:id,response_type:'code',state:'',prompt:'none',scope:['identify']})
 const data=await post('/login',{code})
 const auth=await sdk.commands.authenticate({access_token:data.access_token})
 if(!auth)throw Error()
 if(autoResults&&sdk.guildId&&sdk.instanceId){
   postAccess=data.access_token
   const box=document.createElement('label')
   box.style.cssText='display:flex;align-items:center;justify-content:center;gap:7px;font:600 13px Arial;padding:7px;background:#171b20;color:#fff'
   autoToggle=document.createElement('input')
   autoToggle.type='checkbox';autoToggle.style.width='auto'
   const preference='auto-'+auth.user.id
   autoToggle.checked=load(preference,true)
   autoToggle.onchange=()=>save(preference,autoToggle.checked)
   box.append(autoToggle,'Publicar resultado en este canal al terminar')
   const main=document.querySelector('main')
   main.before(box)
   main.style.height='calc(100dvh - '+(document.querySelector('header').offsetHeight+box.offsetHeight)+'px)'
 }
 session=data.key;profile=auth.user.username;prefix=auth.user.id+'-';personal=Math.max(data.best||0,load(prefix+'best',0))
}
async function finish(score){
 personal=Math.max(personal,score);save(prefix+'best',personal);save(prefix+'last',score);update()
 const el=$('sync')
 if(!session){el.textContent='Resultado local · '+personal+' mejor';return}
 el.textContent='Guardando…'
 try{const data=await post('/score',{key:session,score});personal=Math.max(personal,data.best);update();el.textContent='Guardado · Récord '+personal}
 catch{el.textContent='Solo guardado en este dispositivo. Vuelve a abrir la actividad.'}
}

const $=id=>document.getElementById(id),c=$('road'),ctx=c.getContext('2d'),dlg=$('modal'),lime='#c2ff39',white='#f6f8ff',colors=[lime,white],clamp=x=>Math.max(0,Math.min(1,x)),now=()=>performance.now()/1000
function load(k,d){try{return JSON.parse(localStorage.getItem('pd2'+k))??d}catch{return d}}
function save(k,v){try{localStorage.setItem('pd2'+k,JSON.stringify(v))}catch{}}
let map=load('map',null),threshold=load('threshold',.28),level=$('level'),keys=[0,0],touch=new Map(),values=[0,0],down=[false,false],mode='idle',notes=[],beat,limit,t=0,origin,points,combo,maxCombo,total,count,judges,fx=[],sparks=[],sound=true,audio,lastBeat,cal=null,connected=false,hadPad=false
const pressureColors=['#ff414e','#289cff']
const pressureMode=()=>level.selectedIndex===0
const ramps=[0,0]
let lastInput=now(),sampleTime=0
const modeInfo=document.querySelector('main aside p')
$('sound').textContent='♪ Sonido ON'
const oldInfo='Pisa al llegar al recuadro. Suelta cuando se ponga amarillo. En CAMBIA pasa al otro pedal. DOBLE son dos toques separados.'
level.innerHTML='<option>Presión</option><option>Ritmo</option><option>Infinito</option>'
level.style.display='block';level.setAttribute('aria-label','Modo de juego')
level.selectedIndex=load('selectedModeV3',2)
level.onpointerdown=()=>{armed=false}
$('m0').style.background=pressureColors[0];$('m1').style.background=pressureColors[1]
const endless=()=>level.selectedIndex===2
const infiniteBest=()=>load(prefix+'endless',0)
let lives,nextBeat,wave,history,metrics,impact
function extendRoad(){
 // Keep the queue bounded, varying the tap sequence while alternating charge lanes.
 while(nextBeat*beat<t+6){
   const lane=wave%2,other=1-lane
   const add=(offset,l,kind='tap')=>{
     const at=(nextBeat+offset)*beat,long=kind==='charge',len=long?4*beat:kind==='tap' ? .16 : .13
     notes.push({at,l,kind,len,end:at+len,state:0,long,part:[0,0,0],weight:[0,0,0],last:at})
   }
   add(0,lane)
   if(wave>0&&wave%3!==0){
     add(1,other,'first');add(1.65,other,'second')
   }else add(1,other)
   if(wave>1&&Math.random()<.65)add(2.4,other)
   add(3,lane,'charge')
   if(wave>2&&Math.random()<.55)add(7.15,other)
   nextBeat+=8;wave++
 }
}
function initEndless(){
 lives=3;nextBeat=wave=0;history=[];metrics=[0,0,0,0];impact=-5
 limit=Infinity;notes=[];ramps.fill(0);t=-.52*beat;extendRoad()
 modeInfo.textContent='TOCA y suelta rápido. En CARGA sigue la raya blanca al subir y bajar. Con teclado o pantalla mantén para llenar y suelta para vaciar. Tres choques y termina la partida.'
}
function charging(l){
 return endless()&&notes.find(n=>n.long&&n.l===l&&n.state!==2&&t>=n.at-.18&&t<=n.end)
}
function goalFor(progress){return clamp(Math.min(progress,1-progress)*3)}
function chargeStep(n){
 if(t<n.at)return
 n.state=1
 const stop=Math.min(n.end,t),dt=stop-n.last
 if(dt>0){
   const mid=((n.last+stop)/2-n.at)/n.len,section=Math.min(2,Math.floor(mid*3)),target=goalFor(mid)
   const gap=Math.abs(values[n.l]-target)+values[1-n.l]
   const quality=clamp(1-(gap-.1)/.32)*clamp(values[n.l]/Math.max(.01,Math.min(.1,target)))
   n.part[section]+=dt*quality;n.weight[section]+=dt;n.last=stop
 }
 if(t>=n.end){
   ;[n.entry,n.control,n.release]=n.part.map((v,i)=>v/(n.weight[i]||1))
   judge(n,values[n.l]>.42?'SUELTA':'')
 }
}
function drawCharge(n,x,y,col){
 const active=t>=n.at,progress=clamp((t-n.at)/n.len),v=active?values[n.l]:0
 const bottom=y+16,top=bottom-133,goal=goalFor(progress)
 rect(x-84,top,168,137,10,'#10151c')
 rect(x-84,top,168,137,10,col,true)
 rect(x-77,top+7,154,96,5,col+'22')
 if(v>0)rect(x-77,top+103-v*96,154,v*96,3,col)
 for(let j=1;j<4;j++)rect(x-76,top+7+24*j,152,1,0,'#ffffff38')
 if(active){
   const line=top+103-goal*96
   rect(x-81,line-3,162,7,2,'#0b0c11')
   rect(x-81,line-1,162,3,1,white)
   rect(x-34,top+40,68,28,5,'#080a0dd9')
   label(Math.round(v*100)+'%',x,top+54,19,white)
 }else{
   label('↑  100%  ↓',x,top+54,21,white,'900 italic')
 }
 label(!active?'CARGA':progress<1/3?'SUBE ↑':progress<2/3?'MANTÉN':'BAJA ↓',x,top+120,16,active&&progress>=2/3?'#ffcd57':white,'900 italic')
}
function drawLives(){
 label('∞   INFINITO',69,23,17,white,'900 italic')
 label(count+' NOTAS',357,23,15,white)
 for(let i=0;i<3;i++){
   const x=184+36*i
   rect(x-15,13,30,19,5,i<lives?'#ff414e':'#343842')
   label(i<lives?'♥':'×',x,23,16,white)
 }
 label(t-impact<.56?'CHOQUE  ·  −1 VIDA':mode==='idle'?'TOCA O MANTÉN PARA CARGAR':'TOCA  /  CARGA',220,55,15,t-impact<.56?'#ff6167':'#bdc4ce')
}

const peakPlan=[.6,.8,1,.5,.75,.9,.45,1,.65,.85]
function initPressure(){
 sampleTime=0
 notes=peakPlan.map((peak,i)=>({at:i*3,l:i%2?0:1,peak,long:true,state:0,
   times:[0,0,0],scores:[0,0,0]}))
}
function target(n,time){
 const f=time-n.at
 return n.peak*clamp(Math.min(f,2.7-f))
}
function pressurePlay(){
 const stop=Math.min(30,t)
 while(sampleTime<stop){
   const n=notes[Math.min(9,Math.floor(sampleTime/3))]
   const end=Math.min(stop,n.at+3,sampleTime+.02)
   const mid=(end+sampleTime)/2, f=mid-n.at, goal=target(n,mid)
   const part=f<1?0:f<1.7?1:2
   if(f<2.7&&goal>.075){
     const error=Math.abs(values[n.l]-goal)+values[1-n.l]
     const q=clamp(1-(error-.075)/.32)*clamp(values[n.l]/Math.min(.11,goal))
     n.scores[part]+=q*(end-sampleTime)
     n.times[part]+=end-sampleTime
   }
   sampleTime=end
   if(end===n.at+3){
     const grades=n.scores.map((v,i)=>v/(n.times[i]||1))
     ;[n.entry,n.control,n.release]=grades
     judge(n)
     tick(n.result===0)
   }
 }
 if(t>=30){
   mode='idle';level.disabled=false;$('start').textContent='JUGAR ▸'
   results(points>pressureBest())
 }
}
function pressureBest(){return load(prefix+'pressureBest',0)}
function pressureGeometry(H){return {top:158,base:H-123}}
function pointerValue(e){
 const s=Math.min(c.clientWidth/440,c.clientHeight/670)
 const {top,base}=pressureGeometry(c.clientHeight/s)
 return clamp((base-(e.clientY-c.getBoundingClientRect().top)/s)/(base-top))
}
function drawPressure(H){
 const {top,base}=pressureGeometry(H),height=base-top
 const idle=mode==='idle', time=idle?(now()%6):Math.max(0,Math.min(29.999,t))
 const idx=Math.floor(time/3),n=notes[idx],goal=target(n,time),f=time-n.at
 const title=idle?'PRÁCTICA LIBRE':mode==='pause'?'PAUSA':t<0?'PREPÁRATE':f<1?'SUBE':f<1.7?'MANTÉN':f<2.7?'BAJA':'SUELTA'
 const color=pressureColors[n.l]
 label(idle?'MODO PRESIÓN':('SERIE  '+String(idx+1).padStart(2,'0')+' / 10'),91,23,16,white)
 label((idle?30:Math.ceil(30-time))+' s',393,23,17,white)
 rect(12,44,416,5,2,'#30353d')
 for(let j=0;j<10;j++)rect(12+j*42,44,38*clamp((idle?0:time)/3-j),5,2,pressureColors[1-j%2])
 label(title,220,82,27,white,'900 italic')
 const cue=(n.l?'GAS':'FRENO')+'   0 → '+Math.round(n.peak*100)+' → 0 %'
 label(idle?'Sigue la línea blanca al jugar':cue,220,116,18,idle?'#c3cad4':color)
 for(let l=0;l<2;l++){
   const x=l?319:121,col=pressureColors[l],v=values[l]
   const w=112, left=x-w/2
   rect(left-6,top-6,w+12,height+12,6,'#30353d')
   rect(left-4,top-4,w+8,height+8,5,'#090b0f')
   rect(left,top,w,height,1,col+'14')
   if(v>0)rect(left,base-v*height,w,v*height,1,col)
   for(let j=0;j<=20;j++){
     let y=base-height*j/20,len=j%5===0?17:7
     rect(left,y,len,1.5,0,'#ffffffaa');rect(left+w-len,y,len,1.5,0,'#ffffffaa')
     if(j%5===0&&l===0)label(String(j*5),220,y,14,'#b3bac4')
   }
   if(l===n.l&&!idle){
     const y=base-goal*height
     rect(left,Math.max(top,y-height*.075),w,Math.min(base,y+height*.075)-Math.max(top,y-height*.075),1,'#ffffff30')
     rect(left-12,y-4,w+24,8,2,'#080b10')
     rect(left-12,y-2,w+24,4,1,white)
     label(Math.round(goal*100)+'%',l?406:34,y,14,white)
   }
   label(Math.round(v*100)+'%',x,base+40,33,col,'900 italic')
   label(l?'D  /  GAS':'A  /  FRENO',x,base+70,17,white,'900 italic')
 }
 const last=notes[idx-1]
 label(idle?'Desliza en las barras o usa A y D':t<0?'Empieza en '+Math.ceil(-t):last&&f<.85?['PERFECTO','BIEN','FALLO'][last.result]:'Sigue la línea blanca',220,H-17,16,white)
}
const taps=new Set(),usedInputs=new Set(), activeSources=[new Set(),new Set()], standardPads=new Set()
function pads(){
 standardPads.clear()
 
 let a={}
 let devices=[];try{devices=navigator.getGamepads?.()||[]}catch{};for(let p of devices)if(p?.connected){
 let id=p.id+'#'+p.index
 if(p.mapping==='standard')standardPads.add(id)
 for(let [i,v] of p.axes.entries())a[id+'|E'+i]=v
 for(let [i,v] of p.buttons.entries())a[id+'|B'+i]=v.value
 }return a
}
function reset(){
 usedInputs.clear()
 beat=60/96; limit=48*beat;notes=[]
 function add(b,l,kind='tap',duration=0){
   const at=b*beat, len=duration?duration*beat:kind==='tap' ? .16 : .13
   const n={at,l,kind,len,end:at+len,state:0,long:duration>0}
   notes.push(n)
   return n
 }
 for(let i=0;i<16;i++)add(i,[0,1,0,1,1,0,1,0][i%8])
 for(let i=16;i<32;i+=4){
   const l=(i/4)%2
   add(i,l,'hold',1.5);add(i+2,1-l);add(i+3,l)
 }
 // Each final phrase has a handoff and two distinct strokes on the same lane.
 for(let i=32;i<48;i+=4){
   const l=(i/4)%2
   const previous=add(i,l,'out',1.5)
   add(i+1.5,1-l,'in',.65).previous=previous
   add(i+2.65,l,'first');add(i+3.3,l,'second')
 }
 if(pressureMode())initPressure()
 modeInfo.textContent=pressureMode()?'Sigue la línea blanca. Sube, mantén y baja la presión de cada pedal. Con el dedo o el ratón, arrastra sobre la barra. Con A y D, mantén para subir y suelta para bajar.':oldInfo
 if(endless())initEndless()
 level.previousElementSibling.textContent=endless()?'Infinito · 3 vidas':'Partida rápida · 30 s'
 document.querySelector('main aside .tag').textContent=endless()?'Project.D / ∞':'Project.D / 30 s'
 points=combo=maxCombo=count=total=0;judges=[0,0,0];fx=[];sparks=[];lastBeat=-5;t=-.52*beat;update()
}
function update(){
 $('score').textContent=String(points).padStart(6,'0');$('combo').textContent='×'+combo;$('acc').textContent=count?Math.round(total/count)+'%':'—';const record=endless()?infiniteBest():pressureMode()?pressureBest():personal;$('best').textContent=record;$('who').textContent=profile+' · '+record+' pts'
}
function tick(high){
 if(!audio||!sound)return
 let o=audio.createOscillator(),g=audio.createGain(),s=audio.currentTime;o.frequency.value=high?1350:860;g.gain.setValueAtTime(.08,s);g.gain.exponentialRampToValueAtTime(.0001,s+.065);o.connect(g).connect(audio.destination);o.start();o.stop(s+.07)
}
function begin(){
 armed=false;
 if(dlg.open)dlg.close();cal=null;reset();t=-4*beat;resume()
}
function resume(){
 try{audio??=new AudioContext();audio.resume()}catch{}
 mode='run';origin=now()-t;level.disabled=true;$('start').textContent='PAUSA Ⅱ';hadPad=connected
}
function pause(){
 if(mode!=='run')return;mode='pause';$('start').textContent='CONTINUAR ▸';level.disabled=false
}
function go(){if(mode==='run')pause();else if(mode==='pause')resume();else begin()}
$('start').onclick=go
level.onchange=()=>{level.blur();save('selectedModeV3',level.selectedIndex);ramps.fill(0);mode='idle';$('start').textContent='JUGAR ▸';reset()}
$('wide').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()
$('sound').onclick=()=>{sound=!sound;$('sound').textContent='♪ Sonido '+(sound?'ON':'OFF')}
window.onblur=()=>{pause();keys=[0,0];touch.clear();taps.clear()}
window.onkeyup=e=>{if(['KeyA','ArrowLeft'].includes(e.code))keys[0]=0;if(['KeyD','ArrowRight'].includes(e.code))keys[1]=0}
c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);touch.set(e.pointerId,{value:pointerValue(e),lane:+(e.offsetX>c.clientWidth/2),source:e.pointerType==='mouse'?'Ratón':e.pointerType==='pen'?'Lápiz':'Táctil'});taps.add(touch.get(e.pointerId))}
c.onpointermove=e=>{const p=touch.get(e.pointerId);if(p)p.value=pointerValue(e)}
c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>touch.delete(e.pointerId)
const windowIn=.18
function quality(error,perfect,limit){
 return clamp((limit-Math.abs(error))/(limit-perfect))
}
function judge(n,reason=''){
 const {entry=0,control=0,release=0}=n
 const grade=Math.round(n.long?30*entry+40*control+30*release:60*entry+40*release)
 const r=(reason||grade<55)?2:grade>=95?0:1
 n.result=r;n.state=2;count++;judges[r]++;total+=grade
 combo=r===2?0:combo+1;maxCombo=Math.max(combo,maxCombo)
 points+=grade+Math.min(combo,30)*2
 if(endless()){
   history.push(r);if(history.length>44)history.shift()
   metrics[0]+=entry;metrics[1]+=n.long?control:0;metrics[2]+=release;metrics[3]+=Number(n.long)
   if(r===2){lives--;impact=t;reason='CHOQUE'}
 }
 flash(n.l,reason||['PERFECTO','BIEN','FALLO'][r],r);update()
}
function releaseNote(n,timeout){
 const delta=t-n.end
 const windowOut=n.long ? .18 : .16
 // Allow short taps on digital devices. Long notes require continuous overlap.
 const held=Math.max(0,Math.min(t,n.end)-Math.max(n.start,n.at))
 n.control=n.long?clamp(held/Math.max(.1,n.len-.075)):1
 n.release=timeout?0:quality(n.long?delta:Math.max(0,delta),n.long ? .065 : .085,windowOut)
 n.lifted=timeout?null:t
 if(n.previous&&(!n.previous.release||n.previous.lifted==null||Math.abs(n.start-n.previous.lifted)>.18)){
   n.control=0
   judge(n,'SIN CAMBIO')
 }else judge(n,n.release===0?(delta<0?'MUY PRONTO':'MUY TARDE'):'')
}
function flash(l,msg,r){fx[l]={msg,r,at:t};if(r!==2)for(let i=0;i<14;i++)sparks.push({l,at:t,x:Math.random()*160-80,dx:Math.random()*140-70,dy:Math.random()*260+50})}
function play(edge){
 if(endless()){
   notes=notes.filter(n=>n.state!==2)
   extendRoad()
 }
 let b=Math.floor(t/beat);if(b>lastBeat){tick(b%4===0);lastBeat=b}
 for(const n of notes){
   if(endless()&&lives<=0)break
   if(n.state===2)continue
   if(n.kind==='charge'){
     if(t>=n.at-.18&&t<=n.end)edge[n.l]=false
     chargeStep(n);continue
   }
   if(n.state===1){
     if(!down[n.l])releaseNote(n,false)
     else if(t>n.end+(n.long ? .18 : .16))releaseNote(n,true)
     continue
   }
   const d=t-n.at
   if(d>windowIn)judge(n,'SIN PISAR')
   else if(edge[n.l]&&Math.abs(d)<=windowIn){
     edge[n.l]=false;n.start=t;n.state=1
     n.entry=quality(d,.065,windowIn)
   }
 }
 for(let l=0;l<2;l++)if(edge[l]&&t>=0&&t<limit-.35*beat){combo=0;flash(l,'FUERA',2);update()}
 if(endless()&&lives<=0){
   armed=false;held=0
   mode='idle';level.disabled=false;$('start').textContent='JUGAR ▸'
   results(points>infiniteBest());return
 }
 if(t>=limit){
 mode='idle';level.disabled=false;$('start').textContent='JUGAR ▸';let record=points>personal;update()
 results(record)
 }
}
function results(record){
 const input=[...usedInputs].join(' + ')||'Sin pulsaciones'
 const pressure=pressureMode()
 const accuracy=$('acc').textContent
 const breakdown=endless()?metrics.slice(0,3).map((v,i)=>i===1&&!metrics[3]?'—':Math.round(100*v/(i===1?metrics[3]:count))):['entry','control','release'].map(k=>{
   const group=k==='control'?notes.filter(n=>n.long):notes
   return Math.round(100*group.reduce((sum,n)=>sum+(n[k]||0),0)/group.length)
 })
 const detail=((pressure?'Subida ':'Entrada ')+breakdown[0]+'% · Control '+breakdown[1]+(pressure?'% · Bajada ':'% · Salida ')+breakdown[2]+'%').replace('—%','—')
 const marks=endless()?history:notes.map(n=>n.result)
 const caption=endless()?count+' notas · 3 choques'+(count>44?' · últimas 44':''):''
 const grid=Array.from({length:Math.ceil(marks.length/11)},(_,i)=>marks.slice(i*11,i*11+11).map(r=>['🟩','🟨','⬛'][r]).join('')).join('\n')
 const message='🏁 **Pedal Rush · '+level.value+' · '+points+' pts**\n'+accuracy+' de precisión · Combo máximo ×'+maxCombo+'\n'+detail+'\nInput · '+input+'\n'+(caption?caption+'\n':'')+grid+'\n🟩 '+judges[0]+' perfectas · 🟨 '+judges[1]+' bien · ⬛ '+judges[2]+(judges[2]===1?' fallo':' fallos')
 show(`<small class="hot">${record?'Nuevo récord':'Resultados'}</small>
 <h2>${points} PTS</h2>
 <p style="margin:10px 0">Precisión ${accuracy} · Combo máximo ×${maxCombo}</p>
 <div id="timing" style="font-size:13px;margin:6px 0 10px">${detail}</div>
 <div class="hot" id="inputResult">Input · ${input}</div>
 ${endless()?'<div style="font-size:13px;margin-top:8px;color:#c1c6ce">'+caption+'</div>':''}
 <div aria-hidden="true" style="display:grid;grid-template-columns:repeat(${pressure?10:11},1fr);gap:4px;margin:14px 0">${marks.map(r=>'<div style="height:14px;border-radius:3px;background:'+['#c2ff39','#ffce46','#40444c'][r]+'"></div>').join('')}</div>
 <div class="row" style="font-size:13px"><b class="hot">${judges[0]} perfectas</b><b style="color:#ffce46">${judges[1]} bien</b><b style="color:#b4bac4">${judges[2]} ${judges[2]===1?'fallo':'fallos'}</b></div>
 <p id="sync" style="font-size:13px;margin:12px 0 0"></p>
 <div id="posted" role="status" style="font-size:14px;margin-top:8px;color:#c2ff39"></div>
 <button class="full primary" id="share">${sdk?'COMPARTIR EN DISCORD':'COMPARTIR RESULTADO'}</button>
 <div id="feedback" role="status" style="font-size:14px;margin-top:8px"></div>
 <textarea readonly hidden id="manual" style="width:100%;height:130px;user-select:text" aria-label="Resultado para copiar"></textarea>
 <div class="row"><button id="copy" class="full">Copiar</button><button class="full" id="again">Repetir</button><button class="full" id="end">Volver</button></div>`)
 if(endless()){
   save(prefix+'endless',Math.max(infiniteBest(),points));update()
   $('sync').textContent='Infinito · Récord local '+infiniteBest()
 }else if(pressure){
   save(prefix+'pressureBest',Math.max(pressureBest(),points));update()
   $('sync').textContent='Presión · Récord local '+pressureBest()
 }else finish(points)
 const btn=$('share'),feedback=$('feedback'),manual=$('manual')
 if(postAccess&&autoToggle?.checked){
   const status=$('posted')
   status.textContent='Publicando en el canal…'
   post('/score',{access:postAccess,instance:sdk.instanceId,report:{
     mode:level.value,count,score:points,accuracy:parseInt(accuracy),combo:maxCombo,marks,inputs:[...usedInputs]
   }}).then(({updated})=>{
     status.textContent=updated?'Tarjeta del canal actualizada.':'Resultado publicado en el canal.'
     btn.textContent='COMPARTIR EN OTRO CHAT'
   }).catch(()=>{status.textContent='No se pudo publicar. Comprueba los permisos del bot o comparte manualmente.'})
 }
 function fallback(){
   manual.hidden=false;manual.value=message;manual.focus();manual.select()
   feedback.textContent='Copia el resultado y pégalo en el chat.'
 }
 $('copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(message);feedback.textContent='Copiado. Pégalo en el chat.'}catch{fallback()}
 }
 btn.onclick=async()=>{
   btn.disabled=true;feedback.textContent=''
   try{
     if(sdk){
       const result=await sdk.commands.shareLink({message})
       feedback.textContent=result.didSendMessage?'Resultado enviado.':result.didCopyLink?'Enlace copiado. Para copiar también los puntos, pulsa Copiar.':result.success?'Compartido.':'Envío cancelado.'
     }else if(navigator.share){
       await navigator.share({text:message,url:location.origin+'/'})
     }else await $('copy').onclick()
   }catch(e){if(e.name!=='AbortError')fallback()}
   finally{btn.disabled=false}
 }
 $('again').onclick=begin;$('end').onclick=()=>dlg.close()
}
function show(html){dlg.innerHTML=html;if(!dlg.open)dlg.showModal()}
dlg.onclose=()=>{cal=null;if(mode==='idle')reset()}
$('setup').onclick=()=>{
 pause();show('<small class="hot">Configuración</small><h2>PEDALES</h2><p>Conecta el simulador antes de abrir el juego. Pulsa un botón del volante y mueve los pedales. Después suelta ambos y deja el volante quieto.</p><div id="live"></div><p>Umbral de pulsación · <b id="pct">'+Math.round(threshold*100)+'%</b></p><input type="range" min="5" max="90" value="'+threshold*100+'" id="sens"><button id="cal" class="primary full">CALIBRAR</button><button class="full" id="clear">Usar teclado y táctil</button><button class="full" id="close">Cerrar</button>')
 $('sens').oninput=e=>{threshold=e.target.value/100;save('threshold',threshold);$('pct').textContent=e.target.value+'%'}
 $('clear').onclick=()=>{map=null;save('map',null);dlg.close()};$('close').onclick=()=>dlg.close()
 $('cal').onclick=()=>{cal={i:0,rest:pads(),data:[],max:0};step()}
}
function step(){
 show('<small class="hot">Calibración 0'+(cal.i+1)+' / 02</small><h2>'+(cal.i?'ACELERADOR':'FRENO')+'</h2><p>Pisa a fondo solo este pedal y vuelve a soltarlo. Mantén el volante quieto.</p><div id="info">Esperando movimiento…</div><div class="bar hot"><div id="travel"></div></div><button id="next" disabled class="full primary">'+(cal.i?'GUARDAR':'SIGUIENTE')+'</button><button class="full" id="abort">Cancelar</button>')
 $('abort').onclick=()=>dlg.close()
 $('next').onclick=()=>{cal.data.push(cal.pick);if(cal.i===0){cal.i++;cal.max=0;cal.pick=null;step()}else{map=cal.data;save('map',map);dlg.close();level.onchange()}}
}
function inputs(){
 let a=pads(),ks=Object.keys(a)
 if($('live')&&dlg.open){
 $('live').textContent=ks.length?[...new Set(ks.map(k=>k.split('|')[0]))].join('\n')+'\n'+ks.filter(k=>k.includes('|E')).map(k=>k.split('|')[1]+' '+a[k].toFixed(2)).join('  '):'Sin señal. En Windows comprueba joy.cpl y abre el archivo en Chrome o Edge. Si el navegador no detecta tu equipo, asigna los pedales a las teclas A y D con un mapeador.'
 $('cal').disabled=!ks.length
 }
 if(cal&&dlg.open){
 for(let k of ks){let r=cal.rest[k],d=a[k]-r;if(Math.abs(d)>cal.max){cal.max=Math.abs(d);cal.pick={k,r,d}}}
 if(cal.max>.18){
 let {k,r,d}=cal.pick,frac=Math.abs((a[k]-r)/d),same=cal.i&&k===cal.data[0].k&&d*cal.data[0].d>0
 $('travel').style.width=100*clamp(frac)+'%';$('info').textContent=same?'Mismo pedal. Cancela y repite.':k.split('|')[1]+' · '+(frac<.09?'Listo':'Suelta el pedal')
 $('next').disabled=same||!(frac<.09)
 }}
 connected=!!map&&map.every(m=>m.k in a)
 if(hadPad&&!connected&&mode==='run')pause()
 let status=connected?'● Pedales activos':map?'● Sin conexión':ks.length?'● Simulador detectado':'● Teclado / táctil'
 if($('status').textContent!==status){$('status').textContent=status;$('device').textContent=connected?map.map(m=>m.k.split('|')[1]).join(' / ')+(map[0].k===map[1].k?' · Eje combinado, sin dobles':' · Calibrados'):map?'Reconecta y activa el dispositivo o vuelve a calibrar.':ks.length?'Calibra el freno y el acelerador antes de jugar.':'Pulsa un botón del volante para conectar tus pedales.'}
 const instant=now(),dt=Math.min(.09,Math.max(0,instant-lastInput));lastInput=instant
 return values.map((_,l)=>{
 const m=map?.[l], pedal=connected?clamp((a[m.k]-m.r)/m.d):0
 const previous=activeSources[l], sources=new Set()
 if(keys[l])sources.add('Teclado')
 for(const pointer of taps)if(pointer.lane===l)sources.add(pointer.source)
 for(const pointer of touch.values())if(pointer.lane===l)sources.add(pointer.source)
 const digital=sources.size>0
 const controller=connected&&standardPads.has(m.k.slice(0,m.k.lastIndexOf('|')))?'Mando':'Pedales'
 if(pedal>=threshold*(previous.has(controller)?.65:1))sources.add(controller)
 let v=values[l]=Math.max(digital?1:0,pedal)
 if(pressureMode()){
   const key=sources.has('Teclado')
   ramps[l]=clamp(ramps[l]+dt*(key?1.18:-1.18))
   let drag=0
   for(const p of touch.values())if(p.lane===l)drag=Math.max(drag,p.value)
   if(pedal>.035)sources.add(controller)
   v=values[l]=Math.max(ramps[l],drag,pedal)
 }
 if(endless()){
   const block=charging(l)
   if(block){
     if(mode==='run')ramps[l]=clamp(ramps[l]+dt*(digital?1:-1)*3/block.len)
     v=values[l]=Math.max(ramps[l],pedal)
     if(pedal>.035)sources.add(controller)
   }else ramps[l]=0
 }
 const before=down[l]
 down[l]=v>=threshold*(before?.65:1)
 activeSources[l]=sources
 // Ignore menu actions, pedal starts and the countdown before the first note window.
 if(mode==='run'&&t>=-.18&&t<limit){
   for(const source of sources)if(!previous.has(source))usedInputs.add(source)
 }
 let p=Math.round(v*100)+'%';if($('v'+l).textContent!==p){$('v'+l).textContent=p;$('m'+l).style.width=p}
 return !before&&down[l]})
}
function rect(x,y,w,h,r,col,stroke=false){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(stroke){ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke()}else{ctx.fillStyle=col;ctx.fill()}}
function label(s,x,y,size,color,weight='bold'){ctx.font=weight+' '+size+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(s,x,y)}
function pedal(x,y,l){
 let v=values[l],w=l?54:92,h=l?100:75
 ctx.save();ctx.translate(x,y+v*9);ctx.scale(1,1-v*.19)
 rect(-14,-51,28,80,4,'#363940')
 rect(-w/2-3,-h/2-3,w+6,h+12,11,'#090a0d')
 let g=ctx.createLinearGradient(-w/2,-h/2,w/2,h/2)
 g.addColorStop(0,'#fff');g.addColorStop(.35,'#9b9fa6');g.addColorStop(.6,'#d7dbe0');g.addColorStop(1,'#646771')
 rect(-w/2,-h/2,w,h,8,down[l]&&!endless()?colors[l]:g)
 if(endless()&&v>0){ctx.save();ctx.clip();rect(-w/2,h/2-h*v,w,h*v,0,pressureColors[l]);ctx.restore()}
 for(let j=0;j<(l?6:4);j++)for(let i=0;i<(l?2:4);i++){
 let a=(i-(l?.5:1.5))*19,b=(j-(l?2.5:1.5))*15
 rect(a-5,b-4,10,10,5,'#ffffff88');rect(a-5,b-5,10,10,5,'#15171a')}
 ctx.restore()
}
function draw(){
 let w=c.clientWidth,h=c.clientHeight,d=Math.min(devicePixelRatio,2)
 if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 let s=Math.min(w/440,h/670),H=h/s,Y=H-191,top=74,speed=(Y-top)/([3.8,4.2,4.7][level.selectedIndex]*beat)
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);ctx.setTransform(s*d,0,0,s*d,(w-440*s)*d/2,0)
 if(pressureMode())return drawPressure(H)
 let phase=t<0?0:Math.min(2,Math.floor(t/(beat*16)))
 if(endless())drawLives()
 else{
 label(['01   /   TOCA Y SUELTA','02   /   MANTÉN Y SUELTA','03   /   CAMBIA + DOBLE'][phase],136,29,15,lime)
 label(Math.ceil(limit-Math.max(0,t))+' s',385,29,16,white)
 rect(12,49,416,4,2,'#363a40');rect(12,49,416*clamp(t/limit),4,2,lime)
 }
 for(let l=0;l<2;l++){
 let x=114+l*212,col=endless()?pressureColors[l]:colors[l]
 rect(x-102,top,204,Y-top+36,13,endless()?(l?'#101b2a':'#231519'):l?'#1a1d23':'#171c14');rect(x-102,top,204,Y-top+36,13,endless()?col+'70':l?'#343740':'#36412b',true)
 ctx.save();ctx.clip()
 for(let j=Math.floor(t/beat);j<t/beat+6;j++){let y=Y-(j*beat-t)*speed;rect(x-100,y,200,1,0,j%4===0?'#ffffff30':'#ffffff13')}
 if(down[l]){let g=ctx.createLinearGradient(x,Y-170,x,Y);g.addColorStop(0,col+'00');g.addColorStop(1,col+'55');rect(x-100,Y-170,200,200,0,g)}
 rect(x-90,Y-24,180,48,9,down[l]?col+'77':'#08090c');rect(x-90,Y-24,180,48,9,col,true)
 label(down[l]?'SUELTA':l?'D':'A',x,Y,18,col)
 const current=notes.find(n=>n.l===l&&n.state===1)
 const captions={tap:'TOCA',hold:'MANTÉN',first:'DOBLE  1/2',second:'DOBLE  2/2',out:'MANTÉN',in:'CAMBIA'}
 for(const n of notes){
   if(n.l!==l||n.state===2)continue
   const active=n.state===1, y=active?Y:Y-(n.at-t)*speed,end=Y-(n.end-t)*speed
   if(y<top-22||end>Y+50)continue
   if(n.kind==='charge'){drawCharge(n,x,y,col);continue}
   const accent='#ffca55'
   if(n.long&&end<y){
     rect(x-56,end,112,y-end,7,col+(active?'66':'26'))
     rect(x-56,end,112,4,2,accent)
     if(y-end>54){
       rect(x-58,end-11,116,22,6,accent)
       label(n.kind==='out'?(l?'← CAMBIA':'CAMBIA →'):'SUELTA',x,end,14,'#14110a','900')
     }
   }
   const lift=active&&(!n.long||t>=n.end-.09)
   const caption=lift?(n.kind==='out'?'CAMBIA':'SUELTA'):active?'MANTÉN':captions[n.kind]
   rect(x-84,y-17,168,39,8,'#0007');rect(x-84,y-19,168,38,8,lift?accent:col)
   label(caption,x,y,16,endless()&&!lift?white:'#101205','900 italic')
   if(active){
     rect(x-73,Y+12,146,4,2,'#0003')
     rect(x-73,Y+12,146*clamp((n.end-t)/n.len),4,2,'#11161b')
   }
 }
 ctx.restore()
 pedal(x,Y+109,l)
 label(l?'D   /   ACELERADOR':'A   /   FRENO',x,H-17,16,col,'900 italic')
 let f=fx[l];if(!current&&f&&t-f.at<.38){ctx.save();ctx.globalAlpha=clamp((.38-t+f.at)*6);label(f.msg,x,Y+46,17,f.r===2?'#ff775c':col,'900 italic');ctx.restore()}
 }
 sparks=sparks.filter(p=>t-p.at<.36);for(let p of sparks){let dt=t-p.at;rect(114+p.l*212+p.x+p.dx*dt,Y-dt*p.dy,3,7,1,colors[p.l])}
 if(mode==='pause'||mode==='run'&&t<-beat*.85){rect(4,top,432,Y-top+36,13,'#05060999');label(mode==='pause'?'PAUSA':Math.max(1,Math.min(3,Math.floor(-t/beat))),220,(Y+top)/2,mode==='pause'?65:105,white,'900 italic')
 label(endless()?'Toque corto en TOCA':'Pisa en el recuadro',220,(Y+top)/2+76,21,white)
 label(endless()?'Carga siguiendo la línea blanca':'Suelta en amarillo',220,(Y+top)/2+104,21,'#ffca55')
 }
}


let held=0,armed=false
function frame(){
 if(mode==='run')t=now()-origin
 const edge=inputs();taps.clear()
 if(mode==='run'){if(pressureMode())pressurePlay();else play(edge)}
 if(!down[1])armed=true
 if(armed&&mode!=='run'&&!(endless()&&dlg.open)&&connected&&(activeSources[1].has('Pedales')||activeSources[1].has('Mando'))&&values[1]>.6&&(!dlg.open||($('again')&&!$('share').disabled))){
  held ||=now()
  if(now()-held>=1){armed=false;held=0;go()}
 }else held=0
 $('hold').style.width=held?Math.min(100,(now()-held)*100)+'%':'0'
 draw();requestAnimationFrame(frame)
}
reset();draw()
$('start').disabled=true;$('setup').disabled=true;window.onkeydown=null
const onKey=e=>{
 if(dlg.open||e.repeat||e.target===level&&['ArrowLeft','ArrowRight'].includes(e.code))return
 if(e.code==='Space'){e.preventDefault();go()}
 if(['KeyA','ArrowLeft'].includes(e.code)){keys[0]=1;taps.add({lane:0,source:'Teclado'})}
 if(['KeyD','ArrowRight'].includes(e.code)){keys[1]=1;taps.add({lane:1,source:'Teclado'})}
}
Promise.race([connect(),new Promise((_,reject)=>setTimeout(reject,20000))]).catch(()=>{profile='Sin conexión · local';personal=load(prefix+'best',0)}).finally(()=>{
 $('who').textContent=profile+' · '+personal+' pts'
 $('start').disabled=false;$('setup').disabled=false;window.onkeydown=onKey;reset();frame()
})
