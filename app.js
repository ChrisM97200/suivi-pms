'use strict';
/* ---------- stockage ---------- */
let db; const R=new Map(); let META={};
const idb=(store,mode,fn)=>new Promise((ok,ko)=>{const t=db.transaction(store,mode);const q=fn(t.objectStore(store));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>ko(t.error);});
function openDB(){return new Promise((ok,ko)=>{const q=indexedDB.open('pms',1);q.onupgradeneeded=()=>{q.result.createObjectStore('rec',{keyPath:'id'});q.result.createObjectStore('photos',{keyPath:'id'});q.result.createObjectStore('meta');};q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error);});}
async function loadAll(){(await idb('rec','readonly',s=>s.getAll())).forEach(r=>R.set(r.id,r));META=(await idb('meta','readonly',s=>s.get('meta')))||{};}
const saveMeta=()=>idb('meta','readwrite',s=>{s.put(META,'meta')});
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const now=()=>new Date().toISOString();
async function put(table,data){
  const old=data.id&&R.get(data.id);
  const r={...old,...data,id:data.id||uid(),table,updatedAt:now(),dirty:true};
  r.horodatage=r.horodatage||r.updatedAt; r.auteur=old?old.auteur:(META.nom||'?');
  try{await idb('rec','readwrite',s=>{s.put(r)});}catch(e){alert('ÉCHEC d’enregistrement sur le téléphone : '+e);throw e;}
  R.set(r.id,r); scheduleSync(); return r;
}
const all=(table,pid)=>[...R.values()].filter(r=>r.table===table&&!r.deleted&&(pid===undefined||r.prestation===pid)).sort((a,b)=>a.horodatage<b.horodatage?-1:1);
const get=id=>R.get(id);
const reg=k=>{const r=R.get('reg_'+k);return r&&!r.deleted?r.valeur:DEFAUTS[k];};
const setReg=(k,v)=>put('reglages',{id:'reg_'+k,cle:k,valeur:v});

/* ---------- affichage ---------- */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class Raw{constructor(s){this.s=s}toString(){return this.s}}
const val=v=>Array.isArray(v)?v.map(val).join(''):v instanceof Raw?v.s:(v===false||v==null)?'':esc(v);
const h=(s,...v)=>new Raw(s.reduce((a,p,i)=>a+p+(i<v.length?val(v[i]):''),''));
const $=(s,e=document)=>e.querySelector(s); const $$=(s,e=document)=>[...e.querySelectorAll(s)];
const ACT={};let actN=0;
const on=fn=>{const k='a'+(++actN);ACT[k]=fn;return k;};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled){e.preventDefault();ACT[b.dataset.a]?.(b,e);}});
function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(e._t);e._t=setTimeout(()=>e.hidden=true,3000);}
function modal(content){$('#modal').innerHTML=h`<div>${content}</div>`;$('#modal').hidden=false;}
const closeModal=()=>{$('#modal').hidden=true;$('#modal').innerHTML='';};
function alerte(titre,message,extra,vers){modal(h`<h1 class="nc">⚠ ${titre}</h1><p>${message}</p>${extra||''}<p><button class="primary" data-a="${on(()=>{closeModal();if(vers&&location.hash!==vers)location.hash=vers;else render();})}">J’ai compris</button></p>`);if(navigator.vibrate)navigator.vibrate([200,100,200]);}
const fmtT=d=>new Date(d).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
const fmtD=d=>d?new Date(String(d).length===10?d+'T12:00':d).toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit',year:'numeric'}):'';
const fmtDT=d=>d?new Date(d).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const dur=ms=>{const m=Math.floor(Math.abs(ms)/60000);return (m>=60?Math.floor(m/60)+' h ':'')+String(m%60).padStart(m>=60?2:1,'0')+' min';};
const canWrite=()=>META.role!=='controle'; const isOwner=()=>META.role==='exploitant';
const num=s=>{const t=String(s).trim().replace(',','.');return /^-?\d+(\.\d+)?$/.test(t)?Number(t):NaN;};
const conf=r=>r.conforme===undefined?'':r.conforme?h`<span class="ok">✓ conforme</span>`:h`<span class="nc">✗ non conforme</span>`;

/* ---------- prestations ---------- */
const prestations=()=>all('prestations').sort((a,b)=>a.date<b.date?-1:1);
function current(){const p=get(META.current);if(p&&!p.deleted&&p.statut!=='clôturée')return p;return prestations().find(x=>x.statut!=='clôturée')||null;}
const pidNow=()=>current()?.id||'';
const nomP=id=>{const p=get(id);return p?`${fmtD(p.date)} · ${p.lieu}`:'Hors prestation';};
function dueDate(p,t){const d=new Date(p.date+'T'+(t.rel===undefined?t.h:p.heureH));d.setDate(d.getDate()+t.jour*(t.rel===undefined?1:0));if(t.rel!==undefined)d.setMinutes(d.getMinutes()+t.rel);return d;}
const plan=p=>PLAN.map(t=>({...t,due:dueDate(p,t),titre:t.t.replace('{poids}',String(reg('poids')).replace('.',',')).replace('{trajet}',reg('trajet'))})).sort((a,b)=>a.due-b.due);
const tacheId=(p,k)=>`t_${p.id}_${k}`;
const done=(p,k)=>{const r=get(tacheId(p,k));return !!(r&&!r.deleted&&r.fait);};
const setDone=(pid,k,v=true)=>k&&pid&&put('taches',{id:`t_${pid}_${k}`,prestation:pid,tache:k,fait:v});
async function startIfNeeded(pid){const p=get(pid);if(p&&p.statut==='en préparation'&&isOwner()&&new Date()>=new Date(new Date(p.date+'T00:00')-864e5))await put('prestations',{id:p.id,statut:'en cours'});}

/* ---------- non-conformités ---------- */
async function openNC(fiche,pid,description,action,id){
  if(id&&get(id))return get(id);
  return put('non_conformites',{id,prestation:pid,fiche,description,action,statut:'ouverte',cloture:''});
}
const ncOuvertes=()=>all('non_conformites').filter(n=>n.statut==='ouverte');

/* ---------- photos ---------- */
async function addPhoto(file,table,recordId){
  if(!file)return '';
  const url=URL.createObjectURL(file);
  const img=await new Promise((ok,ko)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=ko;i.src=url;});
  const k=Math.min(1,1280/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
  const id='ph'+uid();await idb('photos','readwrite',s=>{s.put({id,table,recordId,data:c.toDataURL('image/jpeg',.7),sent:false})});return id;
}
async function showPhoto(id){const p=await idb('photos','readonly',s=>s.get(id));modal(h`${p?h`<img src="${p.data}" style="width:100%">`:h`<p>Photo prise sur un autre appareil : elle est dans le dossier Drive (lien dans le Google Sheet).</p>`}<p><button data-a="${on(closeModal)}">Fermer</button></p>`);}
const photoBtn=id=>id?h`<button class="small" data-a="${on(()=>showPhoto(id))}">📷 voir</button>`:'';
const photoInput=h`<label>Photo (facultatif)</label><input type="file" id="photo" accept="image/*" capture="environment">`;

/* ---------- composants de saisie ---------- */
function chips(name,options,sel){return h`<div class="chips" data-name="${name}">${options.map(o=>h`<button type="button" aria-pressed="${o===sel}" data-a="${on(b=>{$$('button',b.parentElement).forEach(x=>x.setAttribute('aria-pressed',x===b));b.parentElement.dispatchEvent(new CustomEvent('choix',{bubbles:true}));})}">${o}</button>`)}</div>`;}
const choice=n=>$(`[data-name="${n}"] [aria-pressed="true"]`)?.textContent||'';
const tempInput=(id,label)=>h`<label for="${id}">${label}</label><div class="row"><button type="button" class="small" aria-label="changer le signe" data-a="${on(()=>{const i=$('#'+id);i.value=i.value.startsWith('-')?i.value.slice(1):'-'+i.value;})}">±</button><input class="grow" id="${id}" inputmode="decimal" autocomplete="off" placeholder="°C" style="font-size:28px;text-align:center"></div>`;
function need(v,msg){if(v===''||v===undefined||Number.isNaN(v)){toast(msg);return false;}return true;}
const saveBtn=fn=>canWrite()?h`<p><button class="primary" data-a="${on(async b=>{b.disabled=true;try{await fn();}finally{b.disabled=false;}})}">Enregistrer</button></p>`:h`<p class="muted">Accès en lecture seule.</p>`;
function after(task,pid){toast('Enregistré ✓');if(task){location.hash='#/plan';}else render();}

