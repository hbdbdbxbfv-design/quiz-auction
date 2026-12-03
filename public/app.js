const socket=io();
const $=id=>document.getElementById(id);
let role=null, code=null, myId=null, state=null, parsedQuestions=[];
function show(id){["home","hostSetup","joinPanel","game"].forEach(x=>$(x).classList.toggle("hidden",x!==id));}
function toast(t){$("toast").textContent=t;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",2800)}
$("hostBtn").onclick=()=>show("hostSetup"); $("joinBtn").onclick=()=>show("joinPanel");
$("file").onchange=async e=>{const f=e.target.files[0];if(f)$("quizText").value=await f.text();};
function parse(raw){
 const blocks=raw.replace(/\r/g,"").split(/\n\s*\n/);let out=[];
 for(const block of blocks){
  const lines=block.split("\n").map(x=>x.trim()).filter(Boolean);
  if(!lines.length)continue;
  let ans=null,opts=[];
  for(const l of lines){let a=l.match(/^(?:Answers?|Javob|To'g'ri javob)\s*:\s*(?:\d+\s*[-.)]\s*)?([ABCD])/i);if(a)ans=a[1].toUpperCase();let o=l.match(/^([ABCD])[\).:-]\s*(.+)$/i);if(o)opts.push({key:o[1].toUpperCase(),text:o[2]});}
  let q=lines.find(l=>!/^([ABCD])[\).:-]/i.test(l)&&!/(Answers?|Javob)\s*:/i.test(l));
  if(q&&opts.length===4&&ans)out.push({text:q.replace(/^\d+[\).:-]\s*/,""),options:opts,answer:ans});
 }
 return out;
}
$("createBtn").onclick=()=>{
 parsedQuestions=parse($("quizText").value);
 $("parseInfo").textContent=`Aniqlangan savollar: ${parsedQuestions.length}`;
 if(!parsedQuestions.length){toast("Savollar formati noto‘g‘ri. Namunaga qarang.");return;}
 socket.emit("host:create",{questions:parsedQuestions},res=>{if(res.error){toast(res.error);return;}role="host";code=res.code;show("game");$("roomCode").textContent=code;$("roleLabel").textContent="ADMINISTRATOR";});
};
$("enterBtn").onclick=()=>{
 const c=$("roomInput").value.trim().toUpperCase(),n=$("nickInput").value.trim();
 socket.emit("player:join",{code:c,nick:n},res=>{if(res.error){$("joinError").textContent=res.error;return;}role="player";code=res.code;show("game");$("roomCode").textContent=code;$("roleLabel").textContent=n;});
};
socket.on("connect",()=>myId=socket.id);
socket.on("notice",toast);socket.on("closed",()=>{toast("Xona yopildi.");show("home");});
socket.on("state",s=>{state=s;render();});
function render(){
 if(!state)return;
 $("roomCode").textContent=state.code;
 const q=state.question;
 $("qCount").textContent=q?`SAVOL ${state.questionIndex+1} / ${state.total}`:"";
 $("qText").textContent=q?q.text:"Ishtirokchilar kutilmoqda";
 $("options").innerHTML=q?q.options.map(o=>`<div class="option" id="opt${o.key}"><b>${o.key})</b> ${esc(o.text)}</div>`).join(""):"";
 $("players").innerHTML=state.players.map(p=>`<div class="player ${p.id===state.leaderId?'leader':''}"><span>${esc(p.nick)} ${p.id===state.leaderId?'👑':''}<br><small>${p.connected?'Onlayn':'Uzilgan'}</small></span><b>${p.balance} ball</b></div>`).join("")||'<p class="muted">Hali ishtirokchi yo‘q.</p>';
 $("ranking").innerHTML=[...state.players].sort((a,b)=>b.balance-a.balance).map((p,i)=>`<div class="player"><span>${i+1}. ${esc(p.nick)}</span><b>${p.balance}</b></div>`).join("");
 const status=$("gameStatus"),act=$("actionBox");
 if(state.status==="lobby"){
  status.innerHTML=`<span class="pill">KUTISH XONASI</span><p>${state.players.length} ishtirokchi qo‘shildi</p>`;
  act.innerHTML=role==="host"?'<button class="primary" id="startGame" '+(!state.players.length?'disabled':'')+'>O‘yinni boshlash</button>':'<p class="muted">Administrator o‘yinni boshlashini kuting.</p>';
  if($("startGame"))$("startGame").onclick=()=>socket.emit("host:start",{code});
 }else if(state.status==="auction"){
  status.innerHTML=`<span class="pill">AUKSION DAVOM ETMOQDA</span><div class="stat">${state.highestBid} BALL</div><p>Yetakchi: <b>${esc(state.leaderNick||"Hozircha yo‘q")}</b></p><p class="muted">Takliflar 20 soniya davom etadi. Maksimal taklif: 25 ball.</p>`;
  act.innerHTML=role==="player"?`<p>Sizning balansingiz: <b>${myPlayer()?.balance??0} ball</b></p><div class="bidrow"><button class="gold" id="b1">+1</button><button class="gold" id="b2">+2</button><button class="gold" id="b3">+3</button></div>`: '<p class="muted">Ishtirokchilar takliflarini kuzating.</p><button class="secondary" id="skip">Auksionni yakunlash</button>';
  [1,2,3].forEach(n=>{const el=$("b"+n);if(el)el.onclick=()=>socket.emit("bid",{code,step:n});});
  if($("skip"))$("skip").onclick=()=>socket.emit("host:skip",{code});
 }else if(state.status==="answer"){
  status.innerHTML=`<span class="pill">JAVOB BERISH</span><p>G‘olib: <b class="leader">${esc(state.winnerNick||"—")}</b></p><p>Taklif: <b>${state.highestBid} ball</b></p>`;
  if(role==="player"&&myId===state.players.find(p=>p.isWinner)?.id){
   act.innerHTML='<p class="success">Siz g‘olibsiz! Javobni telefoningizdan tanlang.</p><div class="options">'+q.options.map(o=>`<button class="option" data-answer="${o.key}">${o.key}) ${esc(o.text)}</button>`).join("")+'</div>';
   act.querySelectorAll("[data-answer]").forEach(b=>b.onclick=()=>{if(confirm("Javobni tasdiqlaysizmi?"))socket.emit("answer",{code,key:b.dataset.answer});});
  }else act.innerHTML='<p class="muted">G‘olib ishtirokchi javob tanlayapti.</p>';
 }else if(state.status==="reveal"){
  if(state.result&&!state.result.skipped){
   const r=state.result; q.options.forEach(o=>{const el=$("opt"+o.key);if(el&&o.key===r.correctAnswer)el.classList.add("correct");else if(el&&o.key===r.selected)el.classList.add("wrong");});
   status.innerHTML=`<span class="pill">NATIJA</span><h2 class="${r.correct?'success':'errorText'}">${r.correct?'TO‘G‘RI JAVOB!':'NOTO‘G‘RI JAVOB'}</h2><p>${esc(r.nick)} • To‘g‘ri javob: <b>${r.correctAnswer}</b></p><div class="stat">${r.change>0?'+':''}${r.change} ball</div>`;
  }else status.innerHTML='<h2>Savol o‘tkazib yuborildi</h2>';
  act.innerHTML=role==="host"?`<button class="primary" id="next">${state.questionIndex+1>=state.total?'Natijalarni yakunlash':'Keyingi savol'}</button><button class="danger" id="close" style="margin-left:8px">Xonani yopish</button>`:'<p class="muted">Keyingi savol kutilmoqda.</p>';
  if($("next"))$("next").onclick=()=>socket.emit("host:next",{code});
  if($("close"))$("close").onclick=()=>{if(confirm("O‘yinni yopasizmi?"))socket.emit("host:close",{code});};
 }else if(state.status==="finished"){
  status.innerHTML='<h2>🏆 O‘YIN YAKUNLANDI</h2><p>Yakuniy reyting o‘ng tomonda.</p>';
  act.innerHTML=role==="host"?'<button class="danger" id="close">Xonani yopish</button>':'<p>Administrator o‘yinni yakunladi.</p>';
  if($("close"))$("close").onclick=()=>socket.emit("host:close",{code});
 }
}
function myPlayer(){return state?.players.find(p=>p.id===myId)}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
// Direct entry links: /host for administrator, /join for participants.
if (location.pathname === "/host") show("hostSetup");
else if (location.pathname === "/join") show("joinPanel");
