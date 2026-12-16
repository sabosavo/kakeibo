/* Ver.50: phone-first, conflict-safe sync and private partner summaries. */
(()=>{'use strict';
const $=id=>document.getElementById(id),CONFIG='futari-cloud-config-v1';
let client=null,user=null,partnerId=null,channel=null,timer=null,extraTimer=null,loading=false,dirty=false,dirtyExtra=false,conflict=false,extraConflict=false,authSerial=0,remoteUpdated=null,writing=false;
const info=(s,error=false)=>{const e=$('cloudStatus');if(e){e.textContent=s;e.style.color=error?'#b54c64':'#765c69'}};
const errorText=e=>e?.message||'通信に失敗しました';
const json=x=>JSON.stringify(x);
const status=()=>{if(!navigator.onLine)info('オフライン：スマホに保存済み。接続後に同期します。');else if(conflict||extraConflict)info('スマホとクラウドに異なる記録があります。バックアップ後、保存方法を選択してください。',true);else if(dirty||dirtyExtra)info('スマホに保存済み・クラウドへの同期待ち');else info('同期済み ♡')};
function persistLocal(){localStorage.setItem('futari-kakeibo-v1',json(state));localStorage.setItem('futari-wallet-v1',json(balances))}
function configure(){try{const url=$('cloudUrl').value.trim(),anon=$('cloudKey').value.trim(),u=new URL(url);if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co'))throw Error('SupabaseのHTTPS URLを入力してください');if(anon.length<30)throw Error('公開用キーを入力してください');if(!window.supabase)throw Error('通信ライブラリが読み込めません');if(client)client.auth.signOut().catch(()=>{});
client=window.supabase.createClient(url,anon,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'futari-cloud-auth-'+u.hostname}});
localStorage.setItem(CONFIG,json({url,anon}));client.auth.onAuthStateChange((_,session)=>{user=session?.user||null;setTimeout(()=>sessionChanged(),0)});
client.auth.getUser().then(({data})=>{user=data?.user||null;sessionChanged()});return true}catch(e){info(errorText(e),true);return false}}
async function sessionChanged(){const serial=++authSerial;if(channel&&client){await client.removeChannel(channel);channel=null}partnerId=null;conflict=false;extraConflict=false;
$('cloudLoggedOut').classList.toggle('hidden',!!user);$('cloudLoggedIn').classList.toggle('hidden',!user);$('cloudSignOut').classList.toggle('hidden',!user);
if(!user){info('ログインすると、ふたりの家計簿を共有できます。');return}info('クラウドに接続中…');await refreshAll(true,serial)}
async function auth(mode){if(!client&&!configure())return;const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;if(!email||password.length<8)return info('メールアドレスと8文字以上のパスワードを入力してください',true);
const {data,error}=mode==='signup'?await client.auth.signUp({email,password}):await client.auth.signInWithPassword({email,password});if(error)return info(errorText(error),true);info(mode==='signup'&&!data.session?'確認メールを送信しました。':'ログインしました。')}
async function refreshAll(initial=false,serial=authSerial){if(!user||loading||!navigator.onLine)return;loading=true;try{
const [{data:profile,error:pe},{data:mine,error:me}]=await Promise.all([client.from('profiles').select('invite_code,partner_id').eq('user_id',user.id).single(),client.from('ledgers').select('entries,balances,updated_at').eq('user_id',user.id).maybeSingle()]);if(serial!==authSerial)return;if(pe||me)throw pe||me;
partnerId=profile.partner_id;$('myInviteCode').textContent=profile.invite_code;$('partnerState').textContent=partnerId?'パートナー連携済み ♡':'まだ連携していません';$('cloudSyncInfo').textContent='ログイン中：'+user.email;
const remote=mine?.entries||[],local=state.self,remoteBalances=mine?.balances||{cash:0,paypay:0};remoteUpdated=mine?.updated_at||null;
if(initial){
 if(local.length&&json(local)!==json(remote)){if(remote.length){conflict=true;dirty=true}else dirty=true}
 else if(!local.length&&remote.length){state.self=remote;balances=remoteBalances;persistLocal()}
 else if(!local.length&&!remote.length&&mine){balances=remoteBalances;persistLocal()}
}else if(!dirty&&!conflict&&json(local)!==json(remote)){state.self=remote;balances=remoteBalances;persistLocal()}
await refreshPartner();await refreshShared(initial);render();if(initial)subscribe();status();
}catch(e){info('読み込みエラー：'+errorText(e),true)}finally{loading=false;if(dirty&&!conflict)schedule();if(dirtyExtra&&!extraConflict)scheduleExtra()}}
async function refreshPartner(){if(!partnerId){state.partner=[];persistLocal();return}
// Only server-aggregated categories are accessible. Private memos and payment methods never leave the owner's private ledger via this endpoint.
const {data,error}=await client.rpc('partner_category_summary');if(error)throw error;
state.partner=(data||[]).map((r,i)=>({id:'summary-'+i,date:r.day,category:r.category,type:r.kind,amount:Number(r.total),payment:'other',memo:''}));persistLocal()}
async function refreshShared(initial=false){if(!partnerId||!window.futariExtraBridge)return;
const {data,error}=await client.from('couple_shared').select('payload,updated_at').eq('pair_key',pairKey()).maybeSingle();if(error)throw error;
const local=window.futariExtraBridge.exportShared(),remote=data?.payload;
if(!remote){dirtyExtra=true;return}
if(initial){if(json(local)!==json(remote)){
  if(local.goals.length||Object.keys(local.shared).length||local.settlements.length){extraConflict=true;dirtyExtra=true}
  else window.futariExtraBridge.importShared(remote)
 }}else if(!dirtyExtra&&!extraConflict&&json(local)!==json(remote))window.futariExtraBridge.importShared(remote)
}
function pairKey(){return [user.id,partnerId].sort().join('_')}
function subscribe(){if(channel)client.removeChannel(channel);channel=client.channel('futari-v50-'+user.id)
 .on('postgres_changes',{event:'*',schema:'public',table:'ledgers'},p=>{if(p.new?.user_id===partnerId)refreshPartner().then(render).catch(e=>info(errorText(e),true));else if(p.new?.user_id===user.id&&!dirty&&!writing)refreshAll()})
 .on('postgres_changes',{event:'*',schema:'public',table:'couple_shared'},()=>{if(!dirtyExtra&&!extraConflict)refreshShared().then(render).catch(e=>info(errorText(e),true))})
 .on('postgres_changes',{event:'UPDATE',schema:'public',table:'profiles'},()=>refreshAll()).subscribe()}
