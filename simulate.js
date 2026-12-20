// Teste local: sobe o servidor, entra com 2 jogadores humanos + 1 bot e joga turnos.
const { spawn } = require('child_process');
const PORT = 3456;
const BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function post(path, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(path + ': ' + (j.error || r.status));
  return j;
}
async function state(code, token) {
  const r = await fetch(`${BASE}/api/state?code=${code}&token=${token}`);
  return r.json();
}

(async () => {
  const server = spawn('node', ['server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT }, stdio: 'pipe' });
  try {
    await sleep(600);
    const host = await post('/api/create', { name: 'Leo', config: { board: 0, charSet: 0, dice: 1, bots: 1, difficulty: 'medio' } });
    console.log('Sala criada:', host.code);
    const guest = await post('/api/join', { name: 'Mariana', code: host.code });
    console.log('Segundo jogador entrou.');
    await post('/api/action', { code: host.code, token: host.token, action: 'start' });
    await sleep(300);

    let sHost = await state(host.code, host.token);
    let sGuest = await state(host.code, guest.token);
    console.log('Jogadores:', sHost.players.map(p => `${p.name} (${p.characterName})`).join(', '));
    console.log('Cartas do Leo:', sHost.myHand.length, '| Cartas da Mariana:', sGuest.myHand.length);
    // privacidade: estado de um não pode conter a mão do outro nem a solução
    const rawHost = JSON.stringify(sHost);
    if (rawHost.includes('"hand":') || rawHost.includes('"solution":{')) throw new Error('VAZOU informação privada!');
    const overlap = sHost.myHand.filter(id => sGuest.myHand.includes(id));
    if (overlap.length) throw new Error('Cartas duplicadas entre jogadores!');
    console.log('Privacidade OK: mãos separadas, solução escondida.');

    const players = [{ ...host, name: 'Leo' }, { ...guest, name: 'Mariana' }];
    let actions = 0, suggestions = 0, refutes = 0;
    for (let step = 0; step < 200 && actions < 40; step++) {
      const s = await state(host.code, host.token);
      if (s.phase === 'finished') { console.log('Partida terminou. Vencedor:', s.players.find(p => p.id === s.winner)?.name); break; }
      // quem refuta?
      if (s.turnPhase === 'awaitRefute') {
        const refuter = players.find(p => p.playerId === s.pendingRefute.playerId);
        if (refuter) {
          const sr = await state(host.code, refuter.token);
          await post('/api/action', { code: host.code, token: refuter.token, action: 'refute', cardId: sr.pendingRefute.options[0] });
          refutes++; actions++; console.log(`${refuter.name} refutou o palpite.`);
        } else await sleep(900); // bot refuta
        continue;
      }
      const actor = players.find(p => p.playerId === s.turnId);
      if (!actor) { await sleep(900); continue; } // vez do bot
      const sa = await state(host.code, actor.token);
      const me = sa.players.find(p => p.id === actor.playerId);
      if (sa.turnPhase === 'awaitRoll') {
        await post('/api/action', { code: host.code, token: actor.token, action: 'roll' });
        console.log(`${actor.name} rolou o dado.`);
      } else if (sa.turnPhase === 'awaitMove') {
        const dest = sa.reachable.find(r => r.kind === 'room') || sa.reachable[0];
        if (dest) { await post('/api/action', { code: host.code, token: actor.token, action: 'move', dest }); console.log(`${actor.name} andou${dest.kind === 'room' ? ' e entrou em ' + sa.rooms[dest.room] : ''}.`); }
        else await post('/api/action', { code: host.code, token: actor.token, action: 'stay' });
      } else if (sa.turnPhase === 'awaitAction') {
        if (me.pos.type === 'room' && !sa.suggestedThisTurn) {
          await post('/api/action', { code: host.code, token: actor.token, action: 'suggest', suspect: 's0', weapon: 'w0' });
          suggestions++; console.log(`${actor.name} fez um palpite.`);
        } else {
          await post('/api/action', { code: host.code, token: actor.token, action: 'end' });
          console.log(`${actor.name} encerrou a vez.`);
        }
      }
      actions++;
      await sleep(150);
    }
    const sFinal = await state(host.code, host.token);
    console.log(`\nResumo: ${actions} ações humanas, ${suggestions} palpites, ${refutes} refutações humanas.`);
    console.log('Últimas linhas do registro:');
    sFinal.log.slice(-5).forEach(l => console.log(' -', l.text));
    if (actions < 10 || suggestions < 1) throw new Error('Poucas ações executadas — algo travou.');
    console.log('\n✅ TESTE PASSOU: dois jogadores na mesma sala jogando turnos com bot.');
  } finally {
    server.kill();
  }
})().catch(e => { console.error('❌ TESTE FALHOU:', e.message); process.exit(1); });
