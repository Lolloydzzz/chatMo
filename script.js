import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,createUserWithEmailAndPassword,signInWithEmailAndPassword,onAuthStateChanged,signOut} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getFirestore,doc,setDoc,getDoc,getDocs,addDoc,updateDoc,deleteDoc,collection,query,where,orderBy,onSnapshot,serverTimestamp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {firebaseConfig} from "./firebase-config.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EMOJI=['❤️','😂','😮','😢','👍','🔥'];
const auth=getAuth(initializeApp(firebaseConfig)),db=getFirestore();
let me=null,friends={},requests=[],groups={},msgs=[],active=null,replyTo=null,tab='chats',signup=false;
let pending=null,subs=[],friendSubs={},msgSub=null,beat=null;

const hue=id=>{let h=0;for(const c of id)h=(h*31+c.charCodeAt(0))%40;return `hsl(${255+h} 65% 55%)`};
const av=(id,name,cls='',on=false)=>`<div class="av ${cls} ${on?'on':''}" style="background:${hue(id)}">${esc((name||'?')[0].toUpperCase())}</div>`;
const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),2500)};
const setTheme=t=>{document.documentElement.dataset.theme=t;localStorage.setItem('chatmo_theme',t)};
setTheme(localStorage.getItem('chatmo_theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
const isOnline=u=>u?.lastSeen&&Date.now()-u.lastSeen.toMillis()<75000;
const dmId=o=>'d_'+[me.id,o].sort().join('_');
const otherOf=k=>k.slice(2).split('_').find(x=>x!==me.id);
const nameOf=id=>id===me.id?'You':(friends[id]?.name||'Member');

/* ---------- Sign in ---------- */
const showAuth=w=>{['authChoose','googleForm','phoneForm'].forEach(i=>$('#'+i).classList.toggle('hidden',i!==w));$('#authErr').textContent=''};
const err=e=>{const m={'auth/invalid-credential':'Wrong phone number or password.','auth/email-already-in-use':'That number already has an account.','auth/weak-password':'Password needs at least 6 characters.','auth/popup-closed-by-user':'Google sign in was closed.'};$('#authErr').textContent=m[e.code]||e.message;showAuth($('#authChoose').classList.contains('hidden')&&!$('#phoneForm').classList.contains('hidden')?'phoneForm':'authChoose')};
$('#btnPhone').onclick=()=>showAuth('phoneForm');
document.querySelectorAll('.back').forEach(b=>b.onclick=()=>showAuth('authChoose'));
$('#googleForm').remove();
$('#btnGoogle').onclick=async()=>{try{await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){err(e)}};
$('#toggleMode').onclick=()=>{signup=!signup;['pName','pUser'].forEach(i=>{$('#'+i).classList.toggle('hidden',!signup);$('#'+i).required=signup});
  $('#phoneTitle').textContent=$('#phoneSubmit').textContent=signup?'Create account':'Sign in';
  $('#toggleMode').textContent=signup?'Have an account? Sign in':'New here? Create an account'};
$('#phoneForm').onsubmit=async e=>{e.preventDefault();
  const email=$('#pPhone').value.replace(/\D/g,'')+'@chatmo.app',pass=$('#pPass').value;
  try{
    if(signup){pending={name:$('#pName').value.trim(),username:$('#pUser').value.trim().toLowerCase().replace(/[^a-z0-9_]/g,'')};await createUserWithEmailAndPassword(auth,email,pass)}
    else await signInWithEmailAndPassword(auth,email,pass);
  }catch(e){pending=null;err(e)}};

async function ensureProfile(u){
  const ref=doc(db,'users',u.uid);if((await getDoc(ref)).exists())return;
  let name=pending?.name||u.displayName||'ChatMo user',un=pending?.username||(u.email||'user').split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g,'');
  if(!(await getDocs(query(collection(db,'users'),where('username','==',un)))).empty)un+=Math.floor(100+Math.random()*900);
  await setDoc(ref,{name,username:un,bio:'Hey, I am using ChatMo!',note:'',lastSeen:serverTimestamp()});pending=null;
}
onAuthStateChanged(auth,async u=>{
  if(!u){stop();$('#app').classList.add('hidden');$('#auth').classList.remove('hidden');showAuth('authChoose');return}
  await ensureProfile(u);start(u);
});
function stop(){subs.forEach(f=>f());subs=[];Object.values(friendSubs).forEach(f=>f());friendSubs={};msgSub?.();clearInterval(beat);me=null;friends={};groups={};active=null}

/* ---------- Live data ---------- */
function start(u){
  $('#auth').classList.add('hidden');$('#app').classList.remove('hidden');
  const ping=()=>updateDoc(doc(db,'users',u.uid),{lastSeen:serverTimestamp()}).catch(()=>{});
  ping();beat=setInterval(()=>{ping();renderList()},30000);
  subs.push(onSnapshot(doc(db,'users',u.uid),s=>{me={id:u.uid,...s.data()};$('#meBtn').innerHTML=av('me',me.name,'sm');renderNotes()}));
  subs.push(onSnapshot(collection(db,'users',u.uid,'friends'),s=>{
    const ids=s.docs.map(d=>d.id);
    ids.filter(i=>!friendSubs[i]).forEach(i=>friendSubs[i]=onSnapshot(doc(db,'users',i),d=>{friends[i]={id:i,...d.data()};renderNotes();renderList()}));
    Object.keys(friendSubs).filter(i=>!ids.includes(i)).forEach(i=>{friendSubs[i]();delete friendSubs[i];delete friends[i]});renderList()}));
  subs.push(onSnapshot(collection(db,'users',u.uid,'requests'),s=>{requests=s.docs.map(d=>({id:d.id,...d.data()}));renderList()}));
  subs.push(onSnapshot(query(collection(db,'chats'),where('members','array-contains',u.uid)),s=>{
    groups={};s.docs.forEach(d=>{if(d.data().type==='group')groups[d.id]={id:d.id,...d.data()}});renderList()}));
}

/* ---------- Render ---------- */
$('#themeBtn').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));renderList()});
function renderNotes(){
  if(!me)return;
  let h=`<button class="note-item" data-me="1"><div class="bubble ${me.note?'':'add'}">${esc(me.note||'Add note')}</div>${av('me',me.name)}<span>Your note</span></button>`;
  Object.values(friends).filter(f=>f.note).forEach(f=>h+=`<button class="note-item" data-id="${f.id}"><div class="bubble">${esc(f.note)}</div>${av(f.id,f.name,'',isOnline(f))}<span>${esc(f.name)}</span></button>`);
  $('#notes').innerHTML=h;
  $('#notes').querySelectorAll('.note-item').forEach(el=>el.onclick=()=>el.dataset.me?editNote():openChat(dmId(el.dataset.id)));
}
function renderList(){
  if(!me)return;let h='';const fl=Object.values(friends),on=fl.filter(isOnline);
  const row=(k,id,n,sub,o)=>`<button class="row ${k===active?'sel':''}" data-open="${k}">${av(id,n,'',o)}<div><strong>${esc(n)}</strong><small>${esc(sub)}</small></div></button>`;
  if(tab==='chats'){
    h+=`<div class="sect">Online now (${on.length})</div>`+on.map(f=>row(dmId(f.id),f.id,f.name,f.bio,true)).join('');
    h+=`<div class="sect">Other chats</div>`+fl.filter(f=>!isOnline(f)).map(f=>row(dmId(f.id),f.id,f.name,f.bio,false)).join('')
      +Object.values(groups).map(g=>row(g.id,g.id,g.name,g.members.length+' members',false)).join('');
  }else{
    h+=`<button class="btn add-row" id="addFriend">＋ Add friend</button>`;
    if(requests.length)h+=`<div class="sect">Friend requests</div>`+requests.map(r=>`<div class="row">${av(r.id,r.name)}<div class="grow"><strong>${esc(r.name)}</strong></div><button class="mini" data-acc="${r.id}">Accept</button></div>`).join('');
    h+=`<div class="sect">Your friends (${fl.length})</div>`+fl.map(f=>row(dmId(f.id),f.id,f.name,f.bio,isOnline(f))).join('');
  }
  const el=$('#list');el.innerHTML=h;
  el.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openChat(b.dataset.open));
  el.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>accept(b.dataset.acc));
  $('#addFriend')&&($('#addFriend').onclick=addFriend);
  if(active)refreshHead();
}

