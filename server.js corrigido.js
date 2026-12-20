// Detetive da Mansão — servidor de partidas (sem dependências externas)
// Estado autoritativo: cartas privadas só são enviadas ao dono.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;

const BOARDS = [
  { id:'classica', name:'Mansão Clássica', rooms:['Cozinha','Biblioteca','Sala de Estar','Sala de Bilhar','Porão','Escritório','Estufa','Salão de Festas','Quarto'] },
  { id:'vitoriana', name:'Mansão Vitoriana Noturna', rooms:['Copa','Sala de Música','Jardim de Inverno','Sala de Jogos','Cripta','Gabinete','Orquidário','Salão de Baile','Torre'] },
  { id:'hotel', name:'Hotel Art Déco', rooms:['Restaurante','Bar','Recepção','Sala de Poker','Adega','Escritório do Gerente','Terraço','Salão de Dança','Suíte Presidencial'] },
  { id:'casarao', name:'Casarão Colonial', rooms:['Cozinha Caipira','Varanda','Sala de Visitas','Sala de Costura','Despensa','Escritório do Coronel','Quintal','Salão de Festas','Alcova'] },
];
const CHAR_SETS = [
  ['Coronel Almeida','Dra. Sofia','Professor Ribeiro','Srta. Violeta','Carlos','Dona Clara'],
  ['Capitã Marina','Professor Otávio','Baronesa Lívia','Dr. Renato','Senhorita Clara','Padre Tomás'],
];
const WEAPON_SETS = [
  ['Castiçal','Adaga','Cano de Chumbo','Revólver','Corda','Chave Inglesa'],
  ['Frasco de Veneno','Machado','Espada Antiga','Tesoura de Jardim','Garrafa Quebrada','Pá'],
];
const CHAR_COLORS = ['#c0392b','#2980b9','#27ae60','#8e44ad','#d4ac0d','#e67e22'];
// Retângulos dos 9 cômodos num tabuleiro 13x13 (x,y,largura,altura)
const ROOM_RECTS = [
  [0,0,4,3],[5,0,3,3],[9,0,4,3],
  [0,4,4,3],[5,5,3,3],[9,4,4,3],
  [0,9,4,4],[5,9,3,4],[9,9,4,4],
];
const START_CELLS = [[4,1],[8,1],[1,7],[11,7],[4,11],[8,11]];
const SECRET = {0:8,8:0,2:6,6:2};
const GRID = 13;

const rooms = new Map();
const sseClients = new Map(); // code -> Set<{res, playerId}>

const uid = () => crypto.randomBytes(12).toString('hex');
const roomCode = () => Array.from({length:6},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('');
const shuffle = a => { a=[...a]; for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; };
const cardName = (room,id) => room.cards.find(c=>c.id===id)?.name || id;

function roomAt(x,y){ for(let i=0;i<9;i++){const [rx,ry,w,h]=ROOM_RECTS[i]; if(x>=rx&&x<rx+w&&y>=ry&&y<ry+h) return i;} return -1; }
function adjacentCellsOfRoom(r){
  const [rx,ry,w,h]=ROOM_RECTS[r]; const out=[];
  for(let x=rx-1;x<=rx+w;x++) for(let y=ry-1;y<=ry+h;y++){
    if(x<0||y<0||x>=GRID||y>=GRID) continue;
    if(roomAt(x,y)!==-1) continue;
    // vizinho ortogonal de alguma célula do cômodo
    if([[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>roomAt(x+dx,y+dy)===r)) out.push([x,y]);
  }
  return out;
}
function computeReachable(room, player, steps){
  const occupied = new Set(room.players.filter(p=>p!==player && p.pos.type==='cell').map(p=>p.pos.x+','+p.pos.y));
  const dist = new Map(); const queue=[];
  const seed=(x,y,d)=>{ const k=x+','+y; if(dist.has(k)&&dist.get(k)<=d) return; dist.set(k,d); queue.push([x,y,d]); };
  if(player.pos.type==='cell') seed(player.pos.x,player.pos.y,0);
  else for(const [x,y] of adjacentCellsOfRoom(player.pos.room)) seed(x,y,1);
  const result=[]; const roomsFound=new Set();
  while(queue.length){
    const [x,y,d]=queue.shift();
    if(d>0 && d<=steps && !occupied.has(x+','+y)) result.push({kind:'cell',x,y});
    // entrar em cômodo vizinho custa 1
    if(d<steps){
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const r=roomAt(x+dx,y+dy);
        if(r!==-1 && !(player.pos.type==='room'&&player.pos.room===r) && !roomsFound.has(r)){
          roomsFound.add(r); result.push({kind:'room',room:r});
        }
      }
    }
    if(d>=steps) continue;
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const nx=x+dx, ny=y+dy;
      if(nx<0||ny<0||nx>=GRID||ny>=GRID||roomAt(nx,ny)!==-1) continue;
      seed(nx,ny,d+1);
    }
  }
  // dedupe
  const seen=new Set(); return result.filter(r=>{const k=JSON.stringify(r); if(seen.has(k))return false; seen.add(k); return true;});
}