/* ---------- historique d'une fiche ---------- */
function liste(table,describe,pid){
  const rows=all(table,pid||undefined).reverse().slice(0,30);
  return h`<h2>Derniers enregistrements</h2>${rows.length?rows.map(r=>h`<div class="card">${describe(r)} ${conf(r)}<div class="muted">${fmtDT(r.horodatage)} · ${r.auteur}</div>${photoBtn(r.photo)} ${isOwner()?h`<button class="small danger" data-a="${on(async()=>{if(confirm('Supprimer cet enregistrement ? Il restera tracé dans l’historique.')){await put(table,{id:r.id,deleted:true,supprimePar:META.nom});render();}})}">Supprimer</button>`:''}</div>`):h`<p class="muted">Aucun.</p>`}`;
}

/* ---------- fiches ---------- */
const V={};
const AIDE={1:'Lis le thermomètre. Il faut 4 °C ou moins.',2:'Un produit à la fois : température, emballage, date.',3:'Note les pâtons et les lots, au fil de la préparation.',4:'Une température par glacière : 4 °C ou moins.',5:'Pique au cœur de la saucisse : 63 °C ou plus.',6:'Choisis la zone, puis touche chaque geste fait.',7:'Chaque personne répond avant de commencer.'};
const entete=(n,pid)=>h`<h1>${['','🌡️','📦','🥖','🧊','🔥','🧽','🧑‍🍳'][n]} ${FICHES[n]}</h1><p class="aide">${AIDE[n].replace('4 °C',reg('tmax')+' °C').replace('63',reg('cuisson'))}</p><p class="muted">Fiche ${n} · ${pid?nomP(pid):'hors prestation'}</p>`;
const taskInfo=q=>PLAN.find(t=>t.k===q.get('t'));

V.frigo=q=>{const pid=pidNow(),t=taskInfo(q);const hr=new Date().getHours();
  return h`${entete(1,pid)}${tempInput('v','Température du frigo')}<label>Moment</label>${chips('m',['matin','soir','retour de préparation','jour J'],t?.m||(hr<15?'matin':'soir'))}${photoInput}${saveBtn(async()=>{
    const v=num($('#v').value);if(!need(v,'Saisis la température'))return;
    const ok=v<=reg('tmax');const prev=all('releves_frigo').pop();const id=uid();
    const photo=await addPhoto($('#photo').files[0],'releves_frigo',id);
    await put('releves_frigo',{id,prestation:pid,valeur:v,moment:choice('m'),conforme:ok,photo});
    await setDone(pid,t?.k);await startIfNeeded(pid);
    if(ok)return after(t);
    const second=prev&&!prev.conforme;const open=ncOuvertes().find(n=>n.fiche===1);
    const msg=second?'Deuxième relevé non conforme : réduire le nombre de pâtons ou déplacer des produits en glacière avec pains de glace.':'Ajuster le thermostat et revérifier dans une heure.';
    if(open)await put('non_conformites',{id:open.id,description:open.description+` Puis ${v} °C le ${fmtDT(now())}.`,action:msg});
    else await openNC(1,pid,`Frigo à ${v} °C (maximum ${reg('tmax')} °C).`,msg);
    if(!second){META.rappelFrigo=Date.now()+36e5;await saveMeta();}
    alerte(`Frigo à ${v} °C`,msg,'',t?'#/plan':'');
  })}${liste('releves_frigo',r=>h`<b>${r.valeur} °C</b> · ${r.moment}`)}`;};

V.recep=q=>{const pid=pidNow(),t=taskInfo(q);
  return h`${entete(2,pid)}<label>Fournisseur</label><select id="four">${reg('fournisseurs').map(x=>h`<option>${x}</option>`)}</select>
  <label>Produit</label><select id="prod"><option value="">Choisir…</option>${reg('produits').map(x=>h`<option>${x}</option>`)}</select>
  <label>Numéro de lot</label><input id="lot"><label>Date limite</label><input id="dlc" type="date">
  ${tempInput('v','Température à réception (obligatoire pour les produits réfrigérés)')}
  <label>Emballage</label>${chips('emb',['intact','abîmé'])}<label>Date limite suffisante ?</label>${chips('dok',['oui','non','sans date'])}${photoInput}
  ${saveBtn(async()=>{
    const produit=$('#prod').value,dlc=$('#dlc').value,emb=choice('emb'),dok=choice('dok'),froid=reg('refrigeres').includes(produit);
    const raw=$('#v').value.trim(),v=raw===''?null:num(raw);
    if(!need(produit,'Choisis le produit')||!need(emb,'Indique l’état de l’emballage')||!need(dok,'Indique si la date convient'))return;
    if(froid&&!need(v??NaN,'Température obligatoire pour ce produit'))return;
    if(Number.isNaN(v))return toast('Température illisible');
    const p=get(pid);const motifs=[];
    if(froid&&v>reg('tmax'))motifs.push(`température ${v} °C`);
    if(emb==='abîmé')motifs.push('emballage abîmé');
    if(dok==='non'||(dlc&&p&&dlc<p.date))motifs.push('date limite insuffisante');
    const id=uid(),photo=await addPhoto($('#photo').files[0],'receptions',id);
    await put('receptions',{id,prestation:pid,fournisseur:$('#four').value,produit,lot:$('#lot').value.trim(),dateLimite:dlc,temperature:v,aspect:emb,photo,conforme:!motifs.length});
    await startIfNeeded(pid);
    if(motifs.length){await openNC(2,pid,`${produit} : ${motifs.join(', ')}.`,'Refuser ou retourner le produit.');return alerte('Produit non conforme',`Refuser ou retourner : ${motifs.join(', ')}.`);}
    toast('Enregistré ✓ — produit suivant');render();
  })}${t?h`<p><button data-a="${on(async()=>{await setDone(pid,t.k);location.hash='#/plan';})}">Réception terminée</button></p>`:''}
  ${liste('receptions',r=>h`<b>${r.produit}</b> · lot ${r.lot||'—'} · limite ${r.dateLimite||'—'}${r.temperature!=null?` · ${r.temperature} °C`:''}`,pid)}`;};

function etatLot(l){const e=(l.fin?new Date(l.fin):new Date())-new Date(l.sortie);const m=e/60000;
  return {e,txt:m>reg('patonMax')?'DÉPASSÉ':m>=reg('patonMin')?'prêt à enfourner':'en détente',late:m>reg('patonMax')};}
function cardLots(pid){
  const p=get(pid);if(!p)return h`<p class="muted">Crée d’abord une prestation.</p>`;
  const taille=Math.ceil((p.patons||reg('patons'))/5);
  return h`${[1,2,3,4,5].map(n=>{const l=get(`lot_${pid}_${n}`);const prevu=dueDate(p,PLAN.find(t=>t.lot===n));
    if(!l||l.deleted)return h`<div class="card"><b>Lot ${n}</b> · environ ${taille} pâtons · prévu ${fmtT(prevu)}${canWrite()?h`<button data-a="${on(()=>sortirLot(pid,n))}">Sortir le lot ${n} maintenant</button>`:''}</div>`;
    const s=etatLot(l),reste=reg('patonMax')*60000-s.e;
    return h`<div class="card ${s.late?'alert':''}"><b>Lot ${n}</b> sorti à ${fmtT(l.sortie)}${l.fin?h` · terminé à ${fmtT(l.fin)} · ${dur(s.e)} hors froid ${s.late?h`<span class="nc">(dépassement)</span>`:'✓'}`:h`<div class="timer ${s.late?'nc':''}" data-timer="${l.sortie}">${s.late?'Dépassé de '+dur(-reste):'Reste '+dur(reste)}</div><div>${s.txt}</div>${canWrite()?h`<button data-a="${on(async()=>{await put('lots_patons',{id:l.id,fin:now()});await checkTimers();render();})}">Lot entièrement enfourné (ou jeté)</button>`:''}`}</div>`;})}`;
}
async function sortirLot(pid,n){await put('lots_patons',{id:`lot_${pid}_${n}`,prestation:pid,numero:n,sortie:now(),fin:'',deleted:false});await setDone(pid,PLAN.find(t=>t.lot===n).k);await startIfNeeded(pid);render();}

V.prod=q=>{const pid=pidNow(),t=taskInfo(q);const r=get('prod_'+pid)||{};
  if(!pid)return h`${entete(3,pid)}<p>Crée d’abord une prestation.</p>`;
  const dtl=v=>v?new Date(new Date(v)-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16):'';
  return h`${entete(3,pid)}<label>Pâtons préparés</label><input id="nb" inputmode="numeric" value="${r.nb}">
  <label>Lot de farine</label><input id="farine" value="${r.lotFarine}"><label>Lot de levure</label><input id="levure" value="${r.lotLevure}">
  <label>Mise au froid des pâtons</label><div class="row"><input class="grow" id="froid" type="datetime-local" value="${dtl(r.miseAuFroid)}"><button class="small" data-a="${on(()=>$('#froid').value=dtl(now()))}">Maintenant</button></div>
  <label>Légumes découpés le (poivrons, choux, oignons)</label><input id="leg" type="date" value="${r.legumes}">
  <label>Pâtons jetés</label><input id="jetes" inputmode="numeric" value="${r.jetes||0}">
  ${saveBtn(async()=>{
    const nb=$('#nb').value.trim()===''?'':num($('#nb').value),j=num($('#jetes').value||'0');
    if(Number.isNaN(nb)||!(j>=0))return toast('Nombre illisible');
    await put('production',{id:'prod_'+pid,prestation:pid,nb,lotFarine:$('#farine').value.trim(),lotLevure:$('#levure').value.trim(),miseAuFroid:$('#froid').value?new Date($('#froid').value).toISOString():'',legumes:$('#leg').value,jetes:j,deleted:false});
    if(t)await setDone(pid,t.k);await startIfNeeded(pid);
    if(j>(r.jetes||0))await openNC(3,pid,`${j-(r.jetes||0)} pâton(s) jeté(s).`,'Préciser la cause.');
    after(t);
  })}<h2>Lots de pâtons (2 à 3 h hors froid)</h2>${cardLots(pid)}`;};