/* ---------- Chat ---------- */
const isGroup=k=>k?.startsWith('g_');
function refreshHead(){
  const g=isGroup(active),f=g?null:friends[otherOf(active)];if(!g&&!f)return;
  const name=g?groups[active]?.name||'Group':f.name,on=!g&&isOnline(f);
  $('#roomAv').outerHTML=av(active,name,'sm',on).replace('class="av','id="roomAv" class="av');
  $('#roomName').textContent=name;$('#roomSub').textContent=g?(groups[active]?.members.length||0)+' members':(on?'Online':'Offline');
  $('#slapBtn').classList.toggle('hidden',g);
}
async function openChat(k){
  active=k;replyTo=null;$('#replyBar').classList.add('hidden');
  if(!isGroup(k))await setDoc(doc(db,'chats',k),{type:'dm',members:[me.id,otherOf(k)]},{merge:true});
  $('#empty').classList.add('hidden');$('#room').classList.remove('hidden');$('#app').classList.add('open');
  refreshHead();msgSub?.();let first=true;
  msgSub=onSnapshot(query(collection(db,'chats',k,'messages'),orderBy('at')),s=>{
    msgs=s.docs.map(d=>({id:d.id,...d.data()}));renderMsgs();
    if(!first&&s.docChanges().some(c=>c.type==='added'&&c.doc.data().slap&&c.doc.data().from!==me.id))shake();first=false;
  });renderList();
}
$('#backBtn').onclick=()=>$('#app').classList.remove('open');
function renderMsgs(){
  $('#msgs').innerHTML=msgs.map(m=>{
    if(m.slap)return `<div class="event">${m.from===me.id?'You slapped them':esc(nameOf(m.from))+' slapped you'} ✋</div>`;
    const out=m.from===me.id,q=m.reply&&msgs.find(x=>x.id===m.reply),cnt={};
    Object.values(m.reacts||{}).forEach(e=>cnt[e]=(cnt[e]||0)+1);const rs=Object.entries(cnt);
    return `<div class="msg ${out?'out':''}">${isGroup(active)&&!out?`<div class="who">${esc(nameOf(m.from))}</div>`:''}
      <div class="bub">${q?`<div class="quote">${esc(nameOf(q.from))}: ${esc(q.text.slice(0,60))}</div>`:''}${esc(m.text)}</div>
      ${rs.length?`<div class="reacts">${rs.map(([e,n])=>`<span>${e}${n>1?' '+n:''}</span>`).join('')}</div>`:''}
      <div class="acts"><button data-r="${m.id}">😊</button><button data-q="${m.id}">↩</button></div></div>`}).join('');
  const b=$('#msgs');
  b.querySelectorAll('[data-q]').forEach(x=>x.onclick=()=>setReply(x.dataset.q));
  b.querySelectorAll('[data-r]').forEach(x=>x.onclick=e=>{e.stopPropagation();picker(x)});
  b.scrollTop=b.scrollHeight;
}
function picker(btn){
  document.querySelectorAll('.picker').forEach(p=>p.remove());
  const p=document.createElement('div');p.className='picker';p.innerHTML=EMOJI.map(e=>`<button>${e}</button>`).join('');
  btn.closest('.msg').appendChild(p);
  p.querySelectorAll('button').forEach(b=>b.onclick=()=>updateDoc(doc(db,'chats',active,'messages',btn.dataset.r),{['reacts.'+me.id]:b.textContent}));
}
document.addEventListener('click',()=>document.querySelectorAll('.picker').forEach(p=>p.remove()));
function setReply(id){replyTo=id;const m=msgs.find(x=>x.id===id);$('#replyText').textContent=`Replying to ${nameOf(m.from)}: ${m.text}`;$('#replyBar').classList.remove('hidden');$('#msgInput').focus()}
$('#replyX').onclick=()=>{replyTo=null;$('#replyBar').classList.add('hidden')};
$('#sendForm').onsubmit=async e=>{e.preventDefault();const text=$('#msgInput').value.trim();if(!text)return;
  $('#msgInput').value='';const r=replyTo;$('#replyX').onclick();
  await addDoc(collection(db,'chats',active,'messages'),{from:me.id,text,reply:r||null,reacts:{},at:serverTimestamp()})};