function buildCards(config){
  const board=BOARDS[config.board]||BOARDS[0];
  const chars=CHAR_SETS[config.charSet]||CHAR_SETS[0];
  const weapons=WEAPON_SETS[config.charSet]||WEAPON_SETS[0];
  const cards=[];
  chars.forEach((n,i)=>cards.push({id:'s'+i,type:'suspect',name:n}));
  weapons.forEach((n,i)=>cards.push({id:'w'+i,type:'weapon',name:n}));
  board.rooms.forEach((n,i)=>cards.push({id:'r'+i,type:'room',name:n}));
  return cards;
}

function log(room,text){ room.log.push({t:Date.now(),text}); if(room.log.length>120) room.log.shift(); }

function publicView(room, me){
  const board=BOARDS[room.config.board]||BOARDS[0];
  return {
    code:room.code, phase:room.phase, config:room.config, boardName:board.name,
    rooms:board.rooms, roomRects:ROOM_RECTS, grid:GRID,
    cards: room.cards, // catálogo público (nomes), sem dizer quem tem o quê
    hostId:room.hostId, meId:me?me.id:null,
    players: room.players.map(p=>({
      id:p.id,name:p.name,isBot:p.isBot,difficulty:p.difficulty||null,
      character:p.character, characterName:p.characterName, color:p.color,
      pos:p.pos, eliminated:p.eliminated, connected:p.isBot||p.connected,
      handCount:p.hand.length,
    })),
    turnId: room.players[room.turnIdx]?.id || null,
    turnPhase: room.turnPhase, dice: room.dice, suggestedThisTurn: room.suggestedThisTurn,
    reachable: (me && room.players[room.turnIdx]===me && room.turnPhase==='awaitMove') ? room.reachable : [],
    pendingRefute: room.pendingRefute ? {
      playerId:room.pendingRefute.playerId,
      suggestion:room.pendingRefute.suggestion,
      options: (me && me.id===room.pendingRefute.playerId) ? room.pendingRefute.options : [],
    } : null,
    lastSuggestion: room.lastSuggestion,
    myHand: me ? me.hand : [],
    mySeen: me ? [...me.seen] : [],
    privateNotice: me ? me.privateNotice : null,
    winner: room.winner, solution: room.phase==='finished' ? room.solution : null,
    log: room.log.slice(-40), startedAt: room.startedAt,
  };
}
function broadcast(room){
  const set=sseClients.get(room.code); if(!set) return;
  for(const c of set){
    const me=room.players.find(p=>p.id===c.playerId);
    try{ c.res.write(`data: ${JSON.stringify(publicView(room,me))}\n\n`); }catch(e){}
  }
}

function startGame(room){
  room.cards=buildCards(room.config);
  const byType=t=>room.cards.filter(c=>c.type===t);
  const sol={ suspect:shuffle(byType('suspect'))[0].id, weapon:shuffle(byType('weapon'))[0].id, room:shuffle(byType('room'))[0].id };
  room.solution=sol;
  const deck=shuffle(room.cards.filter(c=>![sol.suspect,sol.weapon,sol.room].includes(c.id)).map(c=>c.id));
  room.players.forEach((p,i)=>{
    p.hand=[]; p.seen=new Set(); p.eliminated=false; p.privateNotice=null;
    p.character=i; p.characterName=(CHAR_SETS[room.config.charSet]||CHAR_SETS[0])[i]; p.color=CHAR_COLORS[i];
    p.pos={type:'cell',x:START_CELLS[i][0],y:START_CELLS[i][1]};
    p.known=new Set();
  });
  deck.forEach((id,i)=>room.players[i%room.players.length].hand.push(id));
  room.players.forEach(p=>p.hand.forEach(id=>p.known.add(id)));
  room.phase='playing'; room.turnIdx=0; room.turnPhase='awaitRoll';
  room.dice=[]; room.suggestedThisTurn=false; room.pendingRefute=null; room.lastSuggestion=null; room.winner=null;
  room.startedAt=Date.now();
  log(room,'A partida começou! Descubra quem, com o quê e onde.');
  broadcast(room); maybeBot(room);
}