V.lot=()=>{const pid=pidNow();return h`${entete(3,pid)}${cardLots(pid)}`;};

function cumul(pid,produit){return all('hors_froid',pid).filter(x=>x.produit===produit).reduce((s,x)=>s+((x.retour?new Date(x.retour):new Date())-new Date(x.sortie)),0);}
function compteurs(pid){
  if(!pid)return '';
  return h`<h2>Produits sensibles hors du froid (cumul, max ${reg('horsFroid')} min)</h2>${['Saucisses','Fromage','Sauces ouvertes'].map(p=>{
    const ouvert=all('hors_froid',pid).find(x=>x.produit===p&&!x.retour),c=cumul(pid,p),late=c>reg('horsFroid')*60000;
    return h`<div class="card ${late?'alert':''}"><b>${p}</b> <span class="timer ${late?'nc':''}">${dur(c)}</span>${late?h`<div class="nc">Jeter ce produit.</div>`:''}${canWrite()?h`<button class="${ouvert?'primary':''}" data-a="${on(async()=>{if(ouvert)await put('hors_froid',{id:ouvert.id,retour:now()});else await put('hors_froid',{prestation:pid,produit:p,sortie:now(),retour:''});await startIfNeeded(pid);await checkTimers();render();})}">${ouvert?'Remis en glacière':'Sorti de la glacière'}</button>`:''}</div>`;})}`;
}
V.glac=q=>{const pid=pidNow(),t=taskInfo(q);const G=[['service','g1'],['réserve','g2'],['pâtons','g3']];
  return h`${entete(4,pid)}<label>Moment</label>${chips('m',['départ','arrivée','mi-service','fin'],t?.m)}${G.map(([n,i])=>tempInput(i,'Glacière '+n))}
  ${saveBtn(async()=>{
    const m=choice('m');if(!need(m,'Choisis le moment'))return;
    const vals=G.map(([n,i])=>[n,$('#'+i).value.trim()]).filter(x=>x[1]!=='').map(([n,v])=>[n,num(v)]);
    if(!vals.length||vals.some(x=>Number.isNaN(x[1])))return toast('Saisis des températures valides');
    const bad=[];
    for(const [n,v] of vals){const ok=v<=reg('tmax');await put('releves_glacieres',{prestation:pid,glaciere:n,moment:m,valeur:v,conforme:ok});
      if(!ok){bad.push(`${n} : ${v} °C`);await openNC(4,pid,`Glacière ${n} à ${v} °C (${m}).`,'Ajouter de la glace et relever à nouveau. Jeter tout produit sensible resté plus de 2 h cumulées hors froid.');}}
    const complet=G.every(([n])=>all('releves_glacieres',pid).some(r=>r.glaciere===n&&r.moment===m));
    if(t&&complet&&t.m===m)await setDone(pid,t.k);
    await startIfNeeded(pid);
    if(bad.length){alerte(bad.join(' · '),'Ajouter de la glace, relever à nouveau. Produit sensible resté plus de 2 h cumulées hors froid : le jeter.');return;}
    if(t&&!complet){toast('Enregistré. Il manque une glacière.');return render();}
    after(t);
  })}${compteurs(pid)}${liste('releves_glacieres',r=>h`<b>${r.glaciere} : ${r.valeur} °C</b> · ${r.moment}`,pid)}`;};

V.cuis=q=>{const pid=pidNow(),t=taskInfo(q);
  return h`${entete(5,pid)}${tempInput('v','Température à cœur (la plus basse mesurée)')}<label>Moment</label>${chips('m',['essai avant ouverture','mi-service','fin de service'],t?.m)}
  <label>Nombre de mesures</label>${chips('n',['1','2','3','4','5'],'1')}<p class="muted">Sonde nettoyée entre deux mesures.</p>
  ${saveBtn(async()=>{
    const v=num($('#v').value),m=choice('m');if(!need(v,'Saisis la température')||!need(m,'Choisis le moment'))return;
    const ok=v>=reg('cuisson');
    await put('cuissons',{prestation:pid,moment:m,valeur:v,mesures:Number(choice('n')),conforme:ok});await startIfNeeded(pid);
    if(ok){if(t&&t.m===m)await setDone(pid,t.k);return after(t);}
    await openNC(5,pid,`Cuisson à cœur ${v} °C (minimum ${reg('cuisson')} °C), ${m}.`,'Remettre au four et mesurer à nouveau.');
    const echecs=all('cuissons',pid).filter(c=>c.moment==='essai avant ouverture'&&!c.conforme).length;
    const long=m==='essai avant ouverture'&&echecs>=2;
    alerte('Remettre au four et mesurer à nouveau',`${v} °C à cœur : il faut au moins ${reg('cuisson')} °C.`,long?h`<div class="card alert"><b>Deux essais ratés : allonger le temps de cuisson avant d’ouvrir.</b><label>Décision prise</label><input id="dec" placeholder="ex. 2 min au lieu de 1 min 30"><button data-a="${on(async()=>{const d=$('#dec').value.trim();if(!d)return toast('Note la décision');await openNC(5,pid,'Essai avant ouverture raté deux fois.','Décision : '+d);closeModal();render();toast('Décision enregistrée');})}">Enregistrer la décision</button></div>`:'');
  })}${liste('cuissons',r=>h`<b>${r.valeur} °C</b> · ${r.moment} · ${r.mesures} mesure(s)`,pid)}`;};

V.net=q=>{const pid=pidNow(),t=taskInfo(q);const zones=t?.z||reg('zones');
  const faites=t?all('nettoyages',pid).filter(n=>n.tache===t.k&&n.conforme).map(n=>n.zone):[];
  const sel=q.get('z')||zones.find(z=>!faites.includes(z))||'';
  return h`${entete(6,pid)}${t?h`<p><b>À faire :</b> ${t.z.map(z=>(faites.includes(z)?'✓ ':'○ ')+z).join(' · ')}</p>`:''}
  <label>Zone</label>${chips('z',zones,sel)}<label>Moment</label>${chips('m',['avant','entre deux phases','après'],t?.m||'avant')}
  <label>Les gestes, dans l’ordre</label>${GESTES.map((g,i)=>h`<button class="geste" style="margin:6px 0;justify-content:flex-start" ${i?'disabled':''} aria-pressed="false" data-a="${on(b=>{const L=$$('.geste');const v=b.getAttribute('aria-pressed')!=='true';const j=L.indexOf(b);b.setAttribute('aria-pressed',v);b.classList.toggle('primary',v);if(!v)L.slice(j+1).forEach(x=>{x.setAttribute('aria-pressed','false');x.classList.remove('primary');x.disabled=true;});if(L[j+1])L[j+1].disabled=!v;})}">${i+1}. ${g}</button>`)}
  <button data-a="${on(()=>{META.contact=Date.now()+reg('contact')*60000;saveMeta();askNotif();tick();})}">⏱ Lancer le temps de contact (${reg('contact')} min)</button><div class="big" id="contact"></div>
  <p class="muted">Régler la durée dans les réglages selon l’étiquette du produit.</p>
  <label>Produit utilisé</label><input id="pu" value="${META.produitNet||'Détergent-désinfectant alimentaire'}">
  ${saveBtn(async()=>{
    const zone=choice('z');if(!need(zone,'Choisis la zone'))return;
    const n=$$('.geste[aria-pressed="true"]').length,ok=n===GESTES.length;
    if(!ok&&!confirm(`Seulement ${n} geste(s) sur 5 : enregistrer comme NON CONFORME ?`))return;
    META.produitNet=$('#pu').value;await saveMeta();
    await put('nettoyages',{prestation:pid,zone,moment:choice('m'),fait:ok,gestes:n,produit:$('#pu').value,conforme:ok,tache:t?.k||''});await startIfNeeded(pid);
    if(!ok){await openNC(6,pid,`Nettoyage incomplet : ${zone} (${n}/5 gestes).`,'Refaire le nettoyage complet.');return alerte('Nettoyage incomplet','Refaire le nettoyage complet de cette zone.');}
    toast('Enregistré ✓ '+zone);
    if(t){const f=all('nettoyages',pid).filter(x=>x.tache===t.k&&x.conforme).map(x=>x.zone);if(t.z.every(z=>f.includes(z))){await setDone(pid,t.k);location.hash='#/plan';return;}}
    render();window.scrollTo(0,0);
  })}${liste('nettoyages',r=>h`<b>${r.zone}</b> · ${r.moment} · ${r.produit}`,pid)}`;};

