// Only paired extension ports in the same browser tab can exchange puzzle state.
const tabs=new Map()
let opening
async function queryEngine(msg,tab){
 if(!opening)opening=(async()=>{
   const docs=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})
   if(!docs.length)await chrome.offscreen.createDocument({url:'engine-host.html',reasons:['WORKERS'],justification:'在扩展自身的文档中运行本地 Stockfish Worker'})
 })().finally(()=>{opening=null})
 await opening
 return chrome.runtime.sendMessage({...msg,target:'engine-host',tab})
}
chrome.runtime.onMessage.addListener((msg,s,reply)=>{
 if(msg.target!=='relay'||s.url!==chrome.runtime.getURL('panel.html'))return
 const id=s.tab?.id,state=tabs.get(id)?.state
 if(!state||state.error||!(state.fen===msg.fen&&!msg.move||state.records?.some(r=>r.fen===msg.fen&&(!msg.move||r.uci===msg.move)))){
   reply({error:'局面已切换，请重新选择记录。'});return
 }
 queryEngine({fen:msg.fen,move:msg.move},id).then(reply,e=>reply({error:e.message}))
 return true
})
chrome.runtime.onConnect.addListener(port=>{
 const s=port.sender,id=s.tab?.id
 if(id===undefined)return port.disconnect()
 const top=port.name==='capture'&&s.frameId===0&&/^https:\/\/lichess\.org\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?training(?:[/?#]|$)/.test(s.url)
 const panel=port.name==='panel'&&s.frameId>0&&s.url===chrome.runtime.getURL('panel.html')
 if(!top&&!panel)return port.disconnect()
 const pair=tabs.get(id)||{};tabs.set(id,pair)
 const key=top?'capture':'panel'
 pair[key]=port
 if(top)pair.state=null
 if(panel&&pair.state)port.postMessage(pair.state)
 port.onMessage.addListener(msg=>{
   if(pair[key]!==port)return
   if(top){pair.state=msg;pair.panel?.postMessage(msg)}
   else if(msg==='close')pair.capture?.postMessage('close')
 })
 port.onDisconnect.addListener(()=>{
   if(pair[key]!==port)return
   delete pair[key]
   if(panel)chrome.runtime.sendMessage({target:'engine-host',op:'cancel',tab:id}).catch(()=>{})
   if(top){pair.state=null;pair.panel?.postMessage({error:'页面已关闭'})}
   if(!pair.capture&&!pair.panel)tabs.delete(id)
 })
})
