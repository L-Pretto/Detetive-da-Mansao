// Detetive da Mansão — cliente web
const $ = id => document.getElementById(id);
const EMOJI = ['🎖️','🩺','📚','🟣','🧢','🌸'];
const EMOJI_ALT = ['⚓','🔭','👑','💉','🌼','✝️'];
const DICE_SKINS = [
  {id:'classico',name:'Clássico',bg:'#f5f0e0',pip:'#222',level:1},
  {id:'esmeralda',name:'Esmeralda',bg:'#0e6b4a',pip:'#eafff3',level:3},
  {id:'rubi',name:'Rubi',bg:'#8b1e2d',pip:'#ffe9ec',level:5},
  {id:'safira',name:'Safira',bg:'#1d3f8f',pip:'#e6efff',level:7},
  {id:'ametista',name:'Ametista',bg:'#5b2a86',pip:'#f3e8ff',level:9},
  {id:'presente',name:'Dados Presente 🎄',bg:'#141414',pip:'#d4af37',level:11},
  {id:'ouro',name:'Ouro Maciço',bg:'#d4af37',pip:'#3a2c00',level:14},
  {id:'obsidiana',name:'Obsidiana',bg:'#1a1a22',pip:'#c0c8ff',level:17},
  {id:'lendario',name:'Lendário',bg:'linear-gradient(135deg,#7b2d8b,#d4af37)',pip:'#fff',level:20},
];
const MONTH_THEMES = ['Ano Novo 🎆','Carnaval 🎭','Outono 🍂','Páscoa 🐰','Dia das Mães 💐','Festa Junina 🌽','Inverno ❄️','Dia dos Pais 👔','Primavera 🌻','Halloween 🎃','Black Friday 🛍️','Natal 🎄'];
const CASES = [
  {id:'caso1',name:'Caso 1 — O Jantar Interrompido',victim:'O anfitrião caiu durante o jantar.',board:0,charSet:0,bots:2,difficulty:'facil',dice:1},
  {id:'caso2',name:'Caso 2 — Silêncio na Biblioteca',victim:'Um grito, depois nada. Só o relógio marcando meia-noite.',board:0,charSet:0,bots:3,difficulty:'medio',dice:1},
  {id:'caso3',name:'Caso 3 — Noite no Hotel',victim:'Um hóspede sumiu da Suíte Presidencial.',board:2,charSet:1,bots:3,difficulty:'medio',dice:2},
  {id:'caso4',name:'Caso 4 — O Baile Vitoriano',victim:'A valsa parou. Alguém não levantou mais.',board:1,charSet:1,bots:4,difficulty:'dificil',dice:1},
  {id:'caso5',name:'Caso 5 — Segredo do Casarão',victim:'O coronel guardava um segredo. Alguém quis calar ele.',board:3,charSet:0,bots:5,difficulty:'dificil',dice:2},
];
const ACHIEVEMENTS = [
  {id:'primeira',name:'Primeira investigação',desc:'Jogue 1 partida',check:p=>p.games>=1},
  {id:'vencedor',name:'Detetive de verdade',desc:'Vença 1 partida',check:p=>p.wins>=1},
  {id:'serial',name:'Caçador de culpados',desc:'Vença 5 partidas',check:p=>p.wins>=5},
  {id:'lenda',name:'Lenda da mansão',desc:'Vença 15 partidas',check:p=>p.wins>=15},
  {id:'palpiteiro',name:'Palpiteiro',desc:'Faça 25 palpites',check:p=>p.suggestions>=25},
  {id:'corajoso',name:'Corajoso',desc:'Faça 5 acusações finais',check:p=>p.accusations>=5},
  {id:'casos',name:'Arquivo fechado',desc:'Resolva os 5 casos',check:p=>Object.keys(p.casesDone).length>=5},
  {id:'social',name:'Mesa cheia',desc:'Jogue uma partida multiplayer com amigos',check:p=>p.multiplayer>=1},
  {id:'nivel10',name:'Meio caminho',desc:'Chegue ao nível 10 do passe',check:p=>levelOf(p)>=10},
  {id:'nivel20',name:'Passe completo',desc:'Chegue ao nível 20 do passe',check:p=>levelOf(p)>=20},
];

function loadProfile(){
  try{ return Object.assign({xp:0,games:0,wins:0,suggestions:0,accusations:0,multiplayer:0,casesDone:{},diceSkin:'classico',name:''}, JSON.parse(localStorage.getItem('detetiveProfile')||'{}')); }
  catch(e){ return {xp:0,games:0,wins:0,suggestions:0,accusations:0,multiplayer:0,casesDone:{},diceSkin:'classico',name:''}; }
}
let profile = loadProfile();
const saveProfile = () => localStorage.setItem('detetiveProfile', JSON.stringify(profile));
const levelOf = p => Math.min(20, 1 + Math.floor(p.xp/100));
const xpInLevel = p => p.xp % 100;