V.perso=q=>{const pid=pidNow(),t=taskInfo(q),P=all('personnel');
  return h`${entete(7,pid)}${P.map(p=>{const c=get(`ctl_${pid}_${p.id}`);return h`<div class="card ${c&&!c.deleted&&!c.conforme?'alert':''}"><b>${p.nom}</b><div class="muted">Formation HACCP : ${p.formation?`${p.organisme||'?'} ${p.date||''}`:'aucune renseignée'}</div>
    ${c&&!c.deleted?h`<p>Santé : ${c.sante?'OK':'MALADE'} · tenue : ${c.tenue?'OK':'non conforme'} ${!c.sante?h`<br><span class="nc">Ne travaille pas sur la prestation.</span>`:''}</p>`:''}
    ${canWrite()&&pid?h`<label>État de santé conforme ?</label>${chips('s'+p.id,['oui','non'])}<label>Tenue conforme ?</label>${chips('te'+p.id,['oui','non'])}<p><button class="primary" data-a="${on(async()=>{const s=choice('s'+p.id),te=choice('te'+p.id);if(!s||!te)return toast('Réponds aux deux questions');
      await put('controles_personnel',{id:`ctl_${pid}_${p.id}`,prestation:pid,personne:p.nom,sante:s==='oui',tenue:te==='oui',conforme:s==='oui'&&te==='oui',deleted:false});await startIfNeeded(pid);
      if(t&&P.every(x=>{const k=get(`ctl_${pid}_${x.id}`);return k&&!k.deleted;}))await setDone(pid,t.k);
      if(s==='non'){await openNC(7,pid,`${p.nom} : état de santé non conforme.`,'Ne travaille pas sur la prestation.');alerte(`${p.nom} ne travaille pas`,'Une personne malade ne travaille pas sur la prestation.');}
      else if(te==='non'){await openNC(7,pid,`${p.nom} : tenue non conforme.`,'Corriger la tenue avant de toucher aux aliments.');alerte('Tenue à corriger','Tablier, charlotte ou casquette, ongles courts, pas de bijoux.');}
      else{toast('Contrôle enregistré ✓');render();}})}">Valider ${p.nom}</button></p>`:''}</div>`;})}
  ${!P.length?h`<p>Ajoute d’abord les personnes.</p>`:''}
  ${isOwner()?h`<h2>Ajouter ou mettre à jour une personne</h2><input id="nom" placeholder="Nom"><label>Organisme de formation HACCP</label><input id="org"><label>Date de formation</label><input id="df" type="date">${saveBtn(async()=>{const nom=$('#nom').value.trim();if(!need(nom,'Saisis le nom'))return;const ex=P.find(p=>p.nom.toLowerCase()===nom.toLowerCase());await put('personnel',{id:ex?.id,nom,formation:!!($('#org').value||$('#df').value),organisme:$('#org').value,date:$('#df').value});render();})}`:''}`;};

function produitsAllergenes(){
  const saisis=all('allergenes');
  const base=['Pâte (farine de blé)','Saucisse de Strasbourg','Mozzarella et cheddar râpés','Sauce tomate','Pickles','Sauces du commerce'];
  return [...base.filter(b=>!saisis.some(s=>s.produit===b)).map(produit=>({produit,marque:'',allergenes:produit.startsWith('Pâte')?['Gluten']:[],photo:''})),...saisis];
}
const statutAll=p=>!p.photo?(p.allergenes.length?p.allergenes.join(', ')+' — à vérifier':'à vérifier'):(p.allergenes.join(', ')||'aucun des 14 déclaré');
const affiche=()=>h`<div class="poster"><h1>Farina et Fuoco · Allergènes</h1><table><tr><th>Produit</th><th>Allergènes</th></tr>${produitsAllergenes().map(p=>h`<tr><td>${p.produit}${p.marque?h`<br><small>${p.marque}</small>`:''}</td><td><b>${statutAll(p)}</b></td></tr>`)}</table><p>Mise à jour le ${new Date().toLocaleDateString('fr-FR')}. Les 14 allergènes réglementaires : ${ALLERGENES.join(', ')}.</p></div>`;
V.allerg=q=>{const t=taskInfo(q),L=produitsAllergenes();let edit=null;
  const choisir=p=>{edit=p;$('#ap').value=p.produit;$('#am').value=p.marque;$$('.al').forEach(c=>{const v=p.allergenes.includes(c.textContent);c.setAttribute('aria-pressed',v);c.classList.toggle('primary',v);});$('#ap').scrollIntoView();};
  return h`<h1>Fiche 8 · Allergènes</h1><div class="scroll">${affiche()}</div>
  <p><button class="primary" data-a="${on(()=>imprimer(affiche()))}">🖨 Imprimer l’affiche</button></p>
  ${t&&canWrite()?h`<p><button data-a="${on(async()=>{await setDone(pidNow(),t.k);location.hash='#/plan';})}">Affiche installée sur le stand ✓</button></p>`:''}
  ${canWrite()?h`<h2>Renseigner un produit</h2><div class="chips">${L.map(p=>h`<button data-a="${on(()=>choisir(p))}">${p.photo?'':'⚠ '}${p.produit}</button>`)}</div>
  <label>Produit</label><input id="ap"><label>Marque</label><input id="am"><label>Allergènes déclarés sur l’étiquette</label><div class="chips">${ALLERGENES.map(a=>h`<button class="al" aria-pressed="false" data-a="${on(b=>{const v=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',v);b.classList.toggle('primary',v);})}">${a}</button>`)}</div>
  <label>Photo de l’étiquette (sans elle : « à vérifier »)</label><input type="file" id="photo" accept="image/*" capture="environment">
  ${saveBtn(async()=>{const produit=$('#ap').value.trim();if(!need(produit,'Nom du produit'))return;
    const ex=all('allergenes').find(x=>x.produit===produit),id=ex?.id||uid(),marque=$('#am').value.trim(),f=$('#photo').files[0];
    const ph=f?await addPhoto(f,'allergenes',id):(ex&&ex.marque===marque?ex.photo:'');
    await put('allergenes',{id,produit,marque,allergenes:$$('.al[aria-pressed="true"]').map(b=>b.textContent),photo:ph,maj:now()});toast('Affiche mise à jour : à réimprimer');render();})}`:''}
  ${liste('allergenes',r=>h`<b>${r.produit}</b> ${r.marque}`)}`;};

V.alertes=()=>{const L=all('non_conformites').reverse();
  const carte=n=>h`<div class="card ${n.statut==='ouverte'?'alert':''}"><b>Fiche ${n.fiche} · ${FICHES[n.fiche]}</b><div class="muted">${fmtDT(n.horodatage)} · ${nomP(n.prestation)} · ${n.auteur}</div><p>${n.description}</p>
    ${n.statut==='ouverte'&&canWrite()?h`<label>Action corrective menée</label><textarea id="x${n.id}">${n.action}</textarea><p><button class="primary" data-a="${on(async()=>{const a=$('#x'+n.id).value.trim();if(!need(a,'Décris l’action'))return;await put('non_conformites',{id:n.id,action:a,statut:'clôturée',cloture:now(),cloturePar:META.nom});render();})}">Valider l’action et clôturer</button></p>`:h`<p>→ ${n.action}</p><p class="muted">${n.statut}${n.cloture?' le '+fmtDT(n.cloture)+' par '+(n.cloturePar||''):''}</p>`}</div>`;
  const o=L.filter(n=>n.statut==='ouverte'),c=L.filter(n=>n.statut!=='ouverte');
  return h`<h1>Alertes · fiche 9</h1>${o.length?o.map(carte):h`<p>Aucun écart ouvert ✓</p>`}
  ${canWrite()?h`<h2>Déclarer un écart ou un produit jeté</h2><label>Fiche concernée</label><select id="nf">${Object.entries(FICHES).map(([k,v])=>h`<option value="${k}" ${k==='9'?'selected':''}>${k} · ${v}</option>`)}</select><label>Ce qui s’est passé</label><textarea id="nd"></textarea>${saveBtn(async()=>{const d=$('#nd').value.trim();if(!need(d,'Décris l’écart'))return;await openNC(Number($('#nf').value),pidNow(),d,'');render();})}`:''}
  <h2>Clôturées</h2>${c.length?c.map(carte):h`<p class="muted">Aucune.</p>`}`;};