function current(room){ return room.players[room.turnIdx]; }
function endTurn(room){
  room.dice=[]; room.reachable=[]; room.suggestedThisTurn=false; room.pendingRefute=null;
  let guard=0;
  do{ room.turnIdx=(room.turnIdx+1)%room.players.length; guard++; }
  while(current(room).eliminated && guard<=room.players.length);
  room.turnPhase='awaitRoll';
  log(room,`Vez de ${current(room).name} (${current(room).characterName}).`);
  broadcast(room); maybeBot(room);
}
function rollDice(room){
  const n=room.config.dice===2?2:1;
  room.dice=Array.from({length:n},()=>crypto.randomInt(6)+1);
  const total=room.dice.reduce((a,b)=>a+b,0);
  room.reachable=computeReachable(room,current(room),total);
  room.turnPhase='awaitMove';
  log(room,`${current(room).name} rolou ${room.dice.join(' + ')} = ${total}.`);
  broadcast(room);
}
function doMove(room,player,dest){
  if(dest.kind==='room'){ player.pos={type:'room',room:dest.room}; log(room,`${player.name} entrou em ${cardName(room,'r'+dest.room)}.`); }
  else { player.pos={type:'cell',x:dest.x,y:dest.y}; log(room,`${player.name} andou pelo corredor.`); }
  room.reachable=[]; room.turnPhase='awaitAction'; broadcast(room);
}
function doSuggest(room,player,suspect,weapon){
  const roomId='r'+player.pos.room;
  room.suggestedThisTurn=true;
  room.lastSuggestion={by:player.id,suspect,weapon,room:roomId};
  // suspeito citado é trazido pro cômodo
  const idx=parseInt(suspect.slice(1),10);
  const target=room.players.find(p=>p.character===idx);
  if(target) target.pos={type:'room',room:player.pos.room};
  log(room,`${player.name} sugere: ${cardName(room,suspect)}, com ${cardName(room,weapon)}, em ${cardName(room,roomId)}.`);
  // procura quem refuta, em ordem
  const order=[]; for(let i=1;i<room.players.length;i++) order.push(room.players[(room.turnIdx+i)%room.players.length]);
  const refuter=order.find(p=>p.hand.some(id=>[suspect,weapon,roomId].includes(id)));
  if(!refuter){
    log(room,'Ninguém conseguiu refutar o palpite! 👀');
    player.privateNotice='Ninguém refutou seu palpite. Isso é uma pista forte!';
    room.turnPhase='awaitAction'; broadcast(room); maybeBot(room); return;
  }
  const options=refuter.hand.filter(id=>[suspect,weapon,roomId].includes(id));
  room.pendingRefute={playerId:refuter.id,suggesterId:player.id,suggestion:{suspect,weapon,room:roomId},options};
  room.turnPhase='awaitRefute';
  log(room,`${refuter.name} pode refutar...`);
  broadcast(room); maybeBot(room);
}
function doRefute(room,player,cardId){
  const suggester=room.players.find(p=>p.id===room.pendingRefute.suggesterId);
  suggester.seen.add(cardId); suggester.known.add(cardId);
  suggester.privateNotice=`${player.name} te mostrou: ${cardName(room,cardId)}.`;
  log(room,`${player.name} refutou o palpite mostrando uma carta (só ${suggester.name} viu).`);
  room.pendingRefute=null; room.turnPhase='awaitAction';
  broadcast(room); maybeBot(room);
}
function doAccuse(room,player,suspect,weapon,roomId){
  const ok = room.solution.suspect===suspect && room.solution.weapon===weapon && room.solution.room===roomId;
  log(room,`${player.name} ACUSA: ${cardName(room,suspect)}, com ${cardName(room,weapon)}, em ${cardName(room,roomId)}!`);
  if(ok){
    room.phase='finished'; room.winner=player.id;
    log(room,`🎉 ${player.name} acertou tudo e venceu o caso!`);
    broadcast(room); return;
  }
  player.eliminated=true;
  log(room,`❌ ${player.name} errou a acusação e está fora da disputa (mas continua refutando palpites).`);
  const alive=room.players.filter(p=>!p.eliminated);
  if(alive.length===1){
    room.phase='finished'; room.winner=alive[0].id;
    log(room,`🏆 ${alive[0].name} venceu por ser o último detetive em pé!`);
    broadcast(room); return;
  }
  endTurn(room);
}

