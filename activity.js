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
   box.append(autoToggle,'Compartir mi récord diario en este canal')
   const main=document.querySelector('main')
   main.before(box)
 }
 session=data.key;profile=auth.user.username;prefix=auth.user.id+'-';personal=Math.max(data.best||0,load(prefix+'best',0))
}
const $=id=>document.getElementById(id),c=$('road'),ctx=c.getContext('2d'),dlg=$('modal'),lime='#c2ff39',white='#f6f8ff',colors=['#ff414e','#289cff'],clamp=x=>Math.max(0,Math.min(1,x)),now=()=>performance.now()/1000
function load(k,d){try{return JSON.parse(localStorage.getItem('pd2'+k))??d}catch{return d}}
function save(k,v){try{localStorage.setItem('pd2'+k,JSON.stringify(v))}catch{}}
let map=load('map',null),cal=null,sound=true,audio,mode='idle',connected=false,source='',held=0,armed=false
let day,seed,lives,history,points,combo,maxCombo,total,count,judges,stats,task,phase,elapsed,lastFrame,feedback
const touch=new Map(),values=[0,0],usedInputs=new Set(),standardPads=new Set()
const tactile=navigator.maxTouchPoints>0
const pct=v=>Math.round(v*100)+'%'
const today=()=>new Date().toISOString().slice(0,10)
const bestKey=()=>prefix+'analog1-'+day
const infiniteBest=()=>load(bestKey(),0)
const multiplier=()=>Math.min(5,1+Math.floor(combo/5))
const controlScores=()=>stats.map(([sum,n])=>n?Math.round(sum/n):null)
const formatScore=n=>n===null?'—':n+'%'
const icons={Pedales:'🏎️',Mando:'🎮','Táctil':'📱'}
function random(){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0
 return seed/4294967296
}
function enter(name){phase=name;elapsed=0}
function spawn(){
 const level=count+1,d=clamp(count/29)
 const pool=['HIT','HOLD','RELEASE']
 if(level>=4)pool.push('BUILD')
 if(level>=7)pool.push('SWITCH')
 const kind=level<=3?pool[count]:level===4?'BUILD':level===7?'SWITCH':pool[Math.floor(random()*pool.length)]
 const lane=kind==='SWITCH'?0:random()<.5?0:1
 // One-percent steps, with enough travel for a moving target.
 const roll=(low,high)=>(low+Math.floor(random()*(high-low+1)))/100
 const start=level===1?.50:kind==='BUILD'?roll(1,70):kind==='HIT'||kind==='HOLD'?roll(1,100):roll(30,100)
 const finish=kind==='BUILD'?roll(Math.round(start*100)+30,100):kind==='SWITCH'?roll(30,100):0
 const time=level===1?3.5:Math.max(.6,2-.066*(count-1))
 const margin=level===1?.20:Math.max(.04,Math.round(15-.53*(count-1))/100)
 const duration=kind==='HIT'?.1:kind==='HOLD'?2:(1.6+random()*1.25)*(1-.4*d)*(kind==='SWITCH'?1.65:1)
 task={level,kind,lane,start,time,duration,finish,margin,liftTime:level===1?1.5:.85,error:0,weight:0,out:0,lock:0}
 enter('aim')
}
function reset(){
 day=today();seed=Number(day.replaceAll('-',''))
 $('daily').textContent='RETO '+day.slice(8)+'/'+day.slice(5,7)
 usedInputs.clear();lives=3;history=[];stats=[[0,0],[0,0]]
 points=combo=maxCombo=count=total=0;judges=[0,0,0,0]
 spawn();update()
}
// SWITCH passes through neutral so a single combined pedal axis also works.
function target(){
 const {kind,start,lane,duration}=task
 const f=phase==='track'?clamp(elapsed/duration):0
 if(kind==='SWITCH'&&f>.5)return [1,task.finish*(2*f-1)]
 const v=kind==='SWITCH'?start*(1-2*f):kind==='BUILD'?start+(task.finish-start)*f:kind==='RELEASE'?start*(1-f):start
 return [lane,v]
}
function judge(miss){
 const score=miss?0:Math.round(100*clamp(1-.5*task.error/Math.max(.001,task.weight)))
 const r=miss?2:score>=95?0:score>=78?1:3
 count++;judges[r]++;total+=score
 points+=[100,75,0,50][r]*multiplier()
 combo=miss?0:combo+1;maxCombo=Math.max(combo,maxCombo)
 history.push(miss?2:task.lane);if(history.length>44)history.shift()
 for(let l=0;l<2;l++)if(l===task.lane||task.kind==='SWITCH'){
   stats[l][0]+=score;stats[l][1]++
 }
 if(miss)lives--
 feedback=['PERFECT','GREAT','CHOQUE','GOOD'][r]
 tick(!miss);update();enter('feedback')
 if(!lives){
  mode='idle';armed=false;held=0;$('start').textContent='JUGAR ▸'
  results(points>infiniteBest())
 }
}
// A low target still requires real pressure, even if its tolerance includes zero.
function onTarget(l,v){
 const needsPressure=phase==='aim'||task.kind==='HOLD'||task.kind==='BUILD'
 return (!needsPressure||values[l]>=.005)&&Math.max(Math.abs(values[l]-v),values[1-l])<=task.margin+1e-8
}
function play(dt){
 elapsed+=dt
 if(phase==='ready'){if(elapsed>=2)enter('aim');return}
 if(phase==='feedback'){if(elapsed>=.65)spawn();return}
 if(phase==='lift'){
   if(Math.max(...values)<=Math.min(.07,task.start/2)&&!Array.from(touch.values()).some(p=>p.value>=.005))judge(false)
   else if(elapsed>task.liftTime)judge(true)
   return
 }
 const [l,v]=target()
 const diff=Math.max(Math.abs(values[l]-v),values[1-l])
 const valid=onTarget(l,v)
 if(phase==='aim'){
   task.lock=valid?task.lock+dt:0
   if(task.kind==='HIT'&&task.lock>=.09){
     task.error=diff/task.margin;task.weight=1;enter('lift');tick(true)
   }else if(elapsed>=task.time){
     if(!valid)judge(true)
     else if(task.kind==='HIT'){task.error=diff/task.margin;task.weight=1;enter('lift')}
     else {enter('track');tick(true)}
   }
   return
 }
 task.out=valid?0:task.out+dt
 task.error+=dt*Math.min(2,diff/task.margin);task.weight+=dt
 if(task.out>=.30)return judge(true)
 if(elapsed>=task.duration){
   if(!valid)return
   enter('lift')
 }
}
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
function update(){
 $('score').textContent=String(points).padStart(6,'0');$('combo').textContent='×'+combo;$('acc').textContent=count?Math.round(total/count)+'%':'—';const record=infiniteBest();$('best').textContent=record;$('who').textContent=profile+' · '+record+' pts'
}
function tick(high){
 if(!audio||!sound)return
 let o=audio.createOscillator(),g=audio.createGain(),s=audio.currentTime;o.frequency.value=high?1350:860;g.gain.setValueAtTime(.08,s);g.gain.exponentialRampToValueAtTime(.0001,s+.065);o.connect(g).connect(audio.destination);o.start();o.stop(s+.07)
}
function begin(){
 if(!connected&&!tactile)return
 armed=false;held=0
 if(dlg.open)dlg.close()
 cal=null;reset();enter('ready');resume()
}
function resume(){
 try{audio??=new AudioContext();audio.resume()}catch{}
 mode='run';lastFrame=now();$('start').textContent='PAUSA Ⅱ'
}
function pause(){
 if(mode!=='run')return
 mode='pause';touch.clear();$('start').textContent='CONTINUAR ▸'
}
function go(){if(mode==='run')pause();else if(mode==='pause')resume();else begin()}
$('start').onclick=go
$('wide').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()
$('sound').onclick=()=>{sound=!sound;$('sound').textContent='♪ '+(sound?'ON':'OFF')}
window.onblur=()=>{pause();touch.clear()}
document.onvisibilitychange=()=>{if(document.hidden)window.onblur()}
function geometry(){
 const w=c.clientWidth,h=c.clientHeight,s=Math.min(w/440,h/670)||1,H=h/s
 return {w,h,s,H,top:136,base:H-(tactile?246:168)}
}
// Touch starts in a pedal well, never on a pressure gauge.
const travel=116
// Only the visual return is eased. Scoring receives zero on the release frame.
const returns=[null,null],shown=[0,0]
function displayPressure(l){
 const r=returns[l]
 if(!r)return values[l]
 const remaining=clamp(1-(now()-r.at)/.14)
 if(!remaining)returns[l]=null
 return Math.max(values[l],r.from*remaining*remaining)
}
function moveFinger(e){
 const p=touch.get(e.pointerId)
 if(!p||e.pointerType!=='touch')return
 const {s}=geometry()
 p.value=clamp((p.start-e.offsetY/s)/p.distance)
}
c.onpointerdown=e=>{
 if(!tactile||e.pointerType!=='touch')return
 const {s,w,base}=geometry(),lane=Number(e.offsetX>w/2)
 const x=(e.offsetX-w/2)/s+220,y=e.offsetY/s
 if(Math.abs(x-(114+212*lane))>101||y<base+42||y>base+220)return
 if([...touch.values()].some(p=>p.lane===lane))return
 returns[lane]=null
 c.setPointerCapture(e.pointerId)
 touch.set(e.pointerId,{lane,value:0,start:y,distance:Math.min(travel,Math.max(64,y-base-42))})
}
c.onpointermove=moveFinger
c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>{
 const p=touch.get(e.pointerId)
 if(!p)return
 returns[p.lane]={at:now(),from:p.value}
 touch.delete(e.pointerId)
}
$('help').onclick=()=>{
 pause()
 show(`<small class="hot">RETO DIARIO · UTC</small><h2>PEDAL RUSH</h2>
 <p>Alinea el borde de color con la línea blanca antes de que termine la cuenta. La franja verde indica que estás dentro.</p>
 <p>Usa pedales calibrados, gatillos LT / RT o desliza hacia arriba desde el pedal metálico. Baja el dedo para reducir la presión. Levanta el dedo para volver al 0 %.</p>
 <p><b>HIT</b> · Alcanza la presión y suelta al aviso.<br><b>HOLD</b> · Mantén la presión 2 s.<br><b>RELEASE</b> · Sigue la bajada.<br><b>BUILD</b> · Sigue la subida.<br><b>SWITCH</b> · Baja el freno a cero y sube el gas.</p>
 <p>Tienes 0,3 s para corregir durante el seguimiento. Suelta ambos controles al final. Tres choques terminan la partida.</p>
 <p>Perfect +100 · Great +75 · Good +50. Cada 5 aciertos seguidos subes un multiplicador hasta ×5.</p>
 <p>Récord local de hoy · ${infiniteBest()} pts</p><button class="full primary" id="close">Entendido</button>`)
 $('close').onclick=()=>dlg.close()
}
function results(record){
 const input=[...usedInputs].map(i=>icons[i]+' '+i).join(' + ')||'Sin pulsaciones'
 const accuracy=$('acc').textContent, marks=history
 const caption='Nivel '+count+' · 3 choques'+(count>44?' · últimos 44 objetivos':'')
 const [brake,gas]=controlScores()
 const detail='Freno '+formatScore(brake)+' · Gas '+formatScore(gas)+' · '+judges[0]+' Perfect · '+judges[1]+' Great · '+judges[3]+' Good'
 const grid=Array.from({length:Math.ceil(marks.length/11)},(_,i)=>marks.slice(i*11,i*11+11).map(r=>['🟥','🟦','⬛'][r]).join('')).join('\n')
 const message='🏁 **Pedal Rush · '+day+' · '+points+' pts**\n'+accuracy+' de precisión · Combo máximo ×'+maxCombo+'\n'+detail+'\nInput · '+input+'\n'+caption+'\n'+grid+'\n🟥 Freno · 🟦 Gas · ⬛ Choque'
 show(`<small class="hot">${record?'Nuevo récord':'Resultados'}</small>
 <h2>${points} PTS</h2>
 <p style="margin:10px 0">Precisión ${accuracy} · Combo máximo ×${maxCombo}</p>
 <div id="timing" style="font-size:13px;margin:6px 0 10px">${detail}</div>
 <div class="hot" id="inputResult">Input · ${input}</div>

 <p>${caption}</p><div style="display:grid;grid-template-columns:repeat(11,1fr);gap:4px">${marks.map(r=>'<div style="height:16px;border-radius:3px;background:'+['#ff414e','#289cff','#414754'][r]+'"></div>').join('')}</div>
 <p>🟥 Freno · 🟦 Gas · ◼ Choque</p>
 <p id="sync" style="font-size:13px;margin:12px 0 0"></p>
 <div id="posted" role="status" style="font-size:14px;margin-top:8px;color:#c2ff39"></div>
 <button class="full primary" id="share">${sdk?'COMPARTIR EN DISCORD':'COMPARTIR RESULTADO'}</button>
 <div id="feedback" role="status" style="font-size:14px;margin-top:8px"></div>
 <textarea readonly hidden id="manual" style="width:100%;height:130px;user-select:text" aria-label="Resultado para copiar"></textarea>
 <div class="row"><button id="copy" class="full">Copiar</button><button class="full" id="again">Repetir</button><button class="full" id="end">Volver</button></div>`)

 save(bestKey(),Math.max(infiniteBest(),points));update()
 $('sync').textContent='Récord del día · '+infiniteBest()+' pts'
 const btn=$('share'),feedback=$('feedback'),manual=$('manual')
 if(postAccess&&autoToggle?.checked&&usedInputs.size){
   const status=$('posted')
   const published=prefix+'posted-'+sdk.channelId+'-'+day,score=points
   const cardKey='rush-card-'+sdk.channelId+'-'+day
   if(sdk.channelId&&score<=load(published,-1)){
     status.textContent='Tu récord del canal se mantiene.'
   }else{
   status.textContent='Comprobando el récord del canal…'
   post('/score',{cardId:load(cardKey,null),access:postAccess,instance:sdk.instanceId,report:{
     mode:"Control",brake,gas,day,count,score:points,accuracy:parseInt(accuracy),combo:maxCombo,marks,inputs:[...usedInputs]
   }}).then(({updated,skipped,cardId,best})=>{
     if(sdk.channelId){
       save(published,Math.max(load(published,-1),best??score))
       if(cardId)save(cardKey,cardId)
     }
     if(skipped){status.textContent='Tu récord del canal se mantiene.';return}
     status.textContent=updated?'Tarjeta del canal actualizada.':'Resultado publicado en el canal.'
     btn.textContent='COMPARTIR EN OTRO CHAT'
   }).catch(()=>{status.textContent='No se pudo publicar. Comprueba los permisos del bot o comparte manualmente.'})
   }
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
 pause();show('<small class="hot">Configuración</small><h2>PEDALES</h2><p>Conecta el simulador antes de abrir el juego. Pulsa un botón del volante y mueve los pedales. Después suelta ambos y deja el volante quieto.</p><div id="live"></div><button id="cal" class="primary full">CALIBRAR</button><button class="full" id="clear">Borrar calibración</button><button class="full" id="close">Cerrar</button>')
 $('clear').onclick=()=>{map=null;save('map',null);dlg.close()};$('close').onclick=()=>dlg.close()
 $('cal').onclick=()=>{cal={i:0,rest:pads(),data:[],max:0};step()}
}
function step(){
 show('<small class="hot">Calibración 0'+(cal.i+1)+' / 02</small><h2>'+(cal.i?'ACELERADOR':'FRENO')+'</h2><p>Pisa a fondo solo este pedal y vuelve a soltarlo. Mantén el volante quieto.</p><div id="info">Esperando movimiento…</div><div class="bar hot"><div id="travel"></div></div><button id="next" disabled class="full primary">'+(cal.i?'GUARDAR':'SIGUIENTE')+'</button><button class="full" id="abort">Cancelar</button>')
 $('abort').onclick=()=>dlg.close()
 $('next').onclick=()=>{cal.data.push(cal.pick);if(cal.i===0){cal.i++;cal.max=0;cal.pick=null;step()}else{map=cal.data;save('map',map);dlg.close();if(mode==="idle")reset()}}
}
function inputs(){
 let a=pads(),ks=Object.keys(a)
 if($('live')&&dlg.open){
 $('live').textContent=ks.length?[...new Set(ks.map(k=>k.split('|')[0]))].join('\n')+'\n'+ks.filter(k=>k.includes('|E')).map(k=>k.split('|')[1]+' '+a[k].toFixed(2)).join('  '):'Sin señal. En Windows comprueba joy.cpl y abre el archivo en Chrome o Edge.'
 $('cal').disabled=!ks.length
 }
 if(cal&&dlg.open){
 for(let k of ks){let r=cal.rest[k],d=a[k]-r;if(Math.abs(d)>cal.max){cal.max=Math.abs(d);cal.pick={k,r,d}}}
 if(cal.max>.18){
 let {k,r,d}=cal.pick,frac=Math.abs((a[k]-r)/d),same=cal.i&&k===cal.data[0].k&&d*cal.data[0].d>0
 $('travel').style.width=100*clamp(frac)+'%';$('info').textContent=same?'Mismo pedal. Cancela y repite.':k.split('|')[1]+' · '+(frac<.09?'Listo':'Suelta el pedal')
 $('next').disabled=same||!(frac<.09)
 }}
 const id=[...standardPads].find(id=>id+'|B6' in a&&id+'|B7' in a)
 const calibrated=map?.every(m=>m.k in a)
 const binding=calibrated?map:id?[6,7].map(i=>({k:id+'|B'+i,r:0,d:1})):null
 const next=binding?binding.map(m=>m.k).join(','):''
 if(source&&source!==next&&mode==='run')pause()
 source=next;connected=!!binding
 const name=binding&&standardPads.has(binding[0].k.split('|')[0])?'Mando':'Pedales'
 const status=connected?'● '+name+' · conectado':tactile?'● Control táctil':ks.length?'● Calibración pendiente':'● Sin conexión'
 if($('status').textContent!==status){
   $('status').textContent=status
   $('device').textContent=connected?(calibrated?'Calibración activa':'LT para frenar · RT para acelerar'):tactile?'Desliza desde el pedal. Levanta el dedo para soltar.':ks.length?'Calibra ambos pedales para empezar.':'Conecta tus pedales o pulsa un botón del mando.'
 }
 $('start').disabled=!connected&&!tactile
 if($('again'))$('again').disabled=$('start').disabled
 for(let l=0;l<2;l++){
   const m=binding?.[l],analog=m?clamp((a[m.k]-m.r)/m.d):0
   let finger=0
   for(const p of touch.values())if(p.lane===l)finger=p.value
   values[l]=Math.max(analog,finger)
   if(mode==='run'&&phase!=='ready'&&phase!=='feedback'){
     if(analog>.04||analog>=.005&&task.start<=.04&&l===task.lane)usedInputs.add(name)
     if(finger>=.005)usedInputs.add('Táctil')
   }
   shown[l]=displayPressure(l)
   const p=pct(shown[l])
   if($('v'+l).textContent!==p){$('v'+l).textContent=p;$('m'+l).style.width=p}
 }
}
function rect(x,y,w,h,r,col,stroke=false){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(stroke){ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke()}else{ctx.fillStyle=col;ctx.fill()}}
function label(s,x,y,size,color,weight='bold'){ctx.font=weight+' '+size+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(s,x,y)}
function pedal(x,y,l){
 let v=shown[l],w=l?54:92,h=l?100:75
 ctx.save();ctx.translate(x,y+v*9);ctx.scale(1,1-v*.19)
 rect(-14,-51,28,80,4,'#363940')
 rect(-w/2-3,-h/2-3,w+6,h+12,11,'#090a0d')
 let g=ctx.createLinearGradient(-w/2,-h/2,w/2,h/2)
 g.addColorStop(0,'#fff');g.addColorStop(.35,'#9b9fa6');g.addColorStop(.6,'#d7dbe0');g.addColorStop(1,'#646771')
 rect(-w/2,-h/2,w,h,8,g)
 if(v>0){ctx.save();ctx.clip();rect(-w/2,h/2-h*v,w,h*v,0,colors[l]);ctx.restore()}
 for(let j=0;j<(l?6:4);j++)for(let i=0;i<(l?2:4);i++){
 let a=(i-(l?.5:1.5))*19,b=(j-(l?2.5:1.5))*15
 rect(a-5,b-4,10,10,5,'#ffffff88');rect(a-5,b-5,10,10,5,'#15171a')}
 ctx.restore()
}
function draw(){
 const {w,h,s,H,top,base}=geometry(),d=Math.min(devicePixelRatio,2)
 if(!w||!h)return
 if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);ctx.setTransform(s*d,0,0,s*d,(w-440*s)*d/2,0)
 label('♥ '.repeat(lives).trim(),67,27,26,'#ff485a')
 label('×'+multiplier(),220,25,26,lime,'900 italic')
 label('NIVEL '+task.level,365,26,16,white)
 for(let i=0;i<5;i++)rect(157+i*26,47,22,5,2,combo>=20||i<combo%5?lime:'#373c48')
 const [lane,v]=target(),range=base-top
 const active=mode==='run'&&(phase==='aim'||phase==='track')
 const inside=onTarget(lane,v)
 const accent=inside?lime:task.out?'#ffbf57':white
 const time={aim:task.time,track:task.duration,lift:task.liftTime,ready:2}[phase]
 let title,sub='',color=white
 if(mode==='idle'){
   title=connected||tactile?'ALINEA LA PRESIÓN':'CONECTA TU EQUIPO'
   sub=connected?'Prueba los pedales antes de jugar':tactile?'Desliza desde el pedal hacia arriba':"Conecta pedales o mando y pulsa un botón"
 }else if(mode==='pause'){title='PAUSA';sub=connected||tactile?'Pulsa continuar':'Vuelve a conectar el dispositivo'}
 else if(phase==='ready'){title='PREPÁRATE  ·  '+Math.ceil(2-elapsed);sub='Suelta ambos pedales'}
 else if(phase==='feedback'){title=feedback;color=feedback==='CHOQUE'?colors[0]:lime;sub=feedback==='CHOQUE'?'−1 VIDA':'Siguiente objetivo'}
 else if(phase==='lift'){title='SUELTA  ↓';color=lime;sub='Vuelve al 0 %'}
 else{
   const action=phase==='aim'?'ALINEA':task.kind==='HOLD'?'MANTÉN':task.kind==='BUILD'||lane===1&&task.kind==='SWITCH'?'SUBE ↑':'BAJA ↓'
   title=task.kind+'   /   '+action+'   '+pct(v)
   sub=(lane?'ACELERADOR':'FRENO')+'    ·    '+Math.max(0,time-elapsed).toFixed(1)+' s    ·    ±'+pct(task.margin)
   color=accent
 }
 label(title,220,79,23,color,'900 italic')
 label(sub,220,105,15,'#c7cfdf')
 rect(14,120,412,4,2,'#303847')
 if(mode==='run'&&time)rect(14,120,412*clamp(1-elapsed/time),4,2,task.out?'#ffb239':lime)
 for(let l=0;l<2;l++){
   const x=114+l*212,col=colors[l],y=base-range*shown[l]
   const goal=active&&l===lane
   rect(x-102,top,204,range,13,l?'#101b2a':'#231519')
   ctx.save();ctx.clip()
   const g=ctx.createLinearGradient(x,y,x,base+1)
   g.addColorStop(0,col);g.addColorStop(1,col+'42')
   rect(x-102,y,204,base-y,0,g)
   for(let j=1;j<10;j++){
     const yy=base-range*j/10
     rect(x-100,yy,200,1,0,j===5?'#ffffff50':'#ffffff21')
     if(j%2===0)label(j*10,x-81,yy-9,12,'#ffffffaa')
   }
   if(goal){
     const center=base-range*v,band=task.margin*range
     rect(x-102,center-band,204,2*band,0,accent+'39')
     rect(x-102,center-2,204,4,0,white)
     rect(x+32,Math.max(top+3,Math.min(base-31,center-14)),64,28,6,accent)
     label(pct(v),x+64,Math.max(top+17,Math.min(base-17,center)),16,'#0c1016','900')
   }
   if(shown[l]>.005){
     rect(x-102,y-3,goal?134:204,6,0,'#0006')
     rect(x-102,y-2,goal?134:204,4,0,col)
   }
   ctx.restore()
   rect(x-102,top,204,range,13,goal?accent:col+'80',true)
   label(pct(shown[l]),x,base+21,24,white,'900 italic')
   if(tactile){
     const amount=shown[l]
     rect(x-101,base+42,202,178,15,'#181d26')
     rect(x-101,base+42,202,178,15,col+(amount>.01?'bb':'48'),true)
     for(const side of [-1,1]){
       const rail=x+side*72
       rect(rail-2,base+66,4,126,2,'#343c49')
       rect(rail-2,base+192-126*amount,4,126*amount,2,col)
       rect(rail-6,base+189-126*amount,12,6,3,col)
     }
     if(amount<.1)for(let k=0;k<2;k++){
       const ay=base+64+k*13
       ctx.beginPath();ctx.moveTo(x-12,ay+7);ctx.lineTo(x,ay);ctx.lineTo(x+12,ay+7)
       ctx.lineWidth=4;ctx.strokeStyle=k?col:col+'80';ctx.stroke()
     }
     pedal(x,base+159-77*amount,l)
   }else pedal(x,base+91,l)
   label(l?'ACELERADOR':'FRENO',x,H-15,16,col,'900 italic')
 }
}
function frame(){
 const instant=now(),dt=instant-lastFrame;lastFrame=instant
 if(mode==='idle'&&!dlg.open&&day!==today())reset()
 inputs()
 if(mode==='run'){
   if(dt>.5)pause()
   else play(Math.max(0,dt))
 }
 if(values[1]<.1)armed=true
 if(armed&&mode==='idle'&&!dlg.open&&connected&&!touch.size&&values[1]>.8){
   held ||=instant
   if(instant-held>=1)begin()
 }else held=0
 $('hold').style.width=held?Math.min(100,(instant-held)*100)+'%':'0'
 draw();requestAnimationFrame(frame)
}
for(let l=0;l<2;l++)$('m'+l).style.background=colors[l]
reset();draw()
$('start').disabled=true;$('setup').disabled=true
Promise.race([connect(),new Promise((_,reject)=>setTimeout(reject,20000))]).catch(()=>{profile='Sin conexión · local'}).finally(()=>{
 $('setup').disabled=false;reset();frame()
})