/* ---------- navigation ---------- */
const ICO={frigo:'🌡️',recep:'📦',prod:'🥖',lot:'⏱️',glac:'🧊',cuis:'🔥',net:'🧽',perso:'🧑‍🍳',allerg:'⚠️',alertes:'🚨'};
const COURT={f3m:'Frigo du matin',f3s:'Frigo du soir',f2m:'Frigo du matin',f2s:'Frigo du soir',glace:'Préparer la glace',mat:'Vérifier le matériel',orga:'Appeler l’organisateur',v0730:'Nettoyer avant de préparer',v0830:'Frigo du matin',v0915:'Faire les courses',v1030:'Ranger les courses',v1115:'Couper les légumes',v1145:'Nettoyer avant la farine',v1200:'Faire la pâte',v1430:'Former les pâtons',v1530:'Grand nettoyage',v1600:'Charger le matériel',v2000:'Frigo du soir',jfrigo:'Frigo avant de partir',jsante:'Santé et tenue',jdep:'Glacières au départ',jlot1:'Sortir le lot 1 et partir',jarr:'Glacières à l’arrivée',jnet:'Nettoyer le stand',jall:'Afficher les allergènes',jlot2:'Sortir le lot 2',jessai:'Essai de cuisson',jH:'Ouverture : lot 3',jlot4:'Sortir le lot 4',jlot5:'Sortir le lot 5',jmic:'Cuisson à mi-service',jmig:'Glacières à mi-service',jfinc:'Cuisson de fin',jfing:'Glacières de fin',jfinn:'Nettoyer le stand',jsoir:'Nettoyage du soir'};
const icone=t=>t.f?ICO[t.f]:'✔️';
const lien=t=>t.f?`#/${t.f}?t=${t.k}`:`#/tache?t=${t.k}`;
function prochaine(p){const L=plan(p).filter(t=>!done(p,t.k));const recent=Date.now()-36e5*3;return L.find(t=>t.due>=recent)||L[0];}
const quand=d=>{const j=Math.round((new Date(d).setHours(0,0,0,0)-new Date().setHours(0,0,0,0))/864e5);return (j===0?'aujourd’hui':j===1?'demain':j===-1?'hier':j>1?`dans ${j} jours`:`il y a ${-j} jours`);};
const heure=t=>`${quand(t.due)} à ${fmtT(t.due)}`;
const tuile=(href,ico,titre,sous)=>h`<a class="tuile" href="${href}"><span>${ico}</span><b>${titre}</b>${sous?h`<small>${sous}</small>`:''}</a>`;
const ligne=(href,ico,titre,sous)=>h`<a class="ligne" href="${href}"><span class="rond">${ico}</span><span class="grow"><b>${titre}</b>${sous?h`<small>${sous}</small>`:''}</span><i>›</i></a>`;
V.accueil=()=>{const p=current(),o=ncOuvertes(),n=p&&prochaine(p);
  const alertes=h`${o.length?h`<a class="banner" href="#/alertes">🚨 ${o.length} problème${o.length>1?'s':''} à régler ›</a>`:''}${META.rappelFrigo&&Date.now()>=META.rappelFrigo?h`<a class="banner" href="#/frigo">🌡️ Revérifier le frigo maintenant ›</a>`:''}`;
  const rapides=h`<h2>Noter un relevé</h2><div class="tuiles">${tuile('#/frigo','🌡️','Frigo')}${tuile('#/glac','🧊','Glacières')}${tuile('#/cuis','🔥','Cuisson')}${tuile('#/net','🧽','Nettoyage')}</div><p><a class="btn" href="#/releve">Autres fiches</a></p>`;
  if(!p)return h`${alertes}<div class="hero"><h1>Bonjour ${META.nom} 👋</h1><p>L’appli te guide étape par étape pour chaque marché.</p>
    <ol class="etapes"><li><b>Crée ta prestation</b> : date, lieu, heure d’ouverture.</li><li><b>Suis les étapes</b> : une tâche à la fois.</li><li><b>Exporte</b> tes relevés à la fin.</li></ol>
    ${isOwner()?h`<a class="btn primary" href="#/nouvelle">➕ Créer une prestation</a>`:h`<p class="muted">L’exploitant doit d’abord créer une prestation.</p>`}</div>${rapides}`;
  const L=plan(p),faites=L.filter(t=>done(p,t.k)).length,suite=n?L.filter(t=>!done(p,t.k)&&t.due>=n.due&&t.k!==n.k).slice(0,2):[];
  const retards=L.filter(t=>t.due<Date.now()-36e5*3&&!done(p,t.k)).length;
  return h`${alertes}<div class="presta"><div><b>${p.lieu}</b><small>${fmtD(p.date)} · ouverture ${p.heureH} · ${quand(p.date+'T12:00')}</small></div><div class="barre"><i style="width:${Math.round(100*faites/L.length)}%"></i></div><small>${faites} étapes faites sur ${L.length}</small></div>
  ${n?h`<div class="maintenant"><small>À FAIRE ${n.due<=Date.now()?'MAINTENANT':'ENSUITE'}</small><div class="grosico">${icone(n)}</div><h1>${COURT[n.k]}</h1><p>${n.titre}</p><p class="muted">Prévu ${heure(n)}</p><a class="btn primary" href="${lien(n)}">C’est parti ›</a></div>`:h`<div class="maintenant"><div class="grosico">🎉</div><h1>Tout est fait</h1><a class="btn primary" href="#/export">Voir le bilan</a></div>`}
  ${suite.length?h`<h2>Après</h2>${suite.map(t=>ligne(lien(t),icone(t),COURT[t.k],heure(t)))}`:''}
  ${retards?h`<p><a class="btn danger" href="#/plan">${retards} étape${retards>1?'s':''} passée${retards>1?'s':''} non cochée${retards>1?'s':''}</a></p>`:''}${rapides}`;};
V.releve=()=>h`<h1>Quel relevé ?</h1><div class="tuiles">${tuile('#/frigo','🌡️','Frigo','Température')}${tuile('#/glac','🧊','Glacières','Température')}${tuile('#/cuis','🔥','Cuisson','À cœur')}${tuile('#/net','🧽','Nettoyage','Les 5 gestes')}${tuile('#/recep','📦','Courses','Réception')}${tuile('#/prod','🥖','Pâte','Production')}${tuile('#/lot','⏱️','Pâtons','Minuteurs')}${tuile('#/perso','🧑‍🍳','Hygiène','Santé, tenue')}${tuile('#/allerg','⚠️','Allergènes','Affiche')}${tuile('#/alertes','🚨','Problème','Le signaler')}</div>`;
V.plus=()=>h`<h1>Plus</h1>${ligne('#/prestations','📅','Mes prestations','Créer, ouvrir, clôturer')}${ligne('#/export','📤','Exporter','PDF et tableur pour la DDPP')}${ligne('#/allerg','⚠️','Allergènes','L’affiche du stand')}${ligne('#/schemas','📖','Aide','Schémas et que faire en cas de problème')}${ligne('#/reglages','⚙️','Réglages','Seuils, codes, Google Sheet')}`;
V.tache=q=>{const p=current(),t=p&&plan(p).find(x=>x.k===q.get('t'));if(!t)return V.accueil();const d=done(p,t.k);
  return h`<div class="maintenant"><div class="grosico">${icone(t)}</div><h1>${COURT[t.k]}</h1><p>${t.titre}</p><p class="muted">Prévu ${heure(t)}</p>${canWrite()?h`<button class="primary" data-a="${on(async()=>{await setDone(p.id,t.k,!d);await startIfNeeded(p.id);location.hash='#/accueil';})}">${d?'Décocher':'✓ C’est fait'}</button>`:''}</div>`;};

const relH=m=>{if(!m)return 'H';const a=Math.abs(m),mm=a%60;return `H ${m<0?'−':'+'} ${Math.floor(a/60)} h${mm?' '+mm:''}`;};
V.plan=q=>{const p=current();if(!p)return h`<h1>Étapes</h1><p>Aucune prestation en cours.</p>${isOwner()?h`<a class="btn primary" href="#/nouvelle">➕ Créer une prestation</a>`:''}`;
  const L=plan(p),n=prochaine(p),phase=t=>t.jour<-1?'avant':t.jour<0?'veille':'jourj';
  const sel=q.get('v')||(n?phase(n):'jourj');
  return h`<h1>Étapes</h1><div class="onglets">${[['avant','Avant'],['veille','La veille'],['jourj','Jour J']].map(([k,l])=>{const x=L.filter(t=>phase(t)===k);return h`<a href="#/plan?v=${k}" class="${sel===k?'on':''}">${l}<small>${x.filter(t=>done(p,t.k)).length}/${x.length}</small></a>`;})}</div>
  ${L.filter(t=>phase(t)===sel).map(t=>{const d=done(p,t.k);return h`<div class="task ${d?'done':t.due<Date.now()?'late':''}"><button class="check" aria-label="cocher ${COURT[t.k]}" ${canWrite()?'':'disabled'} data-a="${on(async()=>{await setDone(p.id,t.k,!d);await startIfNeeded(p.id);render();})}">${d?'✓':''}</button><button class="body" data-a="${on(()=>location.hash=lien(t))}"><span class="ic">${icone(t)}</span><span><time>${t.jour<-1?fmtD(t.due).slice(0,10)+' · ':''}${fmtT(t.due)}</time><b>${COURT[t.k]}</b></span></button></div>`;})}
  <h2>Rappels</h2><button data-a="${on(()=>ics(p))}">📅 Mettre les rappels dans mon agenda</button>`;};