let session = null; // {code, token}
let state = null;
let es = null;
let rewardedGame = null;
let sheetMarks = {}; // cardId -> 'out'

function show(id){ ['home','lobby','game'].forEach(s=>$(s).classList.toggle('hidden', s!==id)); }
function esc(s){ return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
const cardName = id => state?.cards.find(c=>c.id===id)?.name || id;

async function api(path, body){
  const r = await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(j.error||'Erro de conexão.');
  return j;
}
async function act(action, extra={}){
  try{ await api('/api/action',{code:session.code,token:session.token,action,...extra}); }
  catch(e){ alert(e.message); }
}
function connect(code, token){
  session={code,token};
  localStorage.setItem('detetiveSession',JSON.stringify(session));
  if(es) es.close();
  es = new EventSource(`/api/events?code=${code}&token=${token}`);
  es.onmessage = ev => { state = JSON.parse(ev.data); render(); };
  es.onerror = () => { /* EventSource reconecta sozinho */ };
}
function leave(){
  if(es) es.close(); es=null; session=null; state=null;
  localStorage.removeItem('detetiveSession');
  show('home'); renderHome();
}

// ---------- HOME ----------
function dieHtml(value, skinId){
  const skin = DICE_SKINS.find(s=>s.id===skinId)||DICE_SKINS[0];
  const pos = {1:[[50,50]],2:[[28,28],[72,72]],3:[[25,25],[50,50],[75,75]],4:[[28,28],[72,28],[28,72],[72,72]],5:[[25,25],[75,25],[50,50],[25,75],[75,75]],6:[[28,22],[72,22],[28,50],[72,50],[28,78],[72,78]]}[value]||[];
  return `<div class="die" style="background:${skin.bg}">${pos.map(([x,y])=>`<span class="pip" style="left:${x}%;top:${y}%;background:${skin.pip}"></span>`).join('')}</div>`;
}
function renderHome(){
  const lvl=levelOf(profile);
  $('profileBar').textContent = `Nv. ${lvl} · ${profile.wins} vitória(s)`;
  $('playerName').value = profile.name||'';
  const month = new Date().getMonth();
  $('passInfo').innerHTML = `
    <p><b>Tema do mês: ${MONTH_THEMES[month]}</b></p>
    <p>Nível ${lvl}/20 — ${lvl>=20?'passe completo! 🎉':`${xpInLevel(profile)}/100 XP pro próximo nível`}</p>
    <div class="progress"><div style="width:${lvl>=20?100:xpInLevel(profile)}%"></div></div>
    <p class="muted">Ganhe XP jogando: terminar partida +30, vencer +70, resolver caso +50. Cada nível libera skins de dados no guarda-roupa.</p>`;
  $('achievements').innerHTML = ACHIEVEMENTS.map(a=>{
    const done=a.check(profile);
    return `<div class="achRow"><span>${done?'✅':'🔒'} <b>${a.name}</b><br><span class="muted">${a.desc}</span></span></div>`;
  }).join('');
  $('wardrobe').innerHTML = `<div class="skinGrid">${DICE_SKINS.map(s=>{
    const unlocked=lvl>=s.level;
    return `<div class="skin ${profile.diceSkin===s.id?'equipped':''}">
      ${dieHtml(5,s.id)}<div>${s.name}</div>
      <div class="muted">${unlocked?(profile.diceSkin===s.id?'Equipado':''):'Nv. '+s.level}</div>
      ${unlocked&&profile.diceSkin!==s.id?`<button data-skin="${s.id}">Equipar</button>`:''}
    </div>`;
  }).join('')}</div>`;
  document.querySelectorAll('[data-skin]').forEach(b=>b.onclick=()=>{profile.diceSkin=b.dataset.skin;saveProfile();renderHome();});
  $('cases').innerHTML = CASES.map(c=>`
    <button class="caseBtn" data-case="${c.id}">${profile.casesDone[c.id]?'✅':'📁'} <b>${c.name}</b><br><span class="muted">${c.victim}</span></button>`).join('');
  document.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>{
    const c=CASES.find(x=>x.id===b.dataset.case);
    createRoom({board:c.board,charSet:c.charSet,bots:c.bots,difficulty:c.difficulty,dice:c.dice,caseId:c.id}, true);
  });
}
function myName(){
  const n=$('playerName').value.trim()||'Jogador';
  profile.name=n; saveProfile(); return n;
}
async function createRoom(config, autoStart=false){
  $('homeError').textContent='';
  try{
    const r=await api('/api/create',{name:myName(),config});
    connect(r.code,r.token);
    if(autoStart) setTimeout(()=>act('start'),400);
  }catch(e){ $('homeError').textContent=e.message; }
}
$('btnCreate').onclick=()=>createRoom({
  board:+$('cfgBoard').value, charSet:+$('cfgChars').value, dice:+$('cfgDice').value,
  bots:+$('cfgBots').value, difficulty:$('cfgDiff').value,
});
$('btnJoin').onclick=async()=>{
  $('homeError').textContent='';
  try{
    const r=await api('/api/join',{name:myName(),code:$('joinCode').value.trim().toUpperCase()});
    connect(r.code,r.token);
  }catch(e){ $('homeError').textContent=e.message; }
};
$('btnLeaveLobby').onclick=leave;
$('btnLeaveGame').onclick=leave;
$('btnStart').onclick=()=>act('start');
$('btnCopy').onclick=()=>{ $('shareLink').select(); navigator.clipboard?.writeText($('shareLink').value); $('btnCopy').textContent='✅ Link copiado!'; };

