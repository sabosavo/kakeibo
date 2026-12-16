
/* Couple features v22. Core ledger and cloud code remain unchanged. */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const STORE='futari-couple-features-v22';
const defaults=()=>({goals:[],notes:{},photos:{},quick:[],categories:[],shared:{}});
let extra=defaults();
try{const raw=JSON.parse(localStorage.getItem(STORE));if(raw&&typeof raw==='object')extra={...extra,...raw}}catch(e){}
const persist=()=>{try{localStorage.setItem(STORE,JSON.stringify(extra));window.dispatchEvent(new Event('futari-extra-changed'))}catch(e){toast('保存領域が不足しています')}};
window.futariExtraBridge={
 exportShared(){return {goals:extra.goals.map(g=>({id:g.id,name:g.name,target:g.target,saved:g.saved,contributions:g.contributions||[]})),shared:extra.shared,settlements:extra.settlements||[]}},
 importShared(payload){if(!payload||!Array.isArray(payload.goals)||typeof payload.shared!=='object'||!Array.isArray(payload.settlements))return;
  extra.goals=payload.goals.slice(0,100);extra.shared=payload.shared||{};extra.settlements=payload.settlements.slice(-1000);
  localStorage.setItem(STORE,JSON.stringify(extra));render();},
 snapshot(){return extra}
};
const yen=n=>'¥'+Math.round(n).toLocaleString('ja-JP');
const esc=v=>escapeHtml(String(v??''));
const current=()=>state.self;
const monthKey=d=>d.slice(0,7);
const sum=(a,t)=>a.filter(x=>!t||x.type===t).reduce((n,x)=>n+x.amount,0);
const safeInt=(v,max=1e9)=>Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=max;
const newId=()=>crypto.randomUUID?.()||String(Date.now())+Math.random();
function bind(id,fn,event='click'){const el=$(id);if(el)el.addEventListener(event,fn)}
function renderQuick(){
 $('quickList').innerHTML=extra.quick.length?extra.quick.map((q,i)=>`<span class="quick-chip"><button data-quick="${i}">${esc(q.name)}</button><button data-quick-del="${i}" aria-label="${esc(q.name)}を削除">×</button></span>`).join(''):'<span class="muted">よく使う内容を登録できます</span>';
 $('quickList').querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{
 const q=extra.quick[Number(b.dataset.quick)];
 if(owner!=='self'){toast('自分の家計簿で使ってください');return}
 setType(q.type);cat=q.category;renderCats();payment=q.payment;renderPayments();
 $('amount').value=q.amount;$('memo').value=q.memo||'';
 $('coupleKind').value=q.kind||'personal';$('splitPayer').value=q.payer||'self';$('splitRatio').value=q.ratio??'50';toggleSplit();
 toast('入力欄に反映しました。内容を確認して記録してください');
 });
 $('quickList').querySelectorAll('[data-quick-del]').forEach(b=>b.onclick=()=>{extra.quick.splice(Number(b.dataset.quickDel),1);persist();renderQuick()});
}
bind('saveQuick',()=>{
 if(owner!=='self')return toast('自分の家計簿で登録してください');
 const amount=Number($('amount').value);
 if(!safeInt(amount))return toast('金額を入力してください');
 const name=prompt('登録名（例：いつものランチ）',cat+' '+yen(amount));
 if(!name)return;
 extra.quick.push({name:name.slice(0,35),amount,type,category:cat,payment,memo:$('memo').value.slice(0,100),kind:$('coupleKind').value,payer:$('splitPayer').value,ratio:$('splitRatio').value});
 if(extra.quick.length>20)extra.quick.shift();persist();renderQuick();toast('いつもの記録に追加しました');
});
function toggleSplit(){
 $('splitFields').classList.toggle('hidden',$('coupleKind').value!=='shared');
}
bind('coupleKind',toggleSplit,'change');
function renderCategories(){
 const list=$('customCatList');
 list.innerHTML=extra.categories.map((c,i)=>`<span class="quick-chip">${esc(c)} <button data-cat-del="${i}" aria-label="${esc(c)}を削除">×</button></span>`).join('')||'<p class="muted">追加したカテゴリーはありません</p>';
 list.querySelectorAll('[data-cat-del]').forEach(b=>b.onclick=()=>{extra.categories.splice(Number(b.dataset.catDel),1);persist();renderCategories();renderCats()});
}
bind('customCatAdd',()=>{
 const name=$('customCatName').value.trim();
 if(!name||name.length>20||CATEGORIES.some(c=>c[0]===name)||extra.categories.includes(name))return toast('別のカテゴリー名を入力してください');
 if(extra.categories.length>=20)return toast('追加できるカテゴリーは20個までです');
 extra.categories.push(name);$('customCatName').value='';persist();renderCategories();renderCats();toast('カテゴリーを追加しました');
});
const coreCats=renderCats;
renderCats=function(){
 const wanted=cat;
 coreCats();
 if(type==='expense'){
 const select=$('cats');
 for(const name of extra.categories){if(![...select.options].some(o=>o.value===name)){const opt=document.createElement('option');opt.value=name;opt.textContent=name;select.appendChild(opt)}}
 if([...select.options].some(o=>o.value===wanted)){cat=wanted;select.value=wanted}
 updateSelectedCategoryIcon();
 }
};
const coreAdd=addEntry;
addEntry=function(){
 if(owner!=='self')return coreAdd();
 const ids=new Set(current().map(x=>x.id));
 coreAdd();
 const added=current().find(x=>!ids.has(x.id));
 if(added&&added.type==='expense'&&$('coupleKind').value==='shared'){
 extra.shared[added.id]={payer:$('splitPayer').value,ratio:Number($('splitRatio').value)};
 persist();
 }
 renderCouple();
};

