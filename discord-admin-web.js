import {randomBytes, createHash, createCipheriv, createDecipheriv, timingSafeEqual} from 'node:crypto'
import {launchAdmin} from './discord-admin.js'

const {CLIENT_ID, CLIENT_SECRET} = process.env
const origin='https://projectd-pedal-rush.vercel.app'
const callback=origin+'/admin/callback'
const stateName='__Secure-pdr-state', sessionName='__Secure-pdr-admin'
const maxAge=15*60

function cookies(req){
 const result=Object.create(null)
 for(const segment of (req.headers.cookie||'').split(';')){
  const index=segment.indexOf('=')
  if(index>0)result[segment.slice(0,index).trim()]=segment.slice(index+1).trim()
 }
 return result
}
function cookie(name,value,age){
 return name+'='+value+'; Path=/admin; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax'
}
function equal(a,b){
 return typeof a==='string'&&typeof b==='string'&&a.length===64&&b.length===64&&
 /^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
}
function key(){return createHash('sha256').update('pedal-rush-admin-cookie-v1\0'+CLIENT_SECRET).digest()}
function seal(access){
 const nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key(),nonce)
 const data=Buffer.concat([cipher.update(JSON.stringify({access,exp:Date.now()+maxAge*1000}),'utf8'),cipher.final()])
 return Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64url')
}
function unseal(value){
 try{
  if(typeof value!=='string'||value.length>2400||!/^[a-zA-Z0-9_-]+$/.test(value))return null
  const buffer=Buffer.from(value,'base64url')
  if(buffer.length<30)return null
  const decipher=createDecipheriv('aes-256-gcm',key(),buffer.subarray(0,12))
  decipher.setAuthTag(buffer.subarray(12,28))
  const {access,exp}=JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)),decipher.final()]).toString())
  return exp>Date.now()&&typeof access==='string'&&access.length>0&&access.length<=1024?access:null
 }catch{return null}
}
const statusText={
 ready:'The default Discord launch handler is registered. Activate the custom handler to manage game invitations.',
 active:'Custom launch is enabled. Reopen Pedal Rush in Discord to test it.',
 command_missing:'Discord did not provide a unique Activity launch command. Enable Activities in the Developer Portal, map / to projectd-pedal-rush.vercel.app, then refresh.',
 activity_disabled:'Activities are not enabled yet. In the Developer Portal add the URL mapping / → projectd-pedal-rush.vercel.app and turn on Activities.',
 contexts_required:'Launch is not available for both server install and user install. Enable it for guilds, DMs, and private channels.',
 install_required:'Pedal Rush must support Guild Install and User Install, both with applications.commands.',
 guild_bot_required:'Guild Install is missing the bot scope or the channel permissions needed to post scores. User Install stays on applications.commands. Reinstall the app in each server after this change.',
 endpoint_required:'Set the Interactions Endpoint URL to https://projectd-pedal-rush.vercel.app/interactions in the Discord Developer Portal.',
 unknown_handler:'Discord returned an unexpected launch handler. No setting was changed.',
 not_owner:'Sign in with the Discord account that owns this application, not just the server administrator.',
 owner_unavailable:'Discord did not return verifiable application ownership. No setting can be changed.',
 invalid_session:'Your Discord session expired or could not be verified. Sign in again.',
 not_configured:'The bot configuration on the server is incomplete.',
 unavailable:'The Discord API could not be reached. Try again.',
 unverified:'The update could not be verified. Refresh to check the actual setting.'
}
const signedStates=['ready','active','endpoint_required','command_missing','unknown_handler','activity_disabled','contexts_required','install_required','guild_bot_required','unverified']
function page(res,state,status=200){
 const nonce=randomBytes(18).toString('base64')
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
 res.setHeader('Content-Type','text/html; charset=utf-8')
 const signedIn=signedStates.includes(state)
 const message=signedIn?statusText[state]:({
  login:'Sign in with Discord to verify that you own Pedal Rush. No bot token is required.',
  denied:'Discord authorization was not completed. Try signing in again.',
  expired:'The login request expired. Start a new sign-in.',
  login_failed:'Discord could not complete sign-in. Verify the redirect URL in the Developer Portal.'
 })[state]||statusText.unavailable
 const action=state==='ready'?'<button id="activate" data-op="activate">Activate custom launch</button>'
  :state==='contexts_required'?'<button id="activate" data-op="repair">Enable Launch in servers and your account</button>'
  :state==='install_required'||state==='guild_bot_required'?'<button id="activate" data-op="install">Apply Guild and User install settings</button>'
  :''
 const signin=signedIn?'<a href="/admin/logout">Sign out</a>':'<a class="button" href="/admin/login">Sign in with Discord</a>'
 const script=action?'<script nonce="'+nonce+'">let pending=false;const b=document.getElementById("activate"),s=document.getElementById("status"),op=b.dataset.op,idle=b.textContent;b.onclick=async()=>{if(!pending){pending=true;b.textContent="Confirm";s.textContent="Confirm this change for Pedal Rush.";return;}b.disabled=true;b.textContent="Saving…";try{const r=await fetch("/admin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation:op})});const d=await r.json();if(r.ok&&d.state&&d.state!=="unverified"){location.reload();return;}s.textContent="The change could not be verified. Refresh to check the setting."; }catch{s.textContent="Connection error. Refresh to check the setting.";}b.textContent=idle;b.disabled=false;pending=false;};</script>':''
 return res.status(status).end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pedal Rush · Launch settings</title><style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;background:#0b0d12;color:#f5f7fb;font:15px Arial,sans-serif;display:grid;place-items:center;padding:24px}main{width:min(440px,100%);background:#141820;border:1px solid #393f49;border-radius:20px;padding:24px}small{color:#c2ff39;font-weight:bold;letter-spacing:1px}h1{font-size:30px;font-style:italic;letter-spacing:-1px;margin:12px 0 20px}p{color:#bdc6d6;line-height:1.55;overflow-wrap:anywhere}button,.button{display:block;width:100%;border:0;border-radius:10px;background:#c2ff39;color:#11170a;padding:15px;text-align:center;font:bold 16px Arial;cursor:pointer;text-decoration:none;margin:18px 0}button:disabled{opacity:.6}a{color:#bdc6d6;display:block;margin-top:16px}</style><main><small>PROJECT.D · PEDAL RUSH</small><h1>Launch settings</h1><p id="status">'+message+'</p>'+action+signin+'</main>'+script+'</html>')
}
function redirect(res,url){res.setHeader('Location',url);return res.status(302).end()}
async function check(access,operation='status'){
 return launchAdmin({access,operation},(status,data={})=>({status,state:data.state||'unavailable'}))
}

