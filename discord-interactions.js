import {createPublicKey,verify} from 'node:crypto'
const {CLIENT_ID:id,DISCORD_BOT_TOKEN:token}=process.env
const url='https://projectd-pedal-rush.vercel.app/interactions'
export const playButton={type:1,components:[{type:2,style:1,label:'Play now!',custom_id:'pedal:play'}]}
let key
async function api(path){
 const res=await fetch('https://discord.com/api/v10'+path,{
  headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},
  signal:AbortSignal.timeout(1900)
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
let checkedAt=0,enabled=false
export async function playReady(){
 if(Date.now()-checkedAt>60000){
  try{enabled=(await app()).interactions_endpoint_url===url;checkedAt=Date.now()}
  catch{return false}
 }
 return enabled
}
export async function interactions(req,send){
 if(req.method!=='POST')return send(405)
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
