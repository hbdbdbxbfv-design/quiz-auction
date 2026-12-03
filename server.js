const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));

const rooms = new Map();
const makeCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
const safe = (s, n=24) => String(s || "").trim().replace(/[<>]/g, "").slice(0,n);

function publicState(room) {
  return {
    code: room.code, status: room.status, questionIndex: room.questionIndex,
    total: room.questions.length, question: room.questions[room.questionIndex] || null,
    players: [...room.players.values()].map(p => ({
      id:p.id, nick:p.nick, balance:p.balance, score:p.score,
      connected:p.connected, isWinner:p.id===room.winnerId
    })),
    highestBid: room.highestBid, leaderNick: room.leaderId ? room.players.get(room.leaderId)?.nick : null,
    winnerNick: room.winnerId ? room.players.get(room.winnerId)?.nick : null,
    auctionEndsAt: room.auctionEndsAt, result: room.lastResult,
    message: room.message
  };
}
function broadcast(room) { io.to(room.code).emit("state", publicState(room)); }
function parseQuiz(raw) {
  const lines = raw.replace(/\r/g,"").split("\n").map(x=>x.trim()).filter(Boolean);
  const qs=[]; let cur=null;
  for (const line of lines) {
    const qmatch = line.match(/^(?:\d+[\).:-]\s*)?(?:Savol:\s*)?(.+\?)$/i);
    const opt = line.match(/^([ABCD])[\).:-]\s*(.+)$/i);
    const ans = line.match(/^(?:Answers?|Javob|To'g'ri javob)\s*:\s*(?:\d+\s*[-.)]\s*)?([ABCD])/i);
    if (qmatch && !opt && !ans) {
      if (cur && cur.options.length===4 && cur.answer) qs.push(cur);
      cur={text:line.replace(/^\d+[\).:-]\s*/,"").replace(/^Savol:\s*/i,""), options:[], answer:null};
    } else if (opt && cur) {
      cur.options.push({key:opt[1].toUpperCase(), text:opt[2]});
    } else if (ans && cur) {
      cur.answer=ans[1].toUpperCase();
    } else if (cur && !cur.answer && cur.options.length===0) {
      cur.text += " " + line;
    }
  }
  if (cur && cur.options.length===4 && cur.answer) qs.push(cur);
  // Alternative block parser supports a question line followed by A-D options and "Answers: 1-A".
  if (!qs.length) {
    const blocks = raw.replace(/\r/g,"").split(/\n\s*\n/);
    for (const b of blocks) {
      const ls=b.split("\n").map(x=>x.trim()).filter(Boolean);
      const opts=ls.map(x=>x.match(/^([ABCD])[\).:-]\s*(.+)$/i)).filter(Boolean);
      const am=b.match(/(?:Answers?|Javob)\s*:\s*(?:\d+\s*[-.)]\s*)?([ABCD])/i);
      if (ls.length && opts.length===4 && am) {
        const text=ls.find(x=>!/^([ABCD])[\).:-]/i.test(x) && !/(Answers?|Javob)\s*:/i.test(x));
        if(text) qs.push({text:text.replace(/^\d+[\).:-]\s*/,""),options:opts.map(m=>({key:m[1].toUpperCase(),text:m[2]})),answer:am[1].toUpperCase()});
      }
    }
  }
  return qs;
}
function finishAuction(room) {
  if (room.status !== "auction") return;
  room.status = "answer";
  room.winnerId = room.leaderId;
  if (room.winnerId) {
    const p=room.players.get(room.winnerId);
    p.balance -= room.highestBid;
    room.message = `${p.nick} auksionda g‘olib bo‘ldi. Telefonda javobni tanlang.`;
  } else room.message = "Taklif bo‘lmadi. Savolni administrator o‘tkazib yuborishi mumkin.";
  room.auctionEndsAt=null;
  broadcast(room);
}
function startAuction(room) {
  room.status="auction"; room.highestBid=0; room.leaderId=null; room.winnerId=null;
  room.lastResult=null; room.message="Auksion boshlandi!";
  room.auctionEndsAt=Date.now()+20000;
  broadcast(room);
  room.timer=setTimeout(()=>finishAuction(room),20000);
}
io.on("connection", socket => {
  socket.on("host:create", ({questions}, cb) => {
    if (!Array.isArray(questions) || !questions.length) return cb?.({error:"Avval test faylini yuklang."});
    const code=makeCode();
    const room={code,hostId:socket.id,questions,players:new Map(),status:"lobby",questionIndex:0,
      highestBid:0,leaderId:null,winnerId:null,auctionEndsAt:null,lastResult:null,message:"Ishtirokchilar kutilmoqda."};
    rooms.set(code,room); socket.join(code);
    cb?.({code}); broadcast(room);
  });
  socket.on("player:join", ({code,nick}, cb) => {
    code=safe(code,8).toUpperCase(); nick=safe(nick,20);
    const room=rooms.get(code);
    if(!room) return cb?.({error:"Xona topilmadi. Kodni tekshiring."});
    if(!nick) return cb?.({error:"Nickname kiriting."});
    if([...room.players.values()].some(p=>p.nick.toLowerCase()===nick.toLowerCase())) return cb?.({error:"Bu nickname band."});
    const p={id:socket.id,nick,balance:100,score:0,connected:true};
    room.players.set(socket.id,p); socket.join(code); socket.data.room=code;
    cb?.({ok:true,code}); broadcast(room);
  });
  socket.on("host:start", ({code}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id || !r.players.size) return;
    r.questionIndex=0; startAuction(r);
  });
  socket.on("host:next", ({code}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(r.questionIndex+1>=r.questions.length){r.status="finished";r.message="O‘yin yakunlandi!";broadcast(r);return;}
    r.questionIndex++; startAuction(r);
  });
  socket.on("host:skip", ({code}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(r.status==="auction" && r.timer) clearTimeout(r.timer);
    r.status="reveal"; r.lastResult={skipped:true}; r.message="Savol o‘tkazib yuborildi."; broadcast(r);
  });
  socket.on("bid", ({code,step}) => {
    const r=rooms.get(code), p=r?.players.get(socket.id);
    if(!r || !p || r.status!=="auction" || ![1,2,3].includes(Number(step))) return;
    const next=r.highestBid+Number(step);
    if(next>25 || next>p.balance) return socket.emit("notice","Taklif 25 balldan oshmasligi va balansingizdan ko‘p bo‘lmasligi kerak.");
    r.highestBid=next; r.leaderId=socket.id; r.message=`Eng yuqori taklif: ${next} ball.`;
    broadcast(r);
  });
  socket.on("answer", ({code,key}) => {
    const r=rooms.get(code), p=r?.players.get(socket.id);
    if(!r || !p || r.status!=="answer" || r.winnerId!==socket.id || !["A","B","C","D"].includes(key)) return;
    const q=r.questions[r.questionIndex], correct=key===q.answer;
    if(correct){ const reward=Math.ceil(r.highestBid*1.5); p.balance+=reward; p.score+=1; }
    r.status="reveal"; r.lastResult={nick:p.nick,selected:key,correct,correctAnswer:q.answer,bid:r.highestBid,
      change:correct?Math.ceil(r.highestBid*1.5)-r.highestBid:-r.highestBid};
    r.message=correct?"To‘g‘ri javob!":"Noto‘g‘ri javob.";
    broadcast(r);
  });
  socket.on("host:close", ({code}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(r.timer) clearTimeout(r.timer); rooms.delete(code); io.to(code).emit("closed"); 
  });
  socket.on("disconnect", () => {
    for(const r of rooms.values()){
      if(r.hostId===socket.id){r.message="Administrator uzildi.";broadcast(r);}
      const p=r.players.get(socket.id); if(p){p.connected=false;broadcast(r);}
    }
  });
});
const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`Quiz Auction running on ${PORT}`));