export async function adminWeb(req,res,action){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 if(!CLIENT_ID||!CLIENT_SECRET)return page(res,'not_configured',503)
 const values=cookies(req)
 if(action==='admin-login'&&req.method==='GET'){
  const state=randomBytes(32).toString('hex')
  res.setHeader('Set-Cookie',cookie(stateName,state,600))
  const query=new URLSearchParams({client_id:CLIENT_ID,response_type:'code',redirect_uri:callback,scope:'identify',state})
  return redirect(res,'https://discord.com/oauth2/authorize?'+query)
 }
 if(action==='admin-logout'&&req.method==='GET'){
  res.setHeader('Set-Cookie',[cookie(sessionName,'',0),cookie(stateName,'',0)])
  return redirect(res,'/admin')
 }
 if(action==='admin-callback'&&req.method==='GET'){
  res.setHeader('Set-Cookie',cookie(stateName,'',0))
  const {code,state,error}=req.query
  if(!equal(state,values[stateName]))return page(res,'expired',400)
  if(error)return page(res,'denied',400)
  if(typeof code!=='string'||!code||code.length>1024)return page(res,'expired',400)
  try{
   const grant=await fetch('https://discord.com/api/v10/oauth2/token',{
    method:'POST',body:new URLSearchParams({client_id:CLIENT_ID,client_secret:CLIENT_SECRET,
     grant_type:'authorization_code',code,redirect_uri:callback}),signal:AbortSignal.timeout(7000)
   })
   if(!grant.ok)return page(res,'login_failed',401)
   const {access_token:access}=await grant.json()
   const result=await check(access)
   if(result.status!==200)return page(res,result.state,result.status)
   res.setHeader('Set-Cookie',[cookie(stateName,'',0),cookie(sessionName,seal(access),maxAge)])
   return redirect(res,'/admin')
  }catch{return page(res,'unavailable',502)}
 }
 if(action!=='admin')return res.status(405).end()
 const access=unseal(values[sessionName])
 if(req.method==='GET'){
  if(!access)return page(res,'login')
  const result=await check(access)
  return page(res,result.state,result.status)
 }
 if(req.method==='POST'){
  if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return res.status(403).json({state:'invalid_session'})
  if(!access)return res.status(401).json({state:'invalid_session'})
  if(!['activate','repair','install'].includes(req.body?.operation))return res.status(400).json({state:'unavailable'})
  const result=await check(access,req.body.operation)
  return res.status(result.status).json({state:result.state})
 }
 return res.status(405).end()
}
