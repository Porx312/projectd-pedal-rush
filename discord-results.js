// Server only. Only an authenticated player in a live guild instance can post.
import { createHash } from 'node:crypto'
const {CLIENT_ID,DISCORD_BOT_TOKEN}=process.env
const modes=['Diario','Infinito','Ritmo','Presión']
const controls=['Pedales','Mando','Teclado','Ratón','Táctil','Lápiz']
const integer=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max
export function valid(r){
 if(!r||!modes.includes(r.mode)||!integer(r.count,1e6)||!r.count||
    !integer(r.score,r.count*(r.mode==='Diario'?500:160))||!integer(r.combo,r.count)||!integer(r.accuracy,100))return false
 if(r.mode==='Diario' && (r.score%25||r.combo>r.count-3))return false
 if(['Diario','Infinito'].includes(r.mode)?r.count<3:r.count!==(r.mode==='Presión'?10:44))return false
 return Array.isArray(r.inputs)&&r.inputs.length<=6&&r.inputs.every(i=>controls.includes(i))&&
   Array.isArray(r.marks)&&r.marks.length===Math.min(r.count,44)&&r.marks.every(i=>integer(i,2))
}
async function request(path,method='GET',body,bearer){
 const res=await fetch('https://discord.com/api/v10'+path,{
   method,headers:{Authorization:bearer?'Bearer '+bearer:'Bot '+DISCORD_BOT_TOKEN,
   'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)
 })
 if(!res.ok)throw Object.assign(Error('Discord request failed'),{status:res.status})
 return res.json()
}
export async function publish({report:r,instance,access},send){
 if(!DISCORD_BOT_TOKEN||!CLIENT_ID)return send(503)
 if(!valid(r)||typeof instance!=='string'||!/^[-_a-zA-Z0-9]{1,160}$/.test(instance)||
    typeof access!=='string'||!access||access.length>512)return send(400)
 try{
   const auth=await request('/oauth2/@me','GET',undefined,access)
   const user=auth.user
   if(auth.application?.id!==CLIENT_ID||!user?.id)return send(401)
   const active=await request('/applications/'+CLIENT_ID+'/activity-instances/'+instance)
   const channel=active.location?.channel_id
   if(active.application_id!==CLIENT_ID||active.instance_id!==instance||
     active.location?.kind!=='gc'||!active.location.guild_id||!active.users?.includes(user.id)||
     !/^\d{15,22}$/.test(channel))return send(403)
   const path='/channels/'+channel+'/messages'
   const now=Date.now(),date=ts=>new Date(ts).toISOString().slice(0,10)
   const day=r.mode==='Diario'?r.day:date(now)
   if(day!==date(now)&&day!==date(now-86400000))return send(400)
   const title='Pedal Rush · '+r.mode+' · '+day
   const recent=await request(path+'?limit=100')
   const prior=recent.find(m=>m.author.id===CLIENT_ID&&m.embeds?.[0]?.title===title)
   const ranking=new Map()
   const rows=prior?.embeds?.[0]?.fields?.[0]?.value||''
   for(const match of rows.matchAll(/<@(\d+)> · (\d+) pts/g))ranking.set(match[1],Number(match[2]))
   ranking.set(user.id,Math.max(r.score,ranking.get(user.id)||0))
   const top=[...ranking].sort((a,b)=>b[1]-a[1]).slice(0,5)
     .map(([id,score],i)=>(i===0?'👑':(i+1)+'.')+' <@'+id+'> · '+score+' pts').join('\n')
   const cells=r.marks.map(v=>(r.mode==='Diario'?['🟥','🟦','⬛']:['🟩','🟨','⬛'])[v])
   const lines=[]
   while(cells.length)lines.push(cells.splice(0,11).join(''))
   const embed={title,color:0xc2ff39,author:{name:user.global_name||user.username},
     description:'**'+r.score+' pts** · '+r.accuracy+'% de precisión · Combo ×'+r.combo+
       '\n'+(r.inputs.join(' + ')||'Sin pulsaciones')+' · '+r.count+' notas\n\n'+lines.join('\n')+(r.mode==='Diario'?'\n🟥 Freno · 🟦 Gas · ⬛ Choque':''),
     fields:[{name:'Top 5 del canal · UTC',value:top}],
     footer:{text:r.count>44?'Últimas 44 notas · Project.D':'Project.D · Pedal Rush'}}
   if(user.avatar)embed.author.icon_url='https://cdn.discordapp.com/avatars/'+user.id+'/'+user.avatar+'.png?size=128'
   const payload={embeds:[embed],allowed_mentions:{parse:[]}}
   if(prior)await request(path+'/'+prior.id,'PATCH',payload)
   else await request(path,'POST',{...payload,flags:4096,enforce_nonce:true,
     nonce:createHash('sha256').update(channel+title).digest('hex').slice(0,24)})
   return send(200,{updated:Boolean(prior)})
 }catch(err){
   return send([401,403,404,429].includes(err.status)?err.status:502)
 }
}
