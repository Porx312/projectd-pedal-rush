import {createPublicKey,verify,createHash} from 'node:crypto'
const {CLIENT_ID:id,DISCORD_BOT_TOKEN:token}=process.env
const url='https://projectd-pedal-rush.vercel.app/interactions'
const commands='/applications/'+id+'/commands'
export const playButton={type:1,components:[{type:2,style:1,label:'Play now!',custom_id:'pedal:play'}]}
let key
async function api(path,body){
 const res=await fetch('https://discord.com/api/v10'+path,{
  method:body?'PATCH':'GET',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(body?10500:1900)
 })
 const data=await res.json()
 if(!res.ok)throw Object.assign(Error('Discord API'),{status:res.status,code:data.code})
 return data
}
async function app(){
 const a=await api('/applications/@me')
 if(a.id!==id||!/^([a-f0-9]{64})$/i.test(a.verify_key))throw Error('Incorrect app')
 key=createPublicKey({key:Buffer.from('302a300506032b6570032100'+a.verify_key,'hex'),format:'der',type:'spki'})
 return a
}
// Temporary one-deployment migration, fixed app and destination only.
async function configure(send){
 let step='read'
 try{
  if(id!=='1586153920315658283'||process.env.VERCEL_ENV!=='production')return send(403)
  const a=await app()
  if(a.interactions_endpoint_url&&a.interactions_endpoint_url!==url)return send(409,{step:'existing endpoint'})
  const list=await api(commands)
  const entry=list.find(c=>c.type===4)
  if(!entry||list.length!==1)return send(409,{step:'commands',types:list.map(c=>c.type)})
  if(!a.interactions_endpoint_url){
   step='verify endpoint'
   await api('/applications/@me',{interactions_endpoint_url:url})
  }
  if((await app()).interactions_endpoint_url!==url)return send(409,{step:'not verified'})
  step='change entry'
  if(entry.handler!==1)await api(commands+'/'+entry.id,{handler:1})
  const current=await api(commands+'/'+entry.id)
  return send(200,{handler:current.handler,endpoint:true,type:current.type})
 }catch(e){return send(502,{step,status:e.status,code:e.code})}
}
export async function interactions(req,send){
 if(req.method!=='POST')return send(405)
 if(req.headers['x-pedal-setup']&&createHash('sha256').update(req.headers['x-pedal-setup']).digest('hex')==='4202d443f2653025cf302e8ac2b9a0b7ed88343b22bc73f58fa81a68f9b94541')return configure(send)
 const sig=req.headers['x-signature-ed25519'],ts=req.headers['x-signature-timestamp']
 if(!/^[a-f0-9]{128}$/i.test(sig)||!/^\d{10}$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300)return send(401)
 try{
  const chunks=[];let size=0
  for await(const chunk of req){
   size+=chunk.length
   if(size>1048576)return send(413)
   chunks.push(Buffer.from(chunk))
  }
  const raw=Buffer.concat(chunks)
  if(!key)await app()
  if(!verify(null,Buffer.concat([Buffer.from(ts),raw]),key,Buffer.from(sig,'hex')))return send(401)
  const event=JSON.parse(raw.toString())
  if(event.type===1)return send(200,{type:1})
  if(event.application_id!==id)return send(403)
  const play=event.type===3&&event.data?.component_type===2&&event.data?.custom_id==='pedal:play'
  if(play||(event.type===2&&event.data?.type===4))return send(200,{type:12})
  return send(400)
 }catch{return send(503)}
}