function schedule(){if(!user||conflict||!navigator.onLine)return;clearTimeout(timer);timer=setTimeout(flush,800)}
async function flush(){if(!user||conflict||writing||!navigator.onLine)return;clearTimeout(timer);timer=null;writing=true;
const snapshot={entries:structuredClone(state.self),balances:{...balances}};
try{const {data,error}=await client.rpc('save_own_ledger_if_unchanged',{expected_at:remoteUpdated,new_entries:snapshot.entries,new_balances:snapshot.balances});
 if(error)throw error;if(!data){conflict=true;info('別の端末で更新されています。スマホの記録は残しています。',true);return}
 remoteUpdated=data;dirty=false;status();
}catch(e){dirty=true;info('同期できません：'+errorText(e)+'（スマホには保存済み）',true)}finally{writing=false}}
function scheduleExtra(){if(!user||!partnerId||extraConflict||!navigator.onLine)return;clearTimeout(extraTimer);extraTimer=setTimeout(flushExtra,950)}
async function flushExtra(){if(!user||!partnerId||extraConflict||!navigator.onLine)return;const payload=window.futariExtraBridge?.exportShared();if(!payload)return;
const {error}=await client.from('couple_shared').upsert({pair_key:pairKey(),payload,updated_at:new Date().toISOString()});if(error){dirtyExtra=true;info('共有データの同期に失敗：'+errorText(error),true)}else{dirtyExtra=false;status()}}
async function migrate(){if(!user)return;
if(conflict||extraConflict){if(!confirm('クラウドの記録をスマホの記録で上書きします。先に「自分のデータを保存（JSON）」と「拡張データを保存」でバックアップしましたか？'))return;
 const {data,error}=await client.from('ledgers').select('updated_at').eq('user_id',user.id).single();if(error)return info(errorText(error),true);remoteUpdated=data.updated_at;conflict=false;extraConflict=false}
dirty=true;dirtyExtra=true;await flush();if(!conflict)await flushExtra();status()}
async function loadCloud(){if(!user||!confirm('スマホの現在の記録をクラウドの記録に置き換えます。バックアップ済みですか？'))return;
const {data,error}=await client.from('ledgers').select('entries,balances,updated_at').eq('user_id',user.id).single();if(error)return info(errorText(error),true);
state.self=data.entries||[];balances=data.balances||{cash:0,paypay:0};remoteUpdated=data.updated_at;dirty=false;conflict=false;persistLocal();
if(partnerId){const {data:shared,error:se}=await client.from('couple_shared').select('payload').eq('pair_key',pairKey()).maybeSingle();if(!se&&shared?.payload)window.futariExtraBridge?.importShared(shared.payload)}
extraConflict=false;dirtyExtra=false;render();status()}
async function connectPartner(){if(!user)return;const code=$('partnerInvite').value.trim().toLowerCase();if(!/^[0-9a-f]{24}$/.test(code))return info('24文字の招待コードを入力してください',true);
const {error}=await client.rpc('link_partner',{invite:code});if(error)return info(errorText(error),true);await refreshAll(true)}
async function unlinkPartner(){if(!user||!confirm('パートナーとの共有を解除しますか？'))return;const {error}=await client.rpc('unlink_partner');if(error)return info(errorText(error),true);await refreshAll()}
async function signOut(){if(!client)return;await client.auth.signOut();info('ログアウトしました')}
const coreSave=save;save=function(){coreSave();dirty=true;schedule();status()};
for(const name of ['saveBalances','topUp','transferFunds']){const fn=window[name];if(typeof fn==='function')window[name]=function(...args){const before=json(balances),result=fn.apply(this,args);if(json(balances)!==before){dirty=true;schedule();status()}return result}}
window.addEventListener('futari-extra-changed',()=>{dirtyExtra=true;scheduleExtra();status()});
window.addEventListener('online',()=>{if(user){if(conflict||extraConflict)status();else{if(dirty)schedule();if(dirtyExtra)scheduleExtra();refreshAll()}}});
const coreRender=render;render=function(){coreRender();const hint=$('readonly');if(hint&&user&&partnerId)hint.textContent='パートナーの家計簿はカテゴリー別の合計のみ共有されます。'};
$('cloudSaveConfig').onclick=configure;$('cloudSignUp').onclick=()=>auth('signup');$('cloudSignIn').onclick=()=>auth('login');$('cloudSignOut').onclick=signOut;
$('cloudLink').onclick=connectPartner;$('cloudUnlink').onclick=unlinkPartner;$('cloudRefresh').onclick=()=>refreshAll();$('cloudMigrate').onclick=migrate;
$('cloudLoadRemote').onclick=loadCloud;
$('cloudCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('myInviteCode').textContent);info('招待コードをコピーしました')}catch{info('招待コードを選択してコピーしてください',true)}};
try{const cfg=JSON.parse(localStorage.getItem(CONFIG));if(cfg?.url&&cfg?.anon){$('cloudUrl').value=cfg.url;$('cloudKey').value=cfg.anon;configure()}}catch{}
})();