function ics(p){const z=d=>d.toISOString().replace(/[-:]|\.\d{3}/g,'');const e=s=>s.replace(/([,;\\])/g,'\\$1');
  const ev=plan(p).filter(t=>t.due>Date.now()).map(t=>['BEGIN:VEVENT',`UID:${p.id}-${t.k}@pms`,`DTSTAMP:${z(new Date())}`,`DTSTART:${z(t.due)}`,`DTEND:${z(new Date(+t.due+9e5))}`,`SUMMARY:${e('PMS : '+t.titre)}`,'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:PMS','END:VALARM','END:VEVENT'].join('\r\n'));
  if(!ev.length)return toast('Aucune tâche à venir');
  telecharger(`plan-${p.date}.ics`,['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FarinaFuoco//PMS//FR',...ev,'END:VCALENDAR'].join('\r\n'),'text/calendar');}

function bilan(p){const L=plan(p),att=L.filter(t=>['frigo','glac','cuis','net','perso','recep','prod','lot'].includes(t.f));
  const manq=att.filter(t=>!done(p,t.k));const nc=all('non_conformites',p.id);
  return {att,manq,nc,ouvertes:nc.filter(n=>n.statut==='ouverte'),faits:att.length-manq.length};}
V.prestations=()=>h`<h1>Prestations</h1>${prestations().reverse().map(p=>{const b=bilan(p);return h`<div class="card"><b>${fmtD(p.date)} · ${p.lieu}</b><div class="muted">${p.organisateur} · H ${p.heureH} · ${p.patons} pâtons · eau ${p.eau} · ${p.statut}</div>
  <p>${b.faits}/${b.att.length} relevés faits · ${b.nc.length} non-conformité(s), ${b.ouvertes.length} ouverte(s)</p>
  <div class="grid">${p.statut!=='clôturée'?h`<button data-a="${on(async()=>{META.current=p.id;await saveMeta();location.hash='#/accueil';})}">Ouvrir</button>`:''}<button data-a="${on(()=>{META.exportP=p.id;location.hash='#/export';})}">Bilan, export</button>
  ${isOwner()&&p.statut!=='clôturée'?h`<button data-a="${on(()=>cloturer(p))}">Clôturer</button>`:''}
  ${isOwner()&&p.statut==='clôturée'?h`<button data-a="${on(async()=>{await put('prestations',{id:p.id,statut:'en cours'});render();})}">Rouvrir</button>`:''}
  ${isOwner()?h`<button class="danger" data-a="${on(async()=>{if(confirm('Supprimer cette prestation ? Ses relevés sont conservés.')){await put('prestations',{id:p.id,deleted:true});render();}})}">Supprimer</button>`:''}</div></div>`;})}
  ${isOwner()?h`<p><a class="btn primary" href="#/nouvelle">➕ Nouvelle prestation</a></p>`:''}`;
V.nouvelle=()=>!isOwner()?V.prestations():h`<h1>Nouvelle prestation</h1><label>Date</label><input id="d" type="date"><label>Lieu</label><input id="l" placeholder="ex. Marché de Léguevin"><label>Organisateur</label><input id="o"><label>Heure d’ouverture du stand</label><input id="hh" type="time"><label>Nombre de pâtons</label><input id="n" inputmode="numeric" value="${reg('patons')}"><label>Eau sur place</label>${chips('eau',['autonome','fournie'],'autonome')}
  ${saveBtn(async()=>{const d=$('#d').value,l=$('#l').value.trim(),hh=$('#hh').value,n=num($('#n').value);if(!need(d,'Date ?')||!need(l,'Lieu ?')||!need(hh,'Heure d’ouverture ?')||!need(n,'Nombre de pâtons ?'))return;
    const p=await put('prestations',{date:d,lieu:l,organisateur:$('#o').value.trim(),heureH:hh,patons:n,eau:choice('eau'),statut:'en préparation'});META.current=p.id;await saveMeta();askNotif();location.hash='#/accueil';})}`;
function cloturer(p){const b=bilan(p);modal(h`<h1>Clôturer la prestation</h1><p>${b.faits}/${b.att.length} relevés faits.</p>${b.manq.length?h`<p class="nc">Manquants :</p><ul>${b.manq.map(t=>h`<li>${fmtT(t.due)} · ${t.titre}</li>`)}</ul>`:''}<p>${b.ouvertes.length} non-conformité(s) encore ouverte(s).</p>
  <button class="primary" data-a="${on(async()=>{await put('prestations',{id:p.id,statut:'clôturée'});closeModal();META.exportP=p.id;location.hash='#/export';render();})}">Clôturer et exporter</button><p><button data-a="${on(closeModal)}">Annuler</button></p>`);}

V.schemas=()=>h`<h1>Aide et schémas</h1>${SCHEMAS.map(([t,L,n])=>h`<details class="card"><summary style="min-height:40px"><b>${t}</b></summary><ol class="flow">${L.map(x=>h`<li class="${x[0]==='*'?'ccp':''}">${x.replace(/^\*/,'')}</li>`)}</ol><p>${n}</p></details>`)}
  <h2>En cas de problème</h2>${PROBLEMES.map(([a,b])=>h`<div class="card"><b>${a}</b><p>${b}</p></div>`)}`;

/* ---------- export ---------- */
const DETAIL={
 releves_frigo:r=>`${r.valeur} °C (${r.moment})`,
 receptions:r=>`${r.fournisseur} · ${r.produit} · lot ${r.lot||'—'} · limite ${r.dateLimite||'—'} · ${r.temperature??'—'} °C · emballage ${r.aspect}`,
 production:r=>`${r.nb||'—'} pâtons · farine ${r.lotFarine||'—'} · levure ${r.lotLevure||'—'} · froid ${fmtDT(r.miseAuFroid)||'—'} · légumes ${r.legumes||'—'} · jetés ${r.jetes||0}`,
 lots_patons:r=>`Lot ${r.numero} · sorti ${fmtT(r.sortie)} · fin ${r.fin?fmtT(r.fin)+' ('+dur(new Date(r.fin)-new Date(r.sortie))+')':'—'}`,
 releves_glacieres:r=>`Glacière ${r.glaciere} : ${r.valeur} °C (${r.moment})`,
 hors_froid:r=>`${r.produit} hors froid de ${fmtT(r.sortie)} à ${r.retour?fmtT(r.retour):'—'}`,
 cuissons:r=>`${r.valeur} °C à cœur (${r.moment}, ${r.mesures} mesure(s))`,
 nettoyages:r=>`${r.zone} (${r.moment}) · ${r.gestes}/5 gestes · ${r.produit}`,
 personnel:r=>`${r.nom} · formation ${r.organisme||'—'} ${r.date||''}`,
 controles_personnel:r=>`${r.personne} · santé ${r.sante?'OK':'non'} · tenue ${r.tenue?'OK':'non'}`,
 allergenes:r=>`${r.produit} ${r.marque} : ${statutAll(r)}`,
 non_conformites:r=>`${r.description} | Action : ${r.action||'—'} | ${r.statut}${r.cloture?' le '+fmtDT(r.cloture):''}`
};
const GLOBAL=['personnel','allergenes'];
function lignes({pid,du,au}){const out=[];for(const [table,fiche] of Object.entries(TABLE_FICHE)){for(const r of all(table)){
  if(!GLOBAL.includes(table)){const jour=new Date(r.horodatage).toLocaleDateString('sv-SE');if(pid&&r.prestation!==pid)continue;if(du&&jour<du)continue;if(au&&jour>au)continue;}
  out.push({fiche,r,table,detail:DETAIL[table](r),prest:GLOBAL.includes(table)?'':nomP(r.prestation)});}}return out.sort((a,b)=>a.fiche-b.fiche||(a.r.horodatage<b.r.horodatage?-1:1));}
