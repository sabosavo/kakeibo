/* Optional Supabase sync. Requires user-provided project URL and anon key. */
(()=>{'use strict';
const $=id=>document.getElementById(id), key='futari-cloud-config-v1';
let client=null,user=null,partnerId=null,subscription=null,flushTimer=null,busy=false,loading=false,revision=0,localPriorityPending=false;
const info=(s,error=false)=>{const e=$('cloudStatus');e.textContent=s;e.style.color=error?'#b54c64':'#765c69'};
const safeErr=e=>e?.message||'通信に失敗しました';
function configure(){const url=$('cloudUrl').value.trim(),anon=$('cloudKey').value.trim();try{const u=new URL(url);if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co'))throw Error('SupabaseのHTTPS URLを入力してください');if(!anon||anon.length<30)throw Error('公開用anonキーを入力してください');if(!window.supabase)throw Error('接続ライブラリが読み込めません。インターネット接続を確認してください');client=window.supabase.createClient(url,anon,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'futari-cloud-auth-'+u.hostname}});localStorage.setItem(key,JSON.stringify({url,anon}));client.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;setTimeout(()=>sessionChanged(),0)});client.auth.getUser().then(({data,error})=>{if(error)info(safeErr(error),true);user=data?.user||null;sessionChanged()});return true}catch(e){info(safeErr(e),true);return false}}
async function sessionChanged(){if(subscription){await client.removeChannel(subscription);subscription=null}partnerId=null;localPriorityPending=false;$('cloudLoggedOut').classList.toggle('hidden',!!user);$('cloudLoggedIn').classList.toggle('hidden',!user);$('cloudSignOut').classList.toggle('hidden',!user);if(!user){info('ログインすると2人の家計簿を同期できます。');return}info('クラウドに接続しています…');await refreshAll(true)}
async function auth(mode){if(!client&&!configure())return;const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;if(!email||password.length<8){info('メールアドレスと8文字以上のパスワードを入力してください',true);return}info('認証中…');const {data,error}=mode==='signup'?await client.auth.signUp({email,password}):await client.auth.signInWithPassword({email,password});if(error){info(safeErr(error),true);return}if(mode==='signup'&&!data.session)info('確認メールを送信しました。メールのリンクを開いてからログインしてください。');else info('ログインしました。');}
async function refreshAll(initial=false){if(!user||busy)return;busy=true;try{const [{data:profile,error:pe},{data:mine,error:me}]=await Promise.all([client.from('profiles').select('invite_code,partner_id').eq('user_id',user.id).single(),client.from('ledgers').select('entries,balances').eq('user_id',user.id).maybeSingle()]);if(pe||me)throw pe||me;partnerId=profile.partner_id;$('myInviteCode').textContent=profile.invite_code;$('partnerState').textContent=partnerId?'パートナー連携済み ♡':'まだ連携していません';$('cloudSyncInfo').textContent='ログイン中：'+user.email;
if(mine){
 const remote=mine.entries||[];
 if(initial&&state.self.length&&JSON.stringify(state.self)!==JSON.stringify(remote)){
  // The phone is the primary source. Never overwrite it silently.
  localPriorityPending=true;
  info('スマホの記録を優先しています。クラウドへ保存する場合は「端末の記録をクラウドに保存」を押してください。');
 }else if(!localPriorityPending){
  state.self=remote;balances=mine.balances||{cash:0,paypay:0};persistLocal();
 }
}else if(initial&&state.self.length){
 localPriorityPending=true;
 info('スマホの記録を優先しています。クラウドへの初回保存は手動で行ってください。');
}else if(!mine){
 await client.from('ledgers').upsert({user_id:user.id,entries:[],balances:{cash:0,paypay:0}});
}
await refreshPartner();render();if(initial)subscribe();if(mine&&!localPriorityPending)info('同期済み ♡');}catch(e){info('読み込みエラー：'+safeErr(e),true)}finally{busy=false}}
function persistLocal(){localStorage.setItem('futari-kakeibo-v1',JSON.stringify(state));localStorage.setItem('futari-wallet-v1',JSON.stringify(balances))}
async function refreshPartner(){if(!partnerId){state.partner=[];persistLocal();return}const {data,error}=await client.from('ledgers').select('entries').eq('user_id',partnerId).maybeSingle();if(error)throw error;state.partner=data?.entries||[];persistLocal()}
function subscribe(){if(subscription)client.removeChannel(subscription);subscription=client.channel('couple-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'ledgers'},payload=>{if(payload.new?.user_id===partnerId)refreshPartner().then(render).catch(e=>info(safeErr(e),true));else if(payload.new?.user_id===user.id&&!flushTimer)refreshAll()}).on('postgres_changes',{event:'UPDATE',schema:'public',table:'profiles'},()=>refreshAll()).subscribe();}
function queueSync(){if(!user||loading||localPriorityPending)return;revision++;clearTimeout(flushTimer);flushTimer=setTimeout(flush,550)}
async function flush(){if(!user||localPriorityPending)return;flushTimer=null;const snapshot={entries:structuredClone(state.self),balances:{...balances}};const current=revision;const {error}=await client.from('ledgers').upsert({user_id:user.id,...snapshot,updated_at:new Date().toISOString()});if(error){info('保存失敗：'+safeErr(error)+'（端末には保存済み）',true);return}if(current!==revision){queueSync();return}info('クラウドに保存しました ♡')}
async function migrate(){if(!user)return;const {data,error}=await client.from('ledgers').select('entries').eq('user_id',user.id).maybeSingle();if(error){info(safeErr(error),true);return}if(data?.entries?.length&&!confirm('クラウドの既存記録を端末の記録で上書きします。続けますか？'))return;localPriorityPending=false;queueSync();info('端末の記録を保存しています…')}
async function connectPartner(){if(!user)return;const code=$('partnerInvite').value.trim().toLowerCase();if(!/^[0-9a-f]{24}$/.test(code)){info('相手の24文字の招待コードを入力してください',true);return}const {error}=await client.rpc('link_partner',{invite:code});if(error){info('連携できません：'+safeErr(error),true);return}info('パートナーと連携しました ♡');await refreshAll()}
async function unlinkPartner(){if(!user||!confirm('パートナーとの共有を解除しますか？'))return;const {error}=await client.rpc('unlink_partner');if(error){info(safeErr(error),true);return}await refreshAll();info('共有を解除しました')}
async function signOut(){if(!client)return;await client.auth.signOut();info('ログアウトしました')}
// Patch existing local functions to retain offline usability while syncing changes.
const originalSave=save;save=function(){originalSave();queueSync()};
for(const name of ['saveBalances','topUp','transferFunds']){const fn=window[name];if(typeof fn==='function')window[name]=function(...args){const before=JSON.stringify(balances);const result=fn.apply(this,args);if(JSON.stringify(balances)!==before)queueSync();return result}}
const originalRender=render;render=function(){originalRender();const hint=$('readonly');if(hint&&user&&partnerId)hint.textContent='パートナーの家計簿はリアルタイムで同期されます（閲覧のみ）。'};
$('cloudSaveConfig').onclick=configure;$('cloudSignUp').onclick=()=>auth('signup');$('cloudSignIn').onclick=()=>auth('login');$('cloudSignOut').onclick=signOut;$('cloudLink').onclick=connectPartner;$('cloudUnlink').onclick=unlinkPartner;$('cloudRefresh').onclick=()=>refreshAll();$('cloudMigrate').onclick=migrate;$('cloudCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('myInviteCode').textContent);info('招待コードをコピーしました')}catch(e){info('招待コードを選択してコピーしてください',true)}};
try{const config=JSON.parse(localStorage.getItem(key));if(config?.url&&config?.anon){$('cloudUrl').value=config.url;$('cloudKey').value=config.anon;configure()}}catch(e){}
})();
