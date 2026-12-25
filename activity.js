import {DiscordSDK} from '@discord/embedded-app-sdk'
let sdk,session, personal=0, prefix='demo-',profile='Práctica local'
async function post(path,data){
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(!r.ok)throw Error('Discord')
 return r.json()
}
async function connect(){
 const {id}=await (await fetch('/config')).json()
 if(!id||!new URLSearchParams(location.search).has('frame_id')){
 personal=load(prefix+'best',0);return
 }
 sdk=new DiscordSDK(id)
 await sdk.ready()
 const {code}=await sdk.commands.authorize({client_id:id,response_type:'code',state:'',prompt:'none',scope:['identify']})
 const data=await post('/login',{code})
 const auth=await sdk.commands.authenticate({access_token:data.access_token})
 if(!auth)throw Error()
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
level.selectedIndex=0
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
 function add(b,l,len=0){notes.push({at:b*beat,l,len:len*beat,state:0})}
 for(let i=0;i<16;i++){add(i,[0,1,0,1,1,0,1,0][i%8]);}
 for(let i=16;i<32;i+=4){let l=(i/4)%2;add(i,l,1.55);add(i+2,1-l);add(i+3,l)}
 for(let i=32;i<48;i++)add(i,[1,0,1,1,0,1,0,0][i%8])
 points=combo=maxCombo=count=total=0;judges=[0,0,0];fx=[];sparks=[];lastBeat=-5;t=-.52*beat;update()
}
function update(){
 $('score').textContent=String(points).padStart(6,'0');$('combo').textContent='×'+combo;$('acc').textContent=count?Math.round(total/count)+'%':'—';$('best').textContent=personal;$('who').textContent=profile+' · '+personal+' pts'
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
level.onchange=()=>{save('level',level.selectedIndex);mode='idle';$('start').textContent='JUGAR ▸';reset()}
$('wide').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()
$('sound').onclick=()=>{sound=!sound;$('sound').textContent='♪ Ritmo '+(sound?'ON':'OFF')}
window.onblur=()=>{pause();keys=[0,0];touch.clear();taps.clear()}
window.onkeyup=e=>{if(['KeyA','ArrowLeft'].includes(e.code))keys[0]=0;if(['KeyD','ArrowRight'].includes(e.code))keys[1]=0}
c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);touch.set(e.pointerId,{lane:+(e.offsetX>c.clientWidth/2),source:e.pointerType==='mouse'?'Ratón':e.pointerType==='pen'?'Lápiz':'Táctil'});taps.add(touch.get(e.pointerId))}
c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>touch.delete(e.pointerId)
function judge(n,r){
 n.result=r;n.state=2;count++;judges[r]++;total+=[100,65,0][r];combo=r===2?0:combo+1;maxCombo=Math.max(combo,maxCombo);points+=r===2?0:(r?65:100)+Math.min(combo,30)*2
 flash(n.l,['PERFECTO','BIEN','FALLO'][r],r);update()
}
function flash(l,msg,r){fx[l]={msg,r,at:t};if(r!==2)for(let i=0;i<14;i++)sparks.push({l,at:t,x:Math.random()*160-80,dx:Math.random()*140-70,dy:Math.random()*260+50})}
function play(edge){
 let b=Math.floor(t/beat);if(b>lastBeat){tick(b%4===0);lastBeat=b}
 let win=[.18,.15,.105][level.selectedIndex]
 for(let n of notes){
 if(n.state===2)continue
 if(n.state===1){if(t>=n.at+n.len-.065)judge(n,n.grade);else if(!down[n.l])judge(n,2);continue}
 let d=t-n.at
 if(d>win)judge(n,2)
 else if(edge[n.l]&&Math.abs(d)<=win){edge[n.l]=false;n.grade=+(Math.abs(d)>win*.47);if(n.len){n.state=1;flash(n.l,'MANTÉN',0)}else judge(n,n.grade)}
 }
 for(let l=0;l<2;l++)if(edge[l]&&t>=0&&t<limit-.35*beat){combo=0;flash(l,'FUERA',2);update()}
 if(t>=limit){
 mode='idle';level.disabled=false;$('start').textContent='JUGAR ▸';let record=points>personal;update()
 results(record)
 }
}
function results(record){
 const input=[...usedInputs].join(' + ')||'Sin pulsaciones'
 const accuracy=$('acc').textContent
 const marks=notes.map(n=>n.result)
 const grid=Array.from({length:4},(_,i)=>marks.slice(i*11,i*11+11).map(r=>['🟩','🟨','⬛'][r]).join('')).join('\n')
 const message='🏁 **Pedal Rush · '+points+' pts**\n'+accuracy+' de precisión · Combo máximo ×'+maxCombo+'\nInput · '+input+'\n'+grid+'\n🟩 '+judges[0]+' perfectas · 🟨 '+judges[1]+' bien · ⬛ '+judges[2]+' fallos'
 show(`<small class="hot">${record?'Nuevo récord':'Resultados'}</small>
 <h2>${points} PTS</h2>
 <p style="margin:10px 0">Precisión ${accuracy} · Combo máximo ×${maxCombo}</p>
 <div class="hot" id="inputResult">Input · ${input}</div>
 <div aria-hidden="true" style="display:grid;grid-template-columns:repeat(11,1fr);gap:4px;margin:14px 0">${marks.map(r=>'<div style="height:14px;border-radius:3px;background:'+['#c2ff39','#ffce46','#40444c'][r]+'"></div>').join('')}</div>
 <div class="row" style="font-size:13px"><b class="hot">${judges[0]} perfectas</b><b style="color:#ffce46">${judges[1]} bien</b><b style="color:#b4bac4">${judges[2]} fallos</b></div>
 <p id="sync" style="font-size:13px;margin:12px 0 0"></p>
 <button class="full primary" id="share">${sdk?'COMPARTIR EN DISCORD':'COMPARTIR RESULTADO'}</button>
 <div id="feedback" role="status" style="font-size:14px;margin-top:8px"></div>
 <textarea readonly hidden id="manual" style="width:100%;height:130px;user-select:text" aria-label="Resultado para copiar"></textarea>
 <div class="row"><button id="copy" class="full">Copiar</button><button class="full" id="again">Repetir</button><button class="full" id="end">Volver</button></div>`)
 finish(points)
 const btn=$('share'),feedback=$('feedback'),manual=$('manual')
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
 return values.map((_,l)=>{
 const m=map?.[l], pedal=connected?clamp((a[m.k]-m.r)/m.d):0
 const previous=activeSources[l], sources=new Set()
 if(keys[l])sources.add('Teclado')
 for(const pointer of taps)if(pointer.lane===l)sources.add(pointer.source)
 for(const pointer of touch.values())if(pointer.lane===l)sources.add(pointer.source)
 const digital=sources.size>0
 const controller=connected&&standardPads.has(m.k.slice(0,m.k.lastIndexOf('|')))?'Mando':'Pedales'
 if(pedal>=threshold*(previous.has(controller)?.65:1))sources.add(controller)
 const v=values[l]=Math.max(digital?1:0,pedal)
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
 rect(-14,-63,28,90,4,'#363940')
 rect(-w/2-3,-h/2-3,w+6,h+12,11,'#090a0d')
 let g=ctx.createLinearGradient(-w/2,-h/2,w/2,h/2)
 g.addColorStop(0,'#fff');g.addColorStop(.35,'#9b9fa6');g.addColorStop(.6,'#d7dbe0');g.addColorStop(1,'#646771')
 rect(-w/2,-h/2,w,h,8,down[l]?colors[l]:g)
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
 let phase=t<0?0:Math.min(2,Math.floor(t/(beat*16)))
 label(['01   /   CALENTAMIENTO','02   /   NOTAS LARGAS','03   /   CAMBIOS RÁPIDOS'][phase],136,29,15,lime)
 label(Math.ceil(limit-Math.max(0,t))+' s',385,29,16,white)
 rect(12,49,416,4,2,'#363a40');rect(12,49,416*clamp(t/limit),4,2,lime)
 for(let l=0;l<2;l++){
 let x=114+l*212,col=colors[l]
 rect(x-102,top,204,Y-top+36,13,l?'#1a1d23':'#171c14');rect(x-102,top,204,Y-top+36,13,l?'#343740':'#36412b',true)
 ctx.save();ctx.clip()
 for(let j=Math.floor(t/beat);j<t/beat+6;j++){let y=Y-(j*beat-t)*speed;rect(x-100,y,200,1,0,j%4===0?'#ffffff30':'#ffffff13')}
 if(down[l]){let g=ctx.createLinearGradient(x,Y-170,x,Y);g.addColorStop(0,col+'00');g.addColorStop(1,col+'55');rect(x-100,Y-170,200,200,0,g)}
 rect(x-90,Y-24,180,48,9,down[l]?col+'77':'#08090c');rect(x-90,Y-24,180,48,9,col,true)
 label(l?'D':'A',x,Y,21,col)
 for(let n of notes){
 if(n.l!==l||n.state===2)continue
 let y=n.state===1?Y:Y-(n.at-t)*speed,end=Y-(n.at+n.len-t)*speed
 if(y<top-22||end>Y+50)continue
 if(n.len){rect(x-55,end,110,Math.max(0,y-end),9,col+'44');rect(x-55,end,110,6,3,col)}
 rect(x-84,y-17,168,39,8,'#0007');rect(x-84,y-19,168,38,8,col)
 label(n.len?'MANTÉN':l?'GAS':'FRENO',x,y+1,16,'#101205','900 italic')
 }
 ctx.restore()
 pedal(x,Y+109,l)
 label(l?'D   /   ACELERADOR':'A   /   FRENO',x,H-17,16,col,'900 italic')
 let f=fx[l];if(f&&t-f.at<.38){ctx.save();ctx.globalAlpha=clamp((.38-t+f.at)*6);label(f.msg,x,Y-58-(t-f.at)*75,23,f.r===2?'#ff775c':col,'900 italic');ctx.restore()}
 }
 sparks=sparks.filter(p=>t-p.at<.36);for(let p of sparks){let dt=t-p.at;rect(114+p.l*212+p.x+p.dx*dt,Y-dt*p.dy,3,7,1,colors[p.l])}
 if(mode==='pause'||mode==='run'&&t<-beat*.85){rect(4,top,432,Y-top+36,13,'#05060999');label(mode==='pause'?'PAUSA':Math.max(1,Math.min(3,Math.floor(-t/beat))),220,(Y+top)/2,mode==='pause'?65:105,white,'900 italic')}
}

let held=0,armed=false
function frame(){
 if(mode==='run')t=now()-origin
 const edge=inputs();taps.clear()
 if(mode==='run')play(edge)
 if(!down[1])armed=true
 if(armed&&mode!=='run'&&connected&&values[1]>.6&&(!dlg.open||($('again')&&!$('share').disabled))){
  held ||=now()
  if(now()-held>=1){armed=false;held=0;go()}
 }else held=0
 $('hold').style.width=held?Math.min(100,(now()-held)*100)+'%':'0'
 draw();requestAnimationFrame(frame)
}
reset();draw()
$('start').disabled=true;$('setup').disabled=true;window.onkeydown=null
const onKey=e=>{
 if(dlg.open||e.repeat)return
 if(e.code==='Space'){e.preventDefault();go()}
 if(['KeyA','ArrowLeft'].includes(e.code))keys[0]=1
 if(['KeyD','ArrowRight'].includes(e.code))keys[1]=1
}
Promise.race([connect(),new Promise((_,reject)=>setTimeout(reject,20000))]).catch(()=>{profile='Sin conexión · local';personal=load(prefix+'best',0)}).finally(()=>{
 $('who').textContent=profile+' · '+personal+' pts'
 $('start').disabled=false;$('setup').disabled=false;window.onkeydown=onKey;reset();frame()
})