const cConf=r=>r.conforme===undefined?'':r.conforme?'conforme':'NON CONFORME';
function csv(f){const q=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return '﻿'+[['Fiche','Intitulé','Date et heure','Prestation','Auteur','Conformité','Détail','Identifiant'],...lignes(f).map(l=>[l.fiche,FICHES[l.fiche],fmtDT(l.r.horodatage),l.prest,l.r.auteur,cConf(l.r),l.detail,l.r.id])].map(x=>x.map(q).join(';')).join('\r\n');}
function rapport(f){const L=lignes(f),p=get(f.pid),b=p&&bilan(p);
  return h`<h1>Farina et Fuoco · Enregistrements PMS</h1><p>${p?`Prestation du ${fmtD(p.date)} à ${p.lieu}, organisateur : ${p.organisateur}, ouverture ${p.heureH} (${p.statut})`:`Période : ${f.du||'début'} au ${f.au||'aujourd’hui'}`}</p>
  ${b?h`<p>${b.faits}/${b.att.length} relevés prévus effectués.${b.manq.length?' Manquants : '+b.manq.map(t=>t.titre).join(' ; '):''}</p>`:''}
  ${Object.entries(FICHES).map(([n,t])=>{const rows=L.filter(l=>l.fiche===Number(n));return h`<h2>Fiche ${n} · ${t}</h2>${rows.length?h`<table><tr><th>Date</th><th>Détail</th><th>Conformité</th><th>Auteur</th></tr>${rows.map(l=>h`<tr><td>${fmtDT(l.r.horodatage)}</td><td>${l.detail}</td><td>${cConf(l.r)}</td><td>${l.r.auteur}</td></tr>`)}</table>`:h`<p>Aucun enregistrement.</p>`}`;})}
  <p>Édité le ${fmtDT(now())}.</p>`;}
function imprimer(c){$('#print').innerHTML=c;setTimeout(()=>window.print(),50);}
function telecharger(nom,texte,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([texte],{type:type+';charset=utf-8'}));a.download=nom;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
V.export=()=>{const sel=META.exportP??pidNow();const p=get(sel),b=p&&bilan(p);
  const f=()=>({pid:$('#ep').value,du:$('#ep').value?'':$('#du').value,au:$('#ep').value?'':$('#au').value});
  return h`<h1>Export</h1><label>Prestation</label><select id="ep"><option value="">Toute une période</option>${prestations().reverse().map(x=>h`<option value="${x.id}" ${x.id===sel?'selected':''}>${nomP(x.id)}</option>`)}</select>
  <div class="grid"><div><label>Du</label><input type="date" id="du"></div><div><label>Au</label><input type="date" id="au"></div></div><p class="muted">Les dates servent seulement pour « Toute une période ».</p>
  ${b?h`<div class="card"><b>Bilan</b><p>${b.faits}/${b.att.length} relevés prévus faits · ${b.nc.length} non-conformité(s), ${b.ouvertes.length} ouverte(s)</p>${b.manq.length?h`<details><summary>${b.manq.length} manquant(s)</summary><ul>${b.manq.map(t=>h`<li>${t.titre}</li>`)}</ul></details>`:''}</div>`:''}
  <p><button class="primary" data-a="${on(()=>imprimer(rapport(f())))}">PDF (imprimer → Enregistrer en PDF)</button></p><p><button data-a="${on(()=>telecharger('pms-farina-fuoco.csv',csv(f()),'text/csv'))}">CSV (tableur)</button></p>`;};