// ---------- Bots ----------
function botUnknown(room,bot,type){
  return room.cards.filter(c=>c.type===type && !bot.known.has(c.id)).map(c=>c.id);
}
function maybeBot(room){
  if(room.phase!=='playing') return;
  const actor = room.turnPhase==='awaitRefute'
    ? room.players.find(p=>p.id===room.pendingRefute?.playerId)
    : current(room);
  if(!actor || !actor.isBot) return;
  const delay = 650 + crypto.randomInt(500);
  setTimeout(()=>{ try{ botStep(room,actor); }catch(e){ console.error('bot',e); } }, delay);
}
function botStep(room,bot){
  if(room.phase!=='playing') return;
  if(room.turnPhase==='awaitRefute'){
    if(room.pendingRefute?.playerId!==bot.id) return;
    const opts=room.pendingRefute.options;
    // bot difícil mostra a carta que menos entrega (cômodo > arma > suspeito); fácil: aleatória
    const pick = bot.difficulty==='facil' ? opts[crypto.randomInt(opts.length)]
      : (opts.find(o=>o[0]==='r')||opts.find(o=>o[0]==='w')||opts[0]);
    return doRefute(room,bot,pick);
  }
  if(current(room)!==bot) return;
  // acusar se já sabe (ou quase, no difícil)
  const uS=botUnknown(room,bot,'suspect'), uW=botUnknown(room,bot,'weapon'), uR=botUnknown(room,bot,'room');
  const knows = uS.length===1&&uW.length===1&&uR.length===1;
  const almost = bot.difficulty==='dificil' && uS.length+uW.length+uR.length<=4 && crypto.randomInt(2)===0;
  if((knows||almost) && room.turnPhase!=='awaitMove'){
    return doAccuse(room,bot,uS[0],uW[0],uR[0]);
  }
  if(room.turnPhase==='awaitRoll'){
    // passagem secreta se estiver num canto e o outro lado for desconhecido
    if(bot.pos.type==='room' && SECRET[bot.pos.room]!==undefined && uR.includes('r'+SECRET[bot.pos.room]) && crypto.randomInt(2)===0){
      bot.pos={type:'room',room:SECRET[bot.pos.room]};
      log(room,`${bot.name} usou a passagem secreta!`);
      room.turnPhase='awaitAction'; broadcast(room); return maybeBot(room);
    }
    rollDice(room); return maybeBot(room);
  }
  if(room.turnPhase==='awaitMove'){
    const roomDests=room.reachable.filter(r=>r.kind==='room');
    const unknownRooms=roomDests.filter(r=>uR.includes('r'+r.room));
    let dest;
    if(unknownRooms.length) dest=unknownRooms[crypto.randomInt(unknownRooms.length)];
    else if(roomDests.length && bot.difficulty!=='facil') dest=roomDests[crypto.randomInt(roomDests.length)];
    else if(room.reachable.length) dest=room.reachable[crypto.randomInt(room.reachable.length)];
    if(!dest){ room.turnPhase='awaitAction'; broadcast(room); return maybeBot(room); }
    doMove(room,bot,dest); return maybeBot(room);
  }
  if(room.turnPhase==='awaitAction'){
    if(bot.pos.type==='room' && !room.suggestedThisTurn){
      const s=uS.length?uS[crypto.randomInt(uS.length)]:'s'+crypto.randomInt(6);
      const w=uW.length?uW[crypto.randomInt(uW.length)]:'w'+crypto.randomInt(6);
      return doSuggest(room,bot,s,w);
    }
    return endTurn(room);
  }
}

