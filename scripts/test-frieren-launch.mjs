import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';

// Exercise the installed app's own WebView and Rust command handlers.
let page;
for (let attempt = 0; attempt < 90 && !page; attempt++) {
  try {
    const pages = await (await fetch('http://127.0.0.1:9222/json/list')).json();
    page = pages.find(p => p.type === 'page' && /tauri\.localhost/.test(p.url) && !/menu\.html/.test(p.url));
  } catch {}
  if (!page) await sleep(1000);
}
assert.ok(page, 'The installed desktop window did not load');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve,reject) => { ws.onopen=resolve; ws.onerror=reject; });
try {
  const result = new Promise((resolve,reject) => {
    ws.onmessage = ({data}) => {
      const reply = JSON.parse(data);
      if (reply.id !== 1) return;
      if (reply.error || reply.result?.exceptionDetails) reject(new Error(JSON.stringify(reply)));
      else resolve(reply.result.result.value);
    };
  });
  ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{awaitPromise:true,returnByValue:true,expression:`(async()=>{
    const invoke=window.__TAURI_INTERNALS__.invoke;
    const cats=await invoke('get_cats');
    const entry=cats.find(cat=>cat.id==='frieren');
    if(!entry) throw Error('Frieren missing from character list');
    const settings=await invoke('get_settings');
    await invoke('update_settings',{patch:{...settings,catBreed:'frieren',renderMode:'2d'}});
    await new Promise(r=>setTimeout(r,1500));
    return {breed:(await invoke('get_settings')).catBreed, canvas:[...document.querySelectorAll('canvas')].some(c=>c.width>0 && c.height>0)};
  })()`}}));
  assert.deepEqual(await result,{breed:'frieren',canvas:true});
  console.log('Installed KuroCat launched, listed Frieren, applied the character, and initialized its canvas.');
} finally { ws.close(); }