const shake=()=>{const r=$('#room');r.classList.remove('shake');void r.offsetWidth;r.classList.add('shake')};
$('#slapBtn').onclick=async()=>{await addDoc(collection(db,'chats',active,'messages'),{from:me.id,slap:true,at:serverTimestamp()});toast('Slapped!')};

/* ---------- Dialogs ---------- */
function dialog(html,ok){const d=$('#dlg');d.innerHTML=`<form class="stack">${html}<div class="btns"><button type="button" class="link" id="dx">Cancel</button><button class="btn">Save</button></div></form>`;
  $('#dx').onclick=()=>d.close();d.querySelector('form').onsubmit=async e=>{e.preventDefault();await ok();d.close()};d.showModal()}
const editNote=()=>dialog(`<h3>Your note</h3><input id="nIn" maxlength="60" value="${esc(me.note||'')}" placeholder="Share a thought with friends">`,()=>updateDoc(doc(db,'users',me.id),{note:$('#nIn').value.trim()}));
$('#meBtn').onclick=()=>{
  dialog(`<h3>Your profile</h3><input id="pn" maxlength="24" value="${esc(me.name)}"><input id="pb" maxlength="90" value="${esc(me.bio||'')}" placeholder="Bio"><small>Username: @${esc(me.username)}</small><button type="button" class="link" id="lo">Log out</button>`,
    ()=>updateDoc(doc(db,'users',me.id),{name:$('#pn').value.trim()||me.name,bio:$('#pb').value.trim()}));
  $('#lo').onclick=()=>{$('#dlg').close();signOut(auth)};
};
function addFriend(){dialog(`<h3>Add friend</h3><input id="fu" placeholder="Their username">`,async()=>{
  const u=$('#fu').value.trim().toLowerCase().replace('@','');
  const s=await getDocs(query(collection(db,'users'),where('username','==',u)));
  if(s.empty)return toast('No user with that username');
  const t=s.docs[0];if(t.id===me.id)return toast('That is you');if(friends[t.id])return toast('Already friends');
  await setDoc(doc(db,'users',t.id,'requests',me.id),{name:me.name,at:serverTimestamp()});toast('Friend request sent')})}
async function accept(id){
  await setDoc(doc(db,'users',me.id,'friends',id),{at:serverTimestamp()});
  await setDoc(doc(db,'users',id,'friends',me.id),{at:serverTimestamp()});
  await deleteDoc(doc(db,'users',me.id,'requests',id));toast('Friend added')}
$('#groupBtn').onclick=()=>{
  const list=Object.values(friends).map(f=>`<label><input type="checkbox" value="${f.id}"> ${esc(f.name)}</label>`).join('');
  dialog(`<h3>New group chat</h3><input id="gn" maxlength="30" placeholder="Group name" required><div class="pick">${list||'Add friends first.'}</div>`,async()=>{
    const m=[...document.querySelectorAll('.pick input:checked')].map(i=>i.value),name=$('#gn').value.trim();
    if(!name||!m.length)return toast('Add a name and pick friends');
    const k='g_'+Math.random().toString(36).slice(2,10);
    await setDoc(doc(db,'chats',k),{type:'group',name,members:[me.id,...m]});openChat(k)})};