bind('editShared',()=>{$('editSplitFields').classList.toggle('hidden',$('editShared').value!=='shared')},'change');
const coreOpenEdit=openEdit;
openEdit=function(id){
 coreOpenEdit(id);
 const meta=extra.shared[id];
 $('editShared').value=meta?'shared':'personal';
 $('editPayer').value=meta?.payer||'self';
 $('editRatio').value=String(meta?.ratio??50);
 $('editSplitFields').classList.toggle('hidden',!meta);
 const select=$('editCategory');
 for(const name of extra.categories)if(![...select.options].some(o=>o.value===name)){
 const o=document.createElement('option');o.value=name;o.textContent=name;select.appendChild(o);
 }
 const entry=current().find(x=>x.id===id);
 if(entry)select.value=entry.category;
};
const coreSaveEdit=saveEdit;
saveEdit=function(){
 const id=editingId;
 coreSaveEdit();
 if(id&&editingId===null){
 const entry=current().find(x=>x.id===id);
 if(entry&&entry.type==='expense'&&$('editShared').value==='shared')extra.shared[id]={payer:$('editPayer').value,ratio:Number($('editRatio').value)};
 else delete extra.shared[id];
 persist();renderCouple();
 }
};
const coreRemove=removeEntry;
removeEntry=function(id){coreRemove(id);if(!current().some(x=>x.id===id)){delete extra.shared[id];persist();renderCouple()}};
function calcSplit(){
 let balance=0,amount=0,count=0;
 for(const x of current()){
 const meta=extra.shared[x.id];
 if(!meta||x.type!=='expense')continue;
 const own=Math.round(x.amount*(Number(meta.ratio)||0)/100);
 balance+=(meta.payer==='self'?x.amount-own:-own);
 amount+=x.amount;count++;
 }
 return {balance,amount,count};
}
function renderCouple(){
 const split=calcSplit();
 $('splitSummary').innerHTML=`<div class="mini-kpis"><div><small>共通支出</small><strong>${yen(split.amount)}</strong></div><div><small>記録件数</small><strong>${split.count}件</strong></div></div><p class="split-result">${split.count?(split.balance>0?'相手から自分へ '+yen(split.balance):split.balance<0?'自分から相手へ '+yen(-split.balance):'精算額は0円です'):'共通支出を登録すると精算額が表示されます'}</p>`;
 const d=new Date(statsDate),key=monthKey(dateKey(d));
 const all=[...state.self,...state.partner].filter(x=>monthKey(x.date)===key);
 const own=state.self.filter(x=>monthKey(x.date)===key);
 const other=state.partner.filter(x=>monthKey(x.date)===key);
 $('coupleStats').innerHTML=`<div class="mini-kpis"><div><small>自分の支出</small><strong>${yen(sum(own,'expense'))}</strong></div><div><small>相手の支出</small><strong>${yen(sum(other,'expense'))}</strong></div><div><small>ふたりの支出合計</small><strong>${yen(sum(all,'expense'))}</strong></div><div><small>ふたりの収入合計</small><strong>${yen(sum(all,'income'))}</strong></div></div><p class="hint">相手の金額は共有・取り込み済みの記録から計算します。</p>`;
 const prev=new Date(d.getFullYear(),d.getMonth()-1,1);
 const prevKey=monthKey(dateKey(prev));
 const prevOwn=state.self.filter(x=>monthKey(x.date)===prevKey);
 const nowSpend=sum(own,'expense'),beforeSpend=sum(prevOwn,'expense');
 const diff=nowSpend-beforeSpend;
 const cats={};own.filter(x=>x.type==='expense').forEach(x=>cats[x.category]=(cats[x.category]||0)+x.amount);
 const top=Object.entries(cats).sort((a,b)=>b[1]-a[1])[0];
 $('monthlyReport').innerHTML=`<div class="mini-kpis"><div><small>今月の支出</small><strong>${yen(nowSpend)}</strong></div><div><small>今月の収入</small><strong>${yen(sum(own,'income'))}</strong></div><div><small>収支</small><strong>${yen(sum(own,'income')-nowSpend)}</strong></div><div><small>前月比（支出）</small><strong>${diff===0?'変化なし':(diff>0?'＋':'−')+yen(Math.abs(diff))}</strong></div></div><p class="muted">${top?'最も支出が多いのは「'+esc(top[0])+'」で '+yen(top[1])+' です。':'今月の支出はまだありません。'}</p><p class="hint">表示中の月を対象にしています。自分の記録のみを集計します。</p>`;
}
function renderGoals(){
 $('goalList').innerHTML=extra.goals.length?extra.goals.map((g,i)=>{
 const progress=Math.min(100,Math.round(g.saved/g.target*100));
 return `<div class="goal-card"><div class="row"><strong>${esc(g.name)}</strong><button class="smallbtn" data-goal-del="${i}">削除</button></div><p>${yen(g.saved)} / ${yen(g.target)}（${progress}%）</p><div class="goal-track"><div style="width:${progress}%"></div></div><div class="row"><input type="number" inputmode="numeric" min="1" placeholder="貯金した金額" data-goal-input="${i}"><button class="secondarybtn" data-goal-save="${i}">追加</button></div></div>`;
 }).join(''):'<div class="empty">貯金目標を追加してみましょう</div>';
 $('goalList').querySelectorAll('[data-goal-save]').forEach(b=>b.onclick=()=>{
 const i=Number(b.dataset.goalSave),v=Number($('goalList').querySelector(`[data-goal-input="${i}"]`).value);
 if(!safeInt(v))return toast('正しい金額を入力してください');
 extra.goals[i].saved+=v;persist();renderGoals();toast('目標に貯金額を追加しました');
 });
 $('goalList').querySelectorAll('[data-goal-del]').forEach(b=>b.onclick=()=>{if(confirm('この目標を削除しますか？')){extra.goals.splice(Number(b.dataset.goalDel),1);persist();renderGoals()}});
}
bind('goalAdd',()=>{
 const name=$('goalName').value.trim(),target=Number($('goalTarget').value);
 if(!name||!safeInt(target))return toast('目標名と正しい金額を入力してください');
 extra.goals.push({id:newId(),name:name.slice(0,40),target,saved:0});
 $('goalName').value='';$('goalTarget').value='';persist();renderGoals();toast('貯金目標を追加しました');
});
function renderMemory(){
 const key=dateKey(selected);
 if(document.activeElement!==$('memoryNote'))$('memoryNote').value=extra.notes[key]||'';
 const img=extra.photos?.[key];
 $('memoryPhotoPreview').innerHTML=img?'<img alt="この日の思い出の写真" class="memory-photo">':'';
 if(img)$('memoryPhotoPreview').querySelector('img').src=img;
 $('memoryPhotoRemove').classList.toggle('hidden',!img);
}
bind('memoryPhoto',async e=>{
 const f=e.target.files?.[0];if(!f)return;
 try{
 if(!f.type.startsWith('image/'))throw Error('画像を選んでください');
 if(f.size>10e6)throw Error('10MB以下の画像を選んでください');
 const image=await createImageBitmap(f);
 const ratio=Math.min(1,640/Math.max(image.width,image.height));
 const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*ratio);canvas.height=Math.round(image.height*ratio);
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
 const url=canvas.toDataURL('image/jpeg',.65);
 if(url.length>450000)throw Error('画像の容量が大きすぎます');
 extra.photos??={};extra.photos[dateKey(selected)]=url;persist();renderMemory();toast('写真を保存しました');
 }catch(err){toast(err.message||'写真を保存できませんでした')}finally{e.target.value=''}
},'change');
bind('memoryPhotoRemove',()=>{
 if(!confirm('この日の写真を削除しますか？'))return;
 if(extra.photos)delete extra.photos[dateKey(selected)];
 persist();renderMemory();
});
bind('memorySave',()=>{
 const key=dateKey(selected),value=$('memoryNote').value.trim();
 if(value)extra.notes[key]=value.slice(0,300);else delete extra.notes[key];
 persist();toast('思い出を保存しました');renderCalendar();
});
const coreCalendar=renderCalendar;
renderCalendar=function(){
 coreCalendar();
 for(const b of $('days').querySelectorAll('[data-day]')){
 const date=dateKey(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),Number(b.dataset.day)));
 const entries=state[owner].filter(x=>x.date===date);
 if(entries.length)b.classList.add('has-record');
 if(owner==='self'&&extra.notes[date])b.classList.add('has-memory');
 }
 if(owner==='self')renderMemory();
 else {$('memoryNote').value='';$('memoryPhotoPreview').replaceChildren();$('memoryPhotoRemove').classList.add('hidden');}
};
const coreRender=render;
render=function(){coreRender();renderCouple();renderGoals();renderQuick()};
const coreStats=renderStats;
renderStats=function(){coreStats();renderCouple()};
const coreNavigate=navigate;
navigate=function(v){coreNavigate(v);if(v==='settings')renderGoals()};
bind('extrasExport',()=>{
 const data={format:'futari-couple-features-v22',extra};
 downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'ふたりの家計簿_拡張データ_'+dateKey(new Date())+'.json');
});
bind('extrasImport',async e=>{
 const f=e.target.files?.[0];if(!f)return;
 try{
 if(f.size>2e6)throw Error('ファイルが大きすぎます');
 const obj=JSON.parse(await f.text());
 if(obj.format!=='futari-couple-features-v22'||!obj.extra||!Array.isArray(obj.extra.goals)||!Array.isArray(obj.extra.quick)||!Array.isArray(obj.extra.categories)||typeof obj.extra.notes!=='object'||typeof obj.extra.shared!=='object')throw Error('対応していないデータです');
 if(obj.extra.goals.length>100||obj.extra.quick.length>20||obj.extra.categories.length>20)throw Error('登録数が多すぎます');
 if(!confirm('現在の拡張データを置き換えますか？'))return;
 extra={...defaults(),...obj.extra};persist();render();renderCategories();renderCats();toast('拡張データを復元しました');
 }catch(err){alert('復元できませんでした：'+err.message)}finally{e.target.value=''}
},'change');
/* v25: budgets, recurring templates, settlement history, search, attributed goals. */
extra.budgets??={};extra.recurring??=[];extra.settlements??=[];
const getCats=()=>[...new Set([...CATEGORIES.map(c=>c[0]),...extra.categories])];
function optionsFor(id,all=false){const el=$(id);if(!el)return;const old=el.value;el.innerHTML=(all?'<option value="">すべて</option>':'')+getCats().map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old}
function updateCategoryMenus(){optionsFor('budgetCategory');optionsFor('recurringCategory');optionsFor('searchCategory',true)}
const oldRenderCategories=renderCategories;
renderCategories=function(){oldRenderCategories();updateCategoryMenus()};
function monthOf(d){return String(d).slice(0,7)}
function renderBudgets(){
 const key=dateKey(new Date()).slice(0,7);
 const entries=state.self.filter(x=>x.type==='expense'&&monthOf(x.date)===key);
 const budgets=Object.entries(extra.budgets).filter(([c,v])=>getCats().includes(c)&&safeInt(v));
 $('budgetList').innerHTML=budgets.length?budgets.map(([category,limit])=>{
 const spent=entries.filter(x=>x.category===category).reduce((n,x)=>n+x.amount,0);
 const percent=Math.min(100,Math.round(spent/limit*100));
 return `<div class="feature-row"><div class="feature-row-head"><strong>${esc(category)}</strong><span class="feature-muted">${yen(spent)} / ${yen(limit)}</span></div><div class="feature-track ${spent>limit?'over':''}"><div style="width:${percent}%"></div></div><div class="feature-row-head"><small class="${spent>limit?'feature-alert':'feature-muted'}">${spent>limit?'予算を '+yen(spent-limit)+' 超過':'残り '+yen(limit-spent)}</small><button class="smallbtn" data-budget-remove="${esc(category)}">削除</button></div></div>`;
 }).join(''):'<p class="muted">予算はまだ設定されていません。</p>';
 $('budgetList').querySelectorAll('[data-budget-remove]').forEach(b=>b.onclick=()=>{delete extra.budgets[b.dataset.budgetRemove];persist();renderBudgets()});
}
bind('budgetSave',()=>{
 const category=$('budgetCategory').value,amount=Number($('budgetAmount').value);
 if(!getCats().includes(category)||!safeInt(amount))return toast('カテゴリーと正しい予算額を入力してください');
 extra.budgets[category]=amount;persist();$('budgetAmount').value='';renderBudgets();toast('月間予算を設定しました');
});
const paymentNames={cash:'現金',paypay:'PayPay',card:'カード',other:'その他'};
function renderRecurring(){
 const currentMonth=dateKey(new Date()).slice(0,7);
 $('recurringList').innerHTML=extra.recurring.length?extra.recurring.map((r,i)=>{
 const done=state.self.some(x=>x.recurringId===r.id&&monthOf(x.date)===currentMonth);
 return `<div class="feature-row"><div class="feature-row-head"><strong>${esc(r.name)}</strong><span>${yen(r.amount)}</span></div><p class="feature-muted">毎月${r.day}日 ・ ${esc(r.category)} ・ ${esc(paymentNames[r.payment]||'その他')}</p><div class="feature-row-actions"><button class="secondarybtn" data-recurring-use="${i}" ${done?'disabled':''}>${done?'今月は記録済み':'今月分を記録'}</button><button class="smallbtn" data-recurring-del="${i}">削除</button></div></div>`;
 }).join(''):'<p class="muted">固定費・サブスクはまだ登録されていません。</p>';
 $('recurringList').querySelectorAll('[data-recurring-del]').forEach(b=>b.onclick=()=>{if(confirm('この固定費の登録を削除しますか？（過去の支出は残ります）')){extra.recurring.splice(Number(b.dataset.recurringDel),1);persist();renderRecurring()}});
 $('recurringList').querySelectorAll('[data-recurring-use]').forEach(b=>b.onclick=()=>{
 const r=extra.recurring[Number(b.dataset.recurringUse)];if(!r)return;
 const now=new Date(),year=now.getFullYear(),month=now.getMonth();
 const date=dateKey(new Date(year,month,Math.min(r.day,new Date(year,month+1,0).getDate())));
 if(state.self.some(x=>x.recurringId===r.id&&monthOf(x.date)===date.slice(0,7)))return toast('今月はすでに記録されています');
 if(!confirm(`${r.name} ${yen(r.amount)} を ${date} の支出として記録しますか？`))return;
 state.self.push({id:newId(),date,amount:r.amount,category:r.category,payment:r.payment,type:'expense',memo:r.name,recurringId:r.id});
 save();render();toast('今月の固定費を記録しました');
 });
}
for(let d=1;d<=31;d++){const o=document.createElement('option');o.value=String(d);o.textContent=d+'日';$('recurringDay').appendChild(o)}
$('recurringDay').value='1';
bind('recurringAdd',()=>{
 const name=$('recurringName').value.trim(),amount=Number($('recurringAmount').value),day=Number($('recurringDay').value),category=$('recurringCategory').value,payment=$('recurringPayment').value;
 if(!name||!safeInt(amount)||!Number.isInteger(day)||day<1||day>31||!getCats().includes(category))return toast('固定費の内容を確認してください');
 if(extra.recurring.length>=50)return toast('登録できる固定費は50件までです');
 extra.recurring.push({id:newId(),name:name.slice(0,40),amount,day,category,payment});persist();$('recurringName').value='';$('recurringAmount').value='';renderRecurring();toast('固定費を登録しました');
});
function unsettled(){
 let balance=0,amount=0,count=0;
 for(const x of state.self){const meta=extra.shared[x.id];if(!meta||x.type!=='expense')continue;
 const own=Math.round(x.amount*(Number(meta.ratio)||0)/100);
 balance+=meta.payer==='self'?x.amount-own:-own;amount+=x.amount;count++}
 const settled=extra.settlements.reduce((n,s)=>n+(Number(s.signedAmount)||0),0);
 return {balance:balance-settled,amount,count};
}
function renderSettlement(){
 const detailHost=$('splitExpenseDetails');
 if(detailHost){
  const sharedRows=state.self.filter(e=>extra.shared[e.id]&&e.type==='expense').sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  detailHost.replaceChildren();
  if(!sharedRows.length){
   const empty=document.createElement('p');empty.className='feature-muted';empty.textContent='共通支出を登録すると、ここに使い道と金額が表示されます。';detailHost.append(empty);
  }
  for(const e of sharedRows){
   const m=extra.shared[e.id],ownShare=Math.round(e.amount*(Number(m.ratio)||0)/100);
   const difference=m.payer==='self'?e.amount-ownShare:-ownShare;
   const row=document.createElement('div');row.className='split-detail-item';
   const left=document.createElement('div');left.className='split-detail-main';
   const name=document.createElement('strong');name.textContent=e.category||'その他';
   const description=document.createElement('small');description.textContent=e.date+' ・ '+(e.memo||'内容のメモなし')+' ・ '+(m.payer==='self'?'自分が支払い':'相手が支払い');
   left.append(name,description);
   const right=document.createElement('div');right.className='split-detail-money';
   const amount=document.createElement('strong');amount.textContent=yen(e.amount);
   const share=document.createElement('small');share.textContent=difference>0?'相手の負担 '+yen(difference):difference<0?'自分の負担 '+yen(-difference):'立て替えなし';
   right.append(amount,share);row.append(left,right);detailHost.append(row);
  }
 }
 const x=unsettled();
 $('settleHistory').innerHTML=extra.settlements.length?'<p class="feature-muted">精算履歴</p>'+extra.settlements.slice(-8).reverse().map((s,i)=>`<div class="feature-row"><div class="feature-row-head"><span class="feature-muted">${esc(s.date)} ・ ${s.signedAmount>0?'相手→自分':'自分→相手'} ${yen(Math.abs(s.signedAmount))}</span><button class="smallbtn" data-settle-undo="${esc(s.id)}">取り消し</button></div></div>`).join(''):'<p class="feature-muted">精算履歴はまだありません。</p>';
 $('settleHistory').querySelectorAll('[data-settle-undo]').forEach(b=>b.onclick=()=>{if(!confirm('この精算記録を取り消しますか？'))return;extra.settlements=extra.settlements.filter(s=>s.id!==b.dataset.settleUndo);persist();renderCouple()});
 const label=$('splitSummary').querySelector('.split-result');
 if(label)label.textContent=x.count?(x.balance>0?'未精算：相手から自分へ '+yen(x.balance):x.balance<0?'未精算：自分から相手へ '+yen(-x.balance):'未精算額は0円です'):'共通支出を登録すると精算額が表示されます';
}
bind('settleAdd',()=>{
 const balance=unsettled().balance,amount=Number($('settleAmount').value);
 if(!balance)return toast('未精算の金額はありません');
 if(!safeInt(amount)||amount>Math.abs(balance))return toast('未精算額以内の金額を入力してください');
 if(!confirm(yen(amount)+' を精算済みにしますか？（実際の送金は行われません）'))return;
 extra.settlements.push({id:newId(),date:dateKey(new Date()),signedAmount:Math.sign(balance)*amount});
 persist();$('settleAmount').value='';renderCouple();toast('精算済みとして記録しました');
});
function renderSearch(){
 const text=$('searchText').value.trim().toLocaleLowerCase('ja'),category=$('searchCategory').value,from=$('searchFrom').value,to=$('searchTo').value;
 const list=state.self.filter(x=>(!category||x.category===category)&&(!from||x.date>=from)&&(!to||x.date<=to)&&(!text||[x.memo,x.category,x.amount,x.date,paymentNames[x.payment],x.type==='income'?'収入':'支出'].some(v=>String(v??'').toLocaleLowerCase('ja').includes(text)))).sort((a,b)=>b.date.localeCompare(a.date));
 $('searchCount').textContent=list.length+'件の記録が見つかりました';
 const limited=list.slice(0,100);
 $('searchResults').innerHTML=limited.length?limited.map(x=>`<div class="feature-row"><div class="feature-row-head"><strong>${esc(x.category)}</strong><strong>${x.type==='income'?'+':'−'}${yen(x.amount)}</strong></div><p class="feature-muted">${esc(x.date)} ・ ${esc(paymentNames[x.payment]||'その他')} ・ ${esc(x.memo||'メモなし')}</p><div class="feature-row-actions"><button class="smallbtn" data-search-edit="${esc(x.id)}">編集</button></div></div>`).join('')+(list.length>100?'<p class="feature-muted">先頭100件を表示しています。条件を絞ってください。</p>':''):'<p class="muted">該当する記録はありません。</p>';
 $('searchResults').querySelectorAll('[data-search-edit]').forEach(b=>b.onclick=()=>openEdit(b.dataset.searchEdit));
}
for(const id of ['searchText','searchCategory','searchFrom','searchTo'])bind(id,renderSearch,'input');
bind('searchClear',()=>{for(const id of ['searchText','searchFrom','searchTo'])$(id).value='';$('searchCategory').value='';renderSearch()});
// Keep legacy goal savings, and track each new contribution by person.
const previousRenderGoals=renderGoals;
renderGoals=function(){
 previousRenderGoals();
 $('goalList').querySelectorAll('.goal-card').forEach((card,i)=>{
 const goal=extra.goals[i];if(!goal)return;
 const contributions=Array.isArray(goal.contributions)?goal.contributions:[];
 const self=contributions.filter(c=>c.person==='self').reduce((n,c)=>n+c.amount,0);
 const partner=contributions.filter(c=>c.person==='partner').reduce((n,c)=>n+c.amount,0);
 const legacy=Math.max(0,goal.saved-self-partner);
 const p=document.createElement('p');p.className='feature-muted';p.textContent='自分が貯金した金額：'+yen(self)+(legacy?'（以前の記録 '+yen(legacy)+' は内訳未設定）':'');
 card.querySelector('.goal-track').insertAdjacentElement('afterend',p);
 // Contributions entered here always belong to the current user; no selector needed.
 });
 // Existing button listeners run before this capture listener; capture the value before it is cleared.
 $('goalList').querySelectorAll('[data-goal-save]').forEach(b=>b.addEventListener('click',()=>{
 const i=Number(b.dataset.goalSave),card=b.closest('.goal-card'),input=card?.querySelector('[data-goal-input]');
 const amount=Number(input?.value),person='self';
 if(!safeInt(amount))return;
 const goal=extra.goals[i];if(!goal)return;
 goal.contributions??=[];goal.contributions.push({person,amount,date:dateKey(new Date())});persist();
 },true));
};
const previousRenderCouple=renderCouple;
renderCouple=function(){previousRenderCouple();renderSettlement()};
const previousRender=render;
render=function(){previousRender();renderBudgets();renderRecurring();renderSearch()};
const previousRenderStats=renderStats;
renderStats=function(){previousRenderStats();renderBudgets()};
const previousRenderCategories2=renderCategories;
renderCategories=function(){previousRenderCategories2();updateCategoryMenus()};
// Render on first load, and after import/recovery where original render is invoked.
updateCategoryMenus();renderBudgets();renderRecurring();renderSearch();renderSettlement();renderGoals();

renderCategories();renderGoals();renderQuick();toggleSplit();renderCouple();renderMemory();
})();