/* ---------- réglages ---------- */
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pms|'+s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
V.reglages=()=>{
  const N=[['tmax','Température maximale frigo et glacières (°C)'],['cuisson','Cuisson à cœur minimale (°C)'],['horsFroid','Hors froid produits sensibles, cumul maximal (min)'],['patonMin','Pâton : durée hors froid minimale (min)'],['patonMax','Pâton : durée hors froid maximale (min)'],['trajet','Trajet maximal (min)'],['poids','Poids d’un pâton (g)'],['patons','Pâtons au départ'],['contact','Temps de contact du désinfectant (min)']];
  const T=[['zones','Zones de nettoyage'],['produits','Produits'],['refrigeres','Produits réfrigérés'],['fournisseurs','Fournisseurs']];
  return h`<h1>Réglages</h1><p>Connecté : <b>${META.nom}</b> (${META.role})</p><button data-a="${on(async()=>{META.lock=true;await saveMeta();location.reload();})}">Verrouiller / changer d’utilisateur</button>
  ${isOwner()?h`<h2>Seuils (à confirmer avec la DDPP)</h2>${N.map(([k,l])=>h`<label>${l}</label><input id="r_${k}" inputmode="decimal" value="${reg(k)}">`)}
  <h2>Listes (une ligne par élément)</h2>${T.map(([k,l])=>h`<label>${l}</label><textarea id="r_${k}" rows="6">${reg(k).join('\n')}</textarea>`)}
  ${saveBtn(async()=>{for(const [k] of N){const v=num($('#r_'+k).value);if(Number.isNaN(v))return toast('Valeur illisible : '+k);if(v!==reg(k))await setReg(k,v);}
    for(const [k] of T){const v=$('#r_'+k).value.split('\n').map(x=>x.trim()).filter(Boolean);if(JSON.stringify(v)!==JSON.stringify(reg(k)))await setReg(k,v);}toast('Réglages enregistrés ✓');})}
  <h2>Codes sur CE téléphone (prêt à l’aide ou au contrôleur)</h2><label>Code aide</label><input id="ca" inputmode="numeric" autocomplete="off"><label>Code contrôleur (lecture)</label><input id="cc" inputmode="numeric" autocomplete="off">
  ${saveBtn(async()=>{for(const [id,role] of [['ca','aide'],['cc','controle']]){const c=$('#'+id).value.trim();if(!c)continue;if(c.length<6)return toast('6 caractères minimum');const k=await sha(c);if(META.codes[k]&&META.codes[k]!==role)return toast('Code déjà utilisé');for(const x in META.codes)if(META.codes[x]===role)delete META.codes[x];META.codes[k]=role;}await saveMeta();toast('Codes enregistrés');render();})}
  <h2>Google Sheet</h2><label>Adresse du script (se termine par /exec)</label><input id="url" value="${META.url}"><label>Code exploitant défini dans le script</label><input id="sc" type="password" autocomplete="off" placeholder="${META.syncCode?'(enregistré)':''}">
  ${saveBtn(async()=>{const url=$('#url').value.trim(),code=$('#sc').value.trim()||META.syncCode;if(url&&!/^https:\/\/script\.google\.com\//.test(url))return toast('Adresse inattendue');
    if(url){try{const r=await api({action:'ping'},url,code);if(r.role!=='exploitant')return toast('Ce code n’est pas celui de l’exploitant');}catch(e){return toast('Connexion refusée : '+e.message);}}
    if(url!==META.url){META.since=0;for(const r of R.values()){r.dirty=true;await idb('rec','readwrite',s=>{s.put(r)});}}
    META.url=url;META.syncCode=code;await saveMeta();toast(url?'Connecté au Google Sheet ✓':'Synchronisation désactivée');sync();})}
  ${META.url?h`<p><button data-a="${on(()=>{const l=location.href.split('#')[0]+'#/join='+encodeURIComponent(META.url);if(navigator.share)navigator.share({title:'Suivi PMS',url:l}).catch(()=>{});else prompt('Lien à transmettre (le code se communique à part)',l);})}">Partager le lien d’accès</button></p>`:''}`:''}
  <h2>Sauvegarde de secours</h2><button data-a="${on(()=>telecharger('sauvegarde-pms.json',JSON.stringify([...R.values()]),'application/json'))}">Télécharger toutes les données</button>
  ${isOwner()?h`<label>Restaurer une sauvegarde</label><input type="file" id="rest" accept=".json"><button data-a="${on(async()=>{const f=$('#rest').files[0];if(!f)return toast('Choisis un fichier');try{let n=0;for(const r of JSON.parse(await f.text())){if(!r.id||!r.table)continue;const o=R.get(r.id);if(o&&o.updatedAt>=r.updatedAt)continue;r.dirty=true;await idb('rec','readwrite',s=>{s.put(r)});R.set(r.id,r);n++;}toast(n+' enregistrement(s) restauré(s)');}catch(e){toast('Fichier illisible');}})}">Restaurer</button>`:''}
  ${isOwner()?h`<h2>Notifications</h2><button data-a="${on(async()=>{await askNotif();notifier('Test','Les notifications fonctionnent.');})}">Autoriser et tester</button>`:''}`;};

/* ---------- synchronisation ---------- */
async function api(body,url=META.url,code=META.syncCode){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),45000);
  try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({...body,code}),signal:c.signal});const j=await r.json();if(!j.ok)throw new Error(j.error||'refus');return j;}finally{clearTimeout(t);}
}
let syncing=false,syncErr='',syncT;
const scheduleSync=()=>{clearTimeout(syncT);syncT=setTimeout(sync,2500);};
async function pending(){return [...R.values()].filter(r=>r.dirty).length+(await idb('photos','readonly',s=>s.getAll())).filter(p=>!p.sent).length;}
async function sync(){
  if(syncing||!META.url||!navigator.onLine){header();return;}
  syncing=true;header();let changed=false;
  try{
    const dirty=canWrite()?[...R.values()].filter(r=>r.dirty):[];
    const envoi=dirty.slice(0,100).map(({dirty,...r})=>({...r,_detail:DETAIL[r.table]?DETAIL[r.table](r):''}));
    const res=await api({action:'sync',records:envoi,since:META.since||0});
    for(const s of envoi){const cur=R.get(s.id);if(cur&&cur.updatedAt===s.updatedAt){cur.dirty=false;await idb('rec','readwrite',x=>{x.put(cur)});}}
    for(const r of res.records){const cur=R.get(r.id);if(cur&&cur.updatedAt>=r.updatedAt&&!res.rejected?.includes(r.id))continue;r.dirty=false;await idb('rec','readwrite',x=>{x.put(r)});R.set(r.id,r);changed=true;}
    META.since=res.now;META.lastSync=now();await saveMeta();syncErr='';
    if(canWrite())for(const p of (await idb('photos','readonly',s=>s.getAll())).filter(p=>!p.sent)){await api({action:'photo',id:p.id,table:p.table,recordId:p.recordId,data:p.data});p.sent=true;await idb('photos','readwrite',s=>{s.put(p)});}
    if(dirty.length>100)scheduleSync();
  }catch(e){syncErr=e.message;}
  syncing=false;header();
  if(changed&&!(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))&&/^#\/(accueil|plan|prestations|alertes)?(\?.*)?$/.test(location.hash))render();
}
async function header(){
  if(!META.role)return;
  const n=await pending();
  const t=!META.url?'📱 Local':syncing?'⏳ Envoi…':n?`⏳ ${n} en attente`:'☁️ Synchronisé';
  const racine=/^(#\/(accueil|plan|releve|alertes|plus)?(\?.*)?)?$/.test(location.hash);
  $('#top').innerHTML=h`${racine?h`<b>🍕 Farina et Fuoco</b>`:h`<button class="retour" data-a="${on(()=>history.length>1?history.back():location.hash='#/accueil')}">‹ Retour</button>`}<button class="sync ${syncErr?'danger':''}" data-a="${on(()=>{if(!META.url)return toast('Données enregistrées sur ce téléphone. Google Sheet : voir Réglages.');if(syncErr)toast('Dernière erreur : '+syncErr);sync();})}">${t}</button>`;
}

/* ---------- rappels et minuteurs ---------- */
async function askNotif(){if('Notification' in window&&Notification.permission==='default')await Notification.requestPermission();}
async function notifier(t,body){if(!('Notification' in window)||Notification.permission!=='granted')return;try{const r=await navigator.serviceWorker?.getRegistration();if(r)r.showNotification(t,{body,icon:'icon-192.png'});else new Notification(t,{body});}catch(e){}}
async function checkTimers(){
  if(!canWrite())return;
  for(const l of all('lots_patons')){if(etatLot(l).late&&get(l.prestation)?.statut!=='clôturée'&&!get('nc_'+l.id)){await openNC(3,l.prestation,`Lot ${l.numero} de pâtons resté plus de ${reg('patonMax')} min hors froid.`,'Jeter les pâtons restants du lot.','nc_'+l.id);notifier('Lot de pâtons dépassé',`Lot ${l.numero}`);toast(`⚠ Lot ${l.numero} dépassé`);}}
  for(const x of all('hors_froid')){const id=`nc_hf_${x.prestation}_${x.produit}`;if(!get(id)&&cumul(x.prestation,x.produit)>reg('horsFroid')*60000){await openNC(4,x.prestation,`${x.produit} : plus de ${reg('horsFroid')} min cumulées hors froid.`,'Jeter le produit.',id);notifier('Produit à jeter',x.produit);alerte(`Jeter : ${x.produit}`,'Plus de 2 h cumulées hors du froid.');}}
}
function tick(){
  $$('[data-timer]').forEach(x=>{const r=reg('patonMax')*60000-(Date.now()-new Date(x.dataset.timer));x.textContent=r<0?'Dépassé de '+dur(r):'Reste '+dur(r);x.classList.toggle('nc',r<0);});
  const e=$('#contact');if(e&&META.contact){const r=META.contact-Date.now();e.textContent=r>0?`${Math.floor(r/60000)}:${String(Math.floor(r/1000)%60).padStart(2,'0')}`:'Contact terminé : rincer';}
  if(META.contact&&Date.now()>=META.contact&&META.contactFait!==META.contact){META.contactFait=META.contact;saveMeta();if(Date.now()-META.contact<60000){notifier('Temps de contact terminé','Rincer et sécher.');toast('Temps de contact terminé : rincer');navigator.vibrate?.([300,100,300]);}}
}
const notified=new Set();
function rappels(){
  const p=current();if(p)for(const t of plan(p)){const d=Date.now()-t.due;if(d>=0&&d<120000&&!done(p,t.k)&&!notified.has(t.k)){notified.add(t.k);notifier('Rappel PMS',t.titre);toast('Rappel : '+t.titre);}}
  if(META.rappelFrigo&&Date.now()>=META.rappelFrigo){const last=all('releves_frigo').pop();if(last&&+new Date(last.horodatage)>META.rappelFrigo-36e5+60000){META.rappelFrigo=0;saveMeta();}else if(!notified.has('frigo'+META.rappelFrigo)){notified.add('frigo'+META.rappelFrigo);notifier('Frigo','Revérifier la température.');}}
}

/* ---------- accès ---------- */
function ecranAcces(){
  const join=location.hash.startsWith('#/join=')?decodeURIComponent(location.hash.slice(7)):'';
  const premier=!META.codes;
  $('#top').innerHTML=h`<b>Farina et Fuoco · Suivi PMS</b>`;$('#nav').innerHTML='';
  $('#main').innerHTML=h`<div class="acces"><div class="grosico">🍕</div><h1>${premier?(join?'Rejoindre le suivi':'Bienvenue'):'Content de te revoir'}</h1>
  <label>Ton prénom</label><input id="nom" value="${META.nom}" autocomplete="off">
  <label>${premier&&!join?'Choisis un code (6 caractères minimum)':'Ton code'}</label><input id="code" type="password" autocomplete="off">
  ${premier?h`<details ${join?'open':''}><summary>Connecter à Google (facultatif, possible plus tard)</summary><label>Adresse du script</label><input id="url" value="${join}"><p class="muted">Avec une adresse, le code doit être celui enregistré dans Google.</p></details>`:''}
  <p><button class="primary" data-a="${on(async()=>{
    const nom=$('#nom').value.trim(),code=$('#code').value.trim();if(!need(nom,'Ton prénom ?')||!need(code,'Le code ?'))return;
    const k=await sha(code),url=premier?$('#url').value.trim():'';
    if(url){if(!/^https:\/\/script\.google\.com\//.test(url))return toast('Adresse inattendue');
      try{const r=await api({action:'ping'},url,code);META={url,syncCode:code,role:r.role,codes:{[k]:r.role},nom,since:0};}catch(e){return toast('Refusé : '+e.message);}}
    else if(premier){if(code.length<6)return toast('6 caractères minimum');META={codes:{[k]:'exploitant'},role:'exploitant',nom};}
    else{if(!META.codes[k])return toast('Code incorrect');META.role=META.codes[k];META.nom=nom;}
    META.lock=false;META.seen=Date.now();await saveMeta();navigator.storage?.persist?.();location.hash='#/accueil';start();
  })}">Entrer</button></p></div>`;
}
function render(){
  if(!META.role||META.lock)return;
  const [path,qs]=location.hash.replace(/^#\//,'').split('?');const name=V[path]?path:'accueil';
  for(const k in ACT)if(!$('#modal').querySelector(`[data-a="${k}"]`)&&!$('#top').querySelector(`[data-a="${k}"]`))delete ACT[k];
  $('#main').innerHTML=V[name](new URLSearchParams(qs||''));
  const k=ncOuvertes().length;
  $('#nav').innerHTML=h`${[['accueil','🏠','Accueil'],['plan','📋','Étapes'],['releve','➕','Noter'],['alertes','🚨','Alertes'],['plus','☰','Plus']].map(([r,i,l])=>h`<a href="#/${r}" class="${name===r?'on':''}"><span>${i}</span>${l}${r==='alertes'&&k?h`<em>${k}</em>`:''}</a>`)}`;
  header();tick();
}
let started=false;
function start(){
  render();sync();checkTimers();
  if(started)return;started=true;
  window.addEventListener('hashchange',()=>{closeModal();render();window.scrollTo(0,0);});
  window.addEventListener('online',sync);window.addEventListener('offline',header);
  setInterval(tick,1000);
  setInterval(async()=>{await checkTimers();rappels();META.seen=Date.now();saveMeta();
    const typing=$('#main input:focus, #main textarea:focus')||$$('#main input[inputmode], #main textarea').some(i=>i.value!==i.defaultValue);
    if(!typing&&$('#modal').hidden&&/^#\/(lot|accueil|plan)?(\?.*)?$/.test(location.hash))render();},30000);
  setInterval(sync,120000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkTimers();sync();}});
}
(async()=>{
  db=await openDB();await loadAll();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(!META.codes||META.lock||Date.now()-(META.seen||0)>12*36e5){META.lock=true;ecranAcces();}else start();
})();