// ---------- RENDER ----------
function render(){
  if(!state) return;
  if(state.phase==='lobby') return renderLobby();
  renderGame();
}
function renderLobby(){
  show('lobby');
  $('lobbyCode').textContent=state.code;
  $('shareLink').value=`${location.origin}${location.pathname}?sala=${state.code}`;
  const humans=state.players.length;
  $('lobbyPlayers').innerHTML=state.players.map(p=>`<div class="playerRow"><span>${esc(p.name)}${p.id===state.hostId?' 👑':''}</span><span class="muted">${p.connected?'online':'offline'}</span></div>`).join('')
    + (state.config.bots?`<p class="muted">+ ${state.config.bots} bot(s) (${state.config.difficulty}) entram ao começar. Mínimo de 3 na mesa.</p>`:'<p class="muted">Sem bots: precisa de pelo menos 3 amigos.</p>');
  const isHost=state.meId===state.hostId;
  $('btnStart').style.display=isHost?'':'none';
  $('lobbyHint').textContent=isHost?'Quando todo mundo entrar, aperta começar.':'Esperando quem criou a sala começar...';
}
function tokenEmoji(p){ return (state.config.charSet===1?EMOJI_ALT:EMOJI)[p.character]||'♟️'; }
function renderGame(){
  show('game');
  const me=state.players.find(p=>p.id===state.meId);
  const turn=state.players.find(p=>p.id===state.turnId);
  const myTurn=turn&&me&&turn.id===me.id;
  // status
  let status='';
  if(state.phase==='finished'){
    const w=state.players.find(p=>p.id===state.winner);
    status=`🏆 <b>${esc(w?.name||'')}</b> venceu! Era ${cardName(state.solution.suspect)}, com ${cardName(state.solution.weapon)}, em ${cardName(state.solution.room)}.`;
    rewardOnce(me);
  } else if(state.turnPhase==='awaitRefute'){
    const r=state.players.find(p=>p.id===state.pendingRefute.playerId);
    status = r.id===me?.id ? '🃏 Você pode refutar o palpite! Escolha a carta pra mostrar.' : `⏳ ${esc(r.name)} está refutando o palpite...`;
  } else if(myTurn){
    status = {awaitRoll:'🎲 Sua vez! Role o dado.',awaitMove:'👣 Toque numa casa dourada pra andar (ou entre num cômodo).',awaitAction:'🔍 Faça um palpite, acuse ou encerre a vez.'}[state.turnPhase]||'Sua vez!';
  } else status=`⏳ Vez de <b>${esc(turn?.name||'')}</b> (${esc(turn?.characterName||'')})...`;
  $('statusBar').innerHTML=status+`<div class="muted">${esc(state.boardName)} · Sala ${state.code} · Você é ${esc(me?.characterName||'')}</div>`;

  renderBoard(me,myTurn);
  $('diceRow').innerHTML=state.dice.map(d=>dieHtml(d,profile.diceSkin)).join('');
  renderActions(me,myTurn);
  $('notice').classList.toggle('hidden',!state.privateNotice);
  if(state.privateNotice) $('notice').textContent='🔔 '+state.privateNotice;
  $('myHand').innerHTML=state.myHand.map(id=>`<span class="chip">${esc(cardName(id))}</span>`).join('')||'<span class="muted">Sem cartas.</span>';
  renderSheet();
  $('players').innerHTML=state.players.map(p=>`
    <div class="playerRow"><span><span class="dot" style="background:${p.color}"></span>${tokenEmoji(p)} <b>${esc(p.name)}</b> · ${esc(p.characterName)}${p.isBot?' 🤖':''}${p.eliminated?' ❌':''}</span>
    <span>${p.id===state.turnId?'<span class="turnMark">▶ vez</span>':''} <span class="muted">${p.handCount} cartas</span></span></div>`).join('');
  $('log').innerHTML=state.log.map(l=>`<div>${esc(l.text)}</div>`).join('');
  $('log').scrollTop=$('log').scrollHeight;
  maybeRefuteModal(me);
}
function renderBoard(me,myTurn){
  const board=$('board'); board.innerHTML='';
  const reachableCells=new Map(), reachableRooms=new Set();
  if(myTurn&&state.turnPhase==='awaitMove') for(const r of state.reachable){
    if(r.kind==='cell') reachableCells.set(r.x+','+r.y,r); else reachableRooms.add(r.room);
  }
  const roomOf=(x,y)=>{ for(let i=0;i<9;i++){const [rx,ry,w,h]=state.roomRects[i]; if(x>=rx&&x<rx+w&&y>=ry&&y<ry+h) return i;} return -1; };
  for(let y=0;y<state.grid;y++) for(let x=0;x<state.grid;x++){
    const r=roomOf(x,y);
    const cell=document.createElement('div');
    cell.className='cell'+(r!==-1?' room'+(r%2?' roomAlt':''):'');
    if(r!==-1){
      const [rx,ry,w,h]=state.roomRects[r];
      if(x===rx+Math.floor(w/2)&&y===ry+Math.floor(h/2)) cell.innerHTML=`<span class="roomLabel">${esc(state.rooms[r])}</span>`;
      if(reachableRooms.has(r)){ cell.classList.add('reachable'); if(x===rx&&y===ry) cell.innerHTML+='<span class="enter">Entrar</span>';
        cell.onclick=()=>act('move',{dest:{kind:'room',room:r}}); }
    } else if(reachableCells.has(x+','+y)){
      cell.classList.add('reachable');
      cell.onclick=()=>act('move',{dest:{kind:'cell',x,y}});
    }
    // tokens
    const here=state.players.filter(p=>p.pos.type==='cell'&&p.pos.x===x&&p.pos.y===y);
    if(r!==-1){
      const [rx,ry,w,h]=state.roomRects[r];
      if(x===rx&&y===ry) here.push(...state.players.filter(p=>p.pos.type==='room'&&p.pos.room===r));
    }
    if(here.length){
      const wrap=document.createElement('div'); wrap.className='tokens';
      wrap.innerHTML=here.map(p=>`<span class="token" title="${esc(p.name)}" style="background:${p.color}">${tokenEmoji(p)}</span>`).join('');
      cell.appendChild(wrap);
    }
    board.appendChild(cell);
  }
}
function renderActions(me,myTurn){
  const box=$('actions'); box.innerHTML='';
  if(state.phase==='finished'){
    box.innerHTML='<button class="primary" onclick="location.reload()">Voltar ao início</button>';
    return;
  }
  if(!myTurn||!me||me.eliminated) return;
  const add=(label,fn,primary)=>{const b=document.createElement('button');b.textContent=label;if(primary)b.className='primary';b.onclick=fn;box.appendChild(b);};
  if(state.turnPhase==='awaitRoll'){
    add(state.config.dice===2?'🎲 Rolar os dados':'🎲 Rolar o dado',()=>act('roll'),true);
    if(me.pos.type==='room'&&[0,2,6,8].includes(me.pos.room)) add('🚪 Passagem secreta',()=>act('secret'));
    add('⚖️ Acusação final',()=>accuseModal());
  }
  if(state.turnPhase==='awaitMove') add('Ficar onde estou',()=>act('stay'));
  if(state.turnPhase==='awaitAction'){
    if(me.pos.type==='room'&&!state.suggestedThisTurn) add(`🔍 Palpite em ${state.rooms[me.pos.room]}`,()=>suggestModal(),true);
    add('⚖️ Acusação final',()=>accuseModal());
    add('Encerrar vez ➡️',()=>act('end'),!(me.pos.type==='room'&&!state.suggestedThisTurn));
  }
}
function renderSheet(){
  const known=new Set([...state.myHand,...state.mySeen]);
  const groups=[['suspect','Suspeitos'],['weapon','Armas'],['room','Cômodos']];
  $('sheet').innerHTML=groups.map(([type,label])=>`<h4>${label}</h4>`+
    state.cards.filter(c=>c.type===type).map(c=>{
      const cls=known.has(c.id)?'known':(sheetMarks[c.id]==='out'?'out':'');
      const mark=known.has(c.id)?'✅':(sheetMarks[c.id]==='out'?'✖️':'⬜');
      return `<div class="sheetRow ${cls}" data-card="${c.id}"><span>${esc(c.name)}</span><span>${mark}</span></div>`;
    }).join('')).join('');
  document.querySelectorAll('.sheetRow').forEach(row=>row.onclick=()=>{
    const id=row.dataset.card;
    sheetMarks[id]=sheetMarks[id]==='out'?undefined:'out';
    renderSheet();
  });
}
// ---------- Modais ----------
function openModal(title,bodyHtml,buttons){
  $('modalTitle').textContent=title; $('modalBody').innerHTML=bodyHtml;
  const box=$('modalButtons'); box.innerHTML='';
  buttons.forEach(([label,fn,primary])=>{const b=document.createElement('button');b.textContent=label;if(primary)b.className='primary';b.onclick=()=>{closeModal();fn&&fn();};box.appendChild(b);});
  $('modal').classList.remove('hidden');
}
function closeModal(){ $('modal').classList.add('hidden'); }
function selectHtml(id,type){
  return `<select id="${id}">${state.cards.filter(c=>c.type===type).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>`;
}
function suggestModal(){
  const me=state.players.find(p=>p.id===state.meId);
  openModal('🔍 Fazer palpite',`
    <p>Em <b>${esc(state.rooms[me.pos.room])}</b>, eu sugiro que foi:</p>
    <label>Suspeito</label>${selectHtml('selSuspect','suspect')}
    <label>Arma</label>${selectHtml('selWeapon','weapon')}`,
    [['Cancelar',null],['Fazer palpite',()=>{profile.suggestions++;saveProfile();act('suggest',{suspect:$('selSuspect').value,weapon:$('selWeapon').value});},true]]);
}
function accuseModal(){
  openModal('⚖️ Acusação final',`
    <p class="muted">⚠️ Se errar, você sai da disputa! Só acuse quando tiver certeza.</p>
    <label>Suspeito</label>${selectHtml('selSuspect','suspect')}
    <label>Arma</label>${selectHtml('selWeapon','weapon')}
    <label>Cômodo</label>${selectHtml('selRoom','room')}`,
    [['Cancelar',null],['ACUSAR!',()=>{profile.accusations++;saveProfile();act('accuse',{suspect:$('selSuspect').value,weapon:$('selWeapon').value,room:$('selRoom').value});},true]]);
}
let refuteShownFor=null;
function maybeRefuteModal(me){
  if(state.turnPhase!=='awaitRefute'||!state.pendingRefute||state.pendingRefute.playerId!==me?.id) return;
  const key=JSON.stringify(state.pendingRefute.suggestion)+state.log.length;
  if(refuteShownFor===key) return;
  refuteShownFor=key;
  const s=state.pendingRefute.suggestion;
  openModal('🃏 Refutar palpite',`
    <p>Sugeriram: <b>${esc(cardName(s.suspect))}</b>, com <b>${esc(cardName(s.weapon))}</b>, em <b>${esc(cardName(s.room))}</b>.</p>
    <p>Escolha uma carta sua pra mostrar (só quem palpitou vai ver):</p>
    ${state.pendingRefute.options.map(id=>`<button class="big" data-refute="${id}">${esc(cardName(id))}</button>`).join('')}`,
    []);
  document.querySelectorAll('[data-refute]').forEach(b=>b.onclick=()=>{closeModal();act('refute',{cardId:b.dataset.refute});});
}
function rewardOnce(me){
  const key=state.code+'-'+state.startedAt;
  if(rewardedGame===key||!me) return;
  rewardedGame=key;
  profile.games++; profile.xp+=30;
  const humans=state.players.filter(p=>!p.isBot).length;
  if(humans>1) profile.multiplayer++;
  if(state.winner===me.id){
    profile.wins++; profile.xp+=70;
    if(state.config.caseId){ profile.casesDone[state.config.caseId]=true; profile.xp+=50; }
  }
  saveProfile();
  $('profileBar').textContent=`Nv. ${levelOf(profile)} · ${profile.wins} vitória(s)`;
}

// ---------- Início ----------
renderHome();
const params=new URLSearchParams(location.search);
if(params.get('sala')) $('joinCode').value=params.get('sala').toUpperCase();
try{
  const saved=JSON.parse(localStorage.getItem('detetiveSession')||'null');
  if(saved&&saved.code&&saved.token) connect(saved.code,saved.token);
}catch(e){}
