
/* NAVALHA — camada funcional (fecho SITIDY): conta real Supabase, reserva/encomenda/chat
   ligados ao Supabase partilhado (site=navalha) com registo local de reserva se o RLS
   ainda não tiver o slug. Design/textos aprovados intactos. */
(function(){
  // sessão antiga local sem token real não conta como login
  if(!sbLogado()){user=null;localStorage.removeItem('nav_user');}
  else{try{user=JSON.parse(localStorage.getItem('nav_user')||'null')}catch(e){user=null}
       if(!user||user.email!==sbEmail())user={name:(sbEmail().split('@')[0]||'Cliente'),email:sbEmail()};}
  refreshAcc();
  function localMsgs(){try{return JSON.parse(localStorage.getItem('nav_msgs')||'[]')}catch(e){return[]}}
  window.login=async function(){
    const name=$('aName').value.trim(),email=$('aEmail').value.trim().toLowerCase(),pass=$('aPass').value;
    if(!name||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||pass.length<6)return toast('Preencha nome, e-mail válido e senha (mín. 6).');
    try{
      let ok=false;
      try{ok=await sbAuth(email,pass,false);}catch(e){ok=await sbAuth(email,pass,true,name,'');}
      if(!ok)return toast('Conta criada. Confirme no seu e-mail e depois entre.');
      user={name,email};localStorage.setItem('nav_user',JSON.stringify(user));refreshAcc();closeSheet();
      toast('Bem-vindo, '+name.split(' ')[0]+'.');
      if(pending){const p=pending;pending=null;p();}
    }catch(e){toast('Não foi possível entrar: '+e.message);}
  };
  window.logout=function(){user=null;sbSair();localStorage.removeItem('nav_user');refreshAcc();closeSheet();toast('Sessão terminada.');};
  window.openAccount=function(msg){
    if(user&&sbLogado()){
      const mine=records().filter(r=>r.who===user.email);
      openSheet(`<div class="body"><h3>A minha conta</h3><p style="color:#d8c3c6">${esc(user.name)} · ${esc(user.email)}</p>
      <h3 style="font-size:18px;margin-top:20px">Reservas e encomendas</h3><div id="histBox">
      ${mine.length?mine.map(r=>`<div class="hist"><strong>${esc(r.type)} — ${esc(r.item)}</strong><br>${esc(r.when)} · ${fmt(r.price)}${r.num?'<br><span style="color:#c99aa0">'+esc(r.num)+'</span>':''}</div>`).join(''):'<p style="color:#d8c3c6">Ainda não tem reservas nem encomendas.</p>'}</div>
      <h3 style="font-size:18px;margin-top:20px">Chat com a NAVALHA</h3><div id="chatHistNav" style="color:#d8c3c6"></div>
      <label>A sua mensagem</label><textarea id="chatTxtNav" rows="2" placeholder="Olá! Quero saber…"></textarea>
      <button class="btn" style="width:100%" onclick="sendChatNav()">Enviar mensagem</button>
      <p style="margin-top:16px"><button class="btn ghost" onclick="logout()">Sair</button></p></div>`);
      paintChat();mergeOrders();return;
    }
    openSheet(`<div class="body"><h3>Entrar / criar conta</h3>${msg?`<p style="color:#d8c3c6;margin-bottom:10px">${esc(msg)}</p>`:''}
    <label>Nome</label><input id="aName" placeholder="O seu nome">
    <label>E-mail</label><input id="aEmail" type="email" placeholder="nome@email.com">
    <label>Senha</label><input id="aPass" type="password" placeholder="••••••••">
    <button class="btn" style="width:100%" onclick="login()">Continuar</button></div>`);
  };
  async function mergeOrders(){try{const rows=await sbMyOrders();if(!rows||!rows.length)return;
    const box=$('histBox');if(!box)return;
    box.innerHTML=rows.map(r=>`<div class="hist"><strong>${esc(r.order_number)}</strong><br>${esc((r.items||[]).map(i=>i.nome).join(', '))} · ${fmt(r.total)} · ${esc(r.status)}</div>`).join('');
  }catch(e){}}
  function paintChat(){const h=$('chatHistNav');if(!h)return;
    const local=localMsgs().filter(m=>m.who===user.email);
    h.innerHTML=local.length?local.map(m=>`<div class="hist"><strong>Você:</strong> ${esc(m.txt)}</div>`).join(''):'<p>Ainda sem mensagens.</p>';
    sbChatLoad().then(rows=>{if(rows&&rows.length&&$('chatHistNav'))$('chatHistNav').innerHTML=rows.map(r=>`<div class="hist"><strong>${r.sender==='admin'?'NAVALHA':'Você'}:</strong> ${esc(String(r.message).replace(/^[^:]+:\s/,''))}</div>`).join('');}).catch(()=>{});
  }
  window.sendChatNav=async function(){
    const t=$('chatTxtNav').value.trim();if(!t)return toast('Escreva a mensagem.');
    const a=localMsgs();a.push({who:user.email,txt:t,at:new Date().toISOString()});localStorage.setItem('nav_msgs',JSON.stringify(a));
    $('chatTxtNav').value='';paintChat();
    try{await sbChatSend(t);toast('Mensagem enviada. Obrigado.');paintChat();}
    catch(e){queuePending({tipo:'chat',texto:t,erro:e.message});toast('Mensagem guardada neste aparelho. Envio pendente — tentamos outra vez ao abrir o site.');}
  };
  window.saveBooking=async function(id){
    if(!user||!sbLogado()){pending=()=>flow('svc',id);openAccount('Entre ou crie conta para continuar.');return;}
    const it=services.find(x=>x.id===id);const d=$('fDate').value,t=$('fTime').value;
    if(!d)return toast('Escolha o dia.');
    if(new Date(d+'T'+t+':00')<=new Date())return toast('Escolha um dia e hora futuros.');
    const rec={type:'Reserva',item:it.name,price:it.price,when:d+' às '+t,who:user.email,barber:$('fBarber').value,note:$('fNote').value};
    pushRecord(rec);closeSheet();
    try{const n=await sbSaveOrder({name:user.name,email:user.email,phone:'',address:'Reserva na loja',pay:'Na loja',
      items:[{nome:'Reserva: '+it.name+' — '+d+' '+t,qty:1,preco:it.price}],total:it.price,
      notes:'Reserva '+d+' '+t+' · Barbeiro: '+rec.barber+(rec.note?' · '+rec.note:'')});
      const a=records();const r=a.find(x=>x.type==='Reserva'&&x.when===rec.when&&x.who===rec.who);if(r){r.num=n;localStorage.setItem('nav_records',JSON.stringify(a));}
      toast(`Reserva confirmada: ${it.name}, ${d} às ${t}.`);
    }catch(e){queuePending({tipo:'reserva',rec:rec,erro:e.message});
      toast('Reserva guardada neste aparelho. O envio para a loja ficou pendente — tentamos outra vez ao abrir o site.');}
  };
  window.saveOrder=async function(id){
    if(!user||!sbLogado()){pending=()=>flow('prod',id);openAccount('Entre ou crie conta para continuar.');return;}
    const it=products.find(x=>x.id===id);const q=Math.min(10,Math.max(1,+$('fQty').value||1));
    const phone=$('fPhone').value.trim();
    if(phone.replace(/\D/g,'').length<9)return toast('Indique um número válido.');
    const del=$('fDel').value.includes('Matola')?250:$('fDel').value.includes('Maputo')?150:0;
    const total=it.price*q+del;
    pushRecord({type:'Encomenda',item:`${it.name} × ${q}`,price:total,when:new Date().toLocaleString('pt-MZ'),who:user.email,del:$('fDel').value});
    closeSheet();
    try{await sbSaveOrder({name:user.name,email:user.email,phone:phone,payPhone:phone,address:rec_del(),pay:'M-Pesa/e-Mola',
      items:[{nome:it.name,qty:q,preco:it.price}],total:total,notes:'Entrega: '+delLabel()});
      toast('Encomenda registada. Pagamento pendente — confirmamos no chat.');
    }catch(e){queuePending({tipo:'encomenda',item:it.name,q:q,total:total,phone:phone,erro:e.message});
      toast('Encomenda guardada neste aparelho. O envio para a loja ficou pendente — tentamos outra vez ao abrir o site.');}
    function delLabel(){return del===250?'Entrega — Matola (250 MT)':del===150?'Entrega — Maputo (150 MT)':'Levantar na loja';}
    function rec_del(){return delLabel();}
  };
  window.openAdmin=function(){
    openSheet(`<div class="body"><h3>Área da equipa</h3><p style="color:#d8c3c6;margin-bottom:12px">Acesso protegido da proprietária. Entre com o e-mail admin.</p>
    <label>E-mail admin</label><input id="admEmail" type="email" placeholder="E-mail admin">
    <label>Senha</label><input id="admPass" type="password" placeholder="Senha">
    <button class="btn" style="width:100%" onclick="adminIn()">Entrar</button></div>`);
  };
  window.adminIn=async function(){
    const email=$('admEmail').value.trim().toLowerCase(),pass=$('admPass').value;
    if(email!==SB_ADMIN)return toast('Acesso reservado à proprietária.');
    try{const ok=await sbAuth(email,pass,false);if(!ok)return toast('Não foi possível entrar.');
      user={name:'Admin',email};localStorage.setItem('nav_user',JSON.stringify(user));refreshAcc();
      let html='';
      try{const d=await sbAdminData();
        html='<h3>Reservas e encomendas ('+d.orders.length+')</h3>'+(d.orders.length?d.orders.map(r=>`<div class="hist"><strong>${esc(r.order_number)} — ${esc(r.customer_name)}</strong><br>${esc((r.items||[]).map(i=>i.nome).join(', '))} · ${fmt(r.total)} · ${esc(r.status)}<br><span style="color:#c99aa0">${esc(r.email)} ${esc(r.phone||'')} ${esc(r.notes||'')}</span></div>`).join(''):'<p style="color:#d8c3c6">Sem registos ainda.</p>')
        +'<h3 style="margin-top:20px">Chat ('+d.chat.length+')</h3>'+(d.chat.length?d.chat.map(r=>`<div class="hist"><strong>${esc(r.sender)}:</strong> ${esc(r.message)}</div>`).join(''):'<p style="color:#d8c3c6">Sem mensagens.</p>');
      }catch(e){const a=records();
        html='<h3>Reservas e encomendas neste aparelho</h3>'+(a.length?a.map(r=>`<div class="hist"><strong>${esc(r.type)} — ${esc(r.item)}</strong><br>${esc(r.when)} · ${fmt(r.price)}<br><span style="color:#c99aa0">${esc(r.who)}</span></div>`).join(''):'<p style="color:#d8c3c6">Sem registos ainda.</p>');}
      openSheet(`<div class="body">${html}</div>`);
    }catch(e){toast('E-mail ou senha incorretos.');}
  };
  function queuePending(x){try{var p=JSON.parse(localStorage.getItem('navalha_sb_pendente')||'[]');p.push(x);localStorage.setItem('navalha_sb_pendente',JSON.stringify(p));}catch(e){}}
  window.__navQueue=queuePending;
  (async function flush(){try{var p=JSON.parse(localStorage.getItem('navalha_sb_pendente')||'[]');if(!p.length||!sbLogado())return;
    var rest=[];for(var x of p){try{if(x.tipo==='chat')await sbChatSend(x.texto);
      else await sbSaveOrder({name:(user&&user.name)||'',email:(user&&user.email)||sbEmail(),phone:x.phone||'',address:'Pendente',pay:'Pendente',
        items:[{nome:(x.rec?x.rec.type+' — '+x.rec.item:x.item)||'Pedido',qty:x.q||1,preco:x.total||(x.rec&&x.rec.price)||0}],
        total:x.total||(x.rec&&x.rec.price)||0,notes:'Reenvio pendente'});}catch(e){rest.push(x)}}
    localStorage.setItem('navalha_sb_pendente',JSON.stringify(rest));}catch(e){}})();
})();