// ---------- HTTP ----------
function sendJson(res,obj,code=200){ res.writeHead(code,{'Content-Type':'application/json'}); res.end(JSON.stringify(obj)); }
function readBody(req){ return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(e){r({})}});}); }
function authPlayer(room,token){ return room?.players.find(p=>p.token===token && !p.isBot); }

const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  try{
    if(url.pathname==='/api/create'&&req.method==='POST'){
      const b=await readBody(req);
      const config={
        board:Math.min(3,Math.max(0,b.config?.board|0)),
        charSet:b.config?.charSet===1?1:0,
        dice:b.config?.dice===2?2:1,
        bots:Math.min(5,Math.max(0,b.config?.bots|0)),
        difficulty:['facil','medio','dificil'].includes(b.config?.difficulty)?b.config.difficulty:'medio',
        caseId:b.config?.caseId||null,
      };
      let code; do{ code=roomCode(); }while(rooms.has(code));
      const host={id:uid(),token:uid(),name:String(b.name||'Jogador').slice(0,20),isBot:false,connected:true,hand:[],seen:new Set(),known:new Set(),eliminated:false,pos:{type:'cell',x:0,y:0},character:0,characterName:'',color:CHAR_COLORS[0],privateNotice:null};
      const room={code,hostId:host.id,players:[host],phase:'lobby',config,cards:buildCards(config),log:[],turnIdx:0,turnPhase:'awaitRoll',dice:[],reachable:[],suggestedThisTurn:false,pendingRefute:null,lastSuggestion:null,winner:null,solution:null,startedAt:null};
      rooms.set(code,room);
      log(room,`${host.name} criou a sala ${code}.`);
      return sendJson(res,{code,token:host.token,playerId:host.id});
    }
    if(url.pathname==='/api/join'&&req.method==='POST'){
      const b=await readBody(req);
      const room=rooms.get(String(b.code||'').toUpperCase().trim());
      if(!room) return sendJson(res,{error:'Sala não encontrada. Confira o código.'},404);
      if(room.phase!=='lobby') return sendJson(res,{error:'Essa partida já começou.'},409);
      if(room.players.filter(p=>!p.isBot).length+room.config.bots>=6) return sendJson(res,{error:'Sala cheia (máx. 6).'},409);
      const p={id:uid(),token:uid(),name:String(b.name||'Jogador').slice(0,20),isBot:false,connected:true,hand:[],seen:new Set(),known:new Set(),eliminated:false,pos:{type:'cell',x:0,y:0},character:0,characterName:'',color:'#888',privateNotice:null};
      room.players.push(p); log(room,`${p.name} entrou na sala.`);
      broadcast(room);
      return sendJson(res,{code:room.code,token:p.token,playerId:p.id});
    }
    if(url.pathname==='/api/state'){
      const room=rooms.get(url.searchParams.get('code')||'');
      if(!room) return sendJson(res,{error:'Sala não encontrada.'},404);
      return sendJson(res,publicView(room,authPlayer(room,url.searchParams.get('token'))));
    }
    if(url.pathname==='/api/events'){
      const room=rooms.get(url.searchParams.get('code')||'');
      if(!room) return sendJson(res,{error:'Sala não encontrada.'},404);
      const me=authPlayer(room,url.searchParams.get('token'));
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
      if(me) me.connected=true;
      const client={res,playerId:me?.id};
      if(!sseClients.has(room.code)) sseClients.set(room.code,new Set());
      sseClients.get(room.code).add(client);
      res.write(`data: ${JSON.stringify(publicView(room,me))}\n\n`);
      const ping=setInterval(()=>{try{res.write(': ping\n\n')}catch(e){}},25000);
      req.on('close',()=>{ clearInterval(ping); sseClients.get(room.code)?.delete(client); if(me){me.connected=false; broadcast(room);} });
      broadcast(room);
      return;
    }
    if(url.pathname==='/api/action'&&req.method==='POST'){
      const b=await readBody(req);
      const room=rooms.get(String(b.code||'').toUpperCase());
      if(!room) return sendJson(res,{error:'Sala não encontrada.'},404);
      const me=authPlayer(room,b.token);
      if(!me) return sendJson(res,{error:'Sessão inválida.'},403);
      const act=b.action;
      if(act==='start'){
        if(me.id!==room.hostId) return sendJson(res,{error:'Só quem criou a sala pode começar.'},403);
        if(room.phase!=='lobby') return sendJson(res,{error:'Já começou.'},409);
        // completa com bots
        const botNames=['Bot Sherlock','Bot Miss Marple','Bot Poirot','Bot Nancy','Bot Columbo'];
        while(room.players.length<Math.min(6,room.players.filter(p=>!p.isBot).length+room.config.bots) || room.players.length<3){
          const i=room.players.filter(p=>p.isBot).length;
          room.players.push({id:uid(),token:null,name:botNames[i%5],isBot:true,difficulty:room.config.difficulty,connected:true,hand:[],seen:new Set(),known:new Set(),eliminated:false,pos:{type:'cell',x:0,y:0},character:0,characterName:'',color:'#888',privateNotice:null});
        }
        startGame(room);
        return sendJson(res,{ok:true});
      }
      if(room.phase!=='playing') return sendJson(res,{error:'Partida não está em andamento.'},409);
      if(act==='refute'){
        if(room.turnPhase!=='awaitRefute'||room.pendingRefute?.playerId!==me.id) return sendJson(res,{error:'Não é você quem refuta agora.'},409);
        if(!room.pendingRefute.options.includes(b.cardId)) return sendJson(res,{error:'Carta inválida.'},400);
        doRefute(room,me,b.cardId); return sendJson(res,{ok:true});
      }
      if(current(room)!==me) return sendJson(res,{error:'Não é sua vez.'},409);
      if(act==='roll'&&room.turnPhase==='awaitRoll'){ rollDice(room); return sendJson(res,{ok:true}); }
      if(act==='secret'&&room.turnPhase==='awaitRoll'&&me.pos.type==='room'&&SECRET[me.pos.room]!==undefined){
        me.pos={type:'room',room:SECRET[me.pos.room]}; room.turnPhase='awaitAction';
        log(room,`${me.name} usou a passagem secreta!`); broadcast(room); return sendJson(res,{ok:true});
      }
      if(act==='move'&&room.turnPhase==='awaitMove'){
        const dest=room.reachable.find(r=>JSON.stringify(r)===JSON.stringify(b.dest));
        if(!dest) return sendJson(res,{error:'Destino inalcançável.'},400);
        doMove(room,me,dest); return sendJson(res,{ok:true});
      }
      if(act==='stay'&&room.turnPhase==='awaitMove'){ room.reachable=[]; room.turnPhase='awaitAction'; broadcast(room); return sendJson(res,{ok:true}); }
      if(act==='suggest'&&room.turnPhase==='awaitAction'&&me.pos.type==='room'&&!room.suggestedThisTurn){
        if(!/^s[0-5]$/.test(b.suspect)||!/^w[0-5]$/.test(b.weapon)) return sendJson(res,{error:'Palpite inválido.'},400);
        doSuggest(room,me,b.suspect,b.weapon); return sendJson(res,{ok:true});
      }
      if(act==='accuse'&&['awaitRoll','awaitAction'].includes(room.turnPhase)){
        if(!/^s[0-5]$/.test(b.suspect)||!/^w[0-5]$/.test(b.weapon)||!/^r[0-8]$/.test(b.room)) return sendJson(res,{error:'Acusação inválida.'},400);
        doAccuse(room,me,b.suspect,b.weapon,b.room); return sendJson(res,{ok:true});
      }
      if(act==='end'&&room.turnPhase==='awaitAction'){ endTurn(room); return sendJson(res,{ok:true}); }
      return sendJson(res,{error:'Ação não permitida agora.'},409);
    }
    // estático
    let file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    file=path.normalize(file).replace(/^(\.\.[/\\])+/, '');
    const full=path.join(PUBLIC,file);
    if(!full.startsWith(PUBLIC)||!fs.existsSync(full)||fs.statSync(full).isDirectory()){
      res.writeHead(404); return res.end('Não encontrado');
    }
    res.writeHead(200,{'Content-Type':MIME[path.extname(full)]||'application/octet-stream'});
    fs.createReadStream(full).pipe(res);
  }catch(e){ console.error(e); sendJson(res,{error:'Erro interno.'},500); }
});
server.listen(PORT,()=>console.log(`Detetive da Mansão rodando na porta ${PORT}`));
