/* Lesley Lab: draft heuristics, not actual in-match inventory or calculated damage. */
(function(root, factory) {
  'use strict';
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  root.LesleyLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const heavyCC = new Set(['stun','knockup','knockback','freeze','polymorph','immobilize','taunt','fear','pull','displacement','throw']);
  const cleansingCC = new Set(['stun','knockup','knockback','freeze','polymorph','immobilize','taunt','fear','pull','displacement','throw']);
  const n = (h,k) => Number(h?.traits?.[k] || 0);
  const total = (arr,k) => arr.reduce((a,h)=>a+n(h,k),0);
  const uniq = a => [...new Set(a)];
  const cap = (v,min,max)=>Math.min(max,Math.max(min,v));
  const nameOf = h=>h?.name || '';

  function analyzeDraft(data, enemyNames=[], allyNames=[], opts={}) {
    const byName=new Map(data.heroes.map(h=>[h.name,h]));
    const enemies=uniq(enemyNames).filter(x=>x!=='Lesley').map(x=>byName.get(x)).filter(Boolean).slice(0,5);
    const allyNamesClean=uniq(allyNames).filter(x=>x!=='Lesley'&&!enemies.some(h=>h.name===x));
    const allies=allyNamesClean.map(x=>byName.get(x)).filter(Boolean).slice(0,4);
    const en=k=>total(enemies,k), al=k=>total(allies,k);
    const ccCount=enemies.filter(h=>(h.cc||[]).some(x=>heavyCC.has(x))).length;
    const cleanseCC=enemies.filter(h=>(h.cc||[]).some(x=>cleansingCC.has(x))).length;
    const suppress=enemies.filter(h=>(h.cc||[]).includes('suppress')).length;
    const stuns=enemies.reduce((s,h)=>s+(h.cc||[]).filter(x=>cleansingCC.has(x)).length,0);
    const prof=h=>data.profiles[h.name];
    const protection=allies.reduce((s,h)=>s+prof(h).peel*.75+prof(h).setup*.30+n(h,'Q')*.30+n(h,'H')*.22,0);
    const denial=enemies.reduce((s,h)=>s+prof(h).shotDenial,0);
    const heal=en('H')*1.95+en('S')*.59+en('L')*.47+en('Q')*.43;
    const bulky=en('T')*.83+en('F')*.41;
    const crowd=en('C')*.45+ccCount*.55+enemies.reduce((s,h)=>s+prof(h).interrupt*.15,0);
    const dive=cap(enemies.reduce((s,h)=>s+prof(h).access*.82+prof(h).mobility*.30+prof(h).burst*.20,0)-protection*.39,0,30);
    const physical=enemies.reduce((s,h)=>{
      const r=String(h.role||'').toLowerCase();
      const isPhysical=prof(h).damageTypes.includes('physical')||(/assassin|fighter|marksman/.test(r)&&n(h,'G')<2);
      return s+(isPhysical?(n(h,'D')*.66+n(h,'B')*.59+n(h,'A')*.40+n(h,'P')*.28):n(h,'D')*.10);
    },0);
    const magic=enemies.reduce((s,h)=>s+Math.max(n(h,'G'),prof(h).damageTypes.includes('magic')?1:0)*.77+(n(h,'G')>=2?n(h,'B')*.35:0),0);
    const physicalRisk=cap(physical*.88+dive*.45-protection*.25,0,35);
    const magicRisk=cap(magic*.92+en('C')*.09-protection*.24,0,35);
    const slow=enemies.reduce((s,h)=>s+((h.cc||[]).includes('slow')?1:0),0) + en('Z')*.25;
    const physicalEmergency=physicalRisk>=14 && dive>=9 && (protection<6 || physicalRisk>=19) && en('D')>=6;
    const magicEmergency=magicRisk>=7.4 && (dive>=3.4||en('B')>=5);
    const hardPhysical=physicalEmergency;
    const hardMagic=magicRisk>=5.3 && (dive>=2.7 || magicRisk>=7.8);
    const hardHeal=heal>=3.35;
    const hardControl=crowd>=5.0 || stuns>=5;
    const hardDive=dive>=4.8;
    const isSafe=dive<3.4&&crowd<4.0&&physicalRisk<5.4&&magicRisk<5.4;

    // Golden Staff conflicts with crit-focused model.
    // Boots cover positioning, control and lane pressure; attack-speed boots are not the default.
    const boots=(magicRisk>=3.6 && crowd>=3.8) || (hardControl && crowd>=5.0 && suppress===0)
      ? 'tough' : (physicalRisk>=6.2&&magicRisk<3.4 ? 'warrior' : 'rapid');

    const signals={heal,bulky,crowd,dive,physicalRisk,magicRisk,protection,slow,ccCount,
      stuns,suppress,hardPhysical,hardMagic,hardHeal,hardControl,hardDive,physicalEmergency,magicEmergency,denial};

    let spell='Flicker';
    // Purify cannot cleanse suppression. Choose only when multiple removable CC threats matter.
    if(suppress===0 && (cleanseCC>=2 || (cleanseCC===1&&crowd>=5.8)) &&
      crowd>=4.5 && (dive>=2.9 || crowd>=6.8)) spell='Purify';
    else if(suppress===0 && slow>=5.2&&cleanseCC===0&&dive<4.8&&crowd<4.7) spell='Sprint';

    // Score viable counter-items. These signals are *pre-match* draft estimates.
    // Emergency counters go earlier, but Lesley's 2 main damage items stay locked.
    const counter=[];
    if(hardHeal) counter.push({id:'sea',score:heal*1.18+2.2,reason:'Heal, regen, dan shield musuh tinggi'});
    if(hardPhysical) counter.push({id:'nature',score:physicalRisk*.95+(physicalEmergency?2.5:0),reason:'Ancaman dive/burst fisik'});
    if(hardMagic) counter.push({id:'meteor',score:magicRisk*.94+(magicEmergency?2.5:0),reason:'Ancaman burst magic'});
    if(dive>=8.2 && physicalRisk>=5.5 && magicRisk>=5.5)
      counter.push({id:'immortal',score:dive*.58+4,reason:'Ancaman campuran sangat berat; kesempatan hidup lagi'});
    counter.sort((a,b)=>b.score-a.score);
    const pick=counter.slice(0,2);
    const has=id=>pick.some(x=>x.id===id);

    // Enumerate candidate six-slot builds, with one boots slot and Berserker core.
    // Counter items are required only for selected draft threats. Compare the same
    // constraints across modes; no claims of exact in-game damage.
    const pool=['endless','gun','blade','hepta','hunter','dragon','haas','wind','roar','sea','nature','meteor','immortal'];
    const required=pick.map(x=>x.id);
    const optional=pool.filter(x=>!required.includes(x)&&(!['sea','nature','meteor','immortal'].includes(x)));
    const choices=[];
    function choose(start,arr,left){if(!left){choices.push(arr);return;}for(let i=start;i<=optional.length-left;i++)choose(i+1,[...arr,optional[i]],left-1);}
    choose(0,[],4-required.length);
    const modes=[['adaptive','Pasif adaptif'],['peak','Critical peak'],['speed','Attack speed / hybrid']];
    const model=ids=>{
      const t={attack:0,crit:0,critDamage:0,pen:0,cdr:0,speed:0};
      for(const id of ids)for(const k of Object.keys(t))t[k]+=data.items[id].model[k]||0;
      // 50% passive + 10% ultimate passive + assumed 5% Fatal; 10% emblem penetration.
      const chance=Math.min(1,(65+t.crit)/100),mult=(130+10+10+t.critDamage+t.pen)/100;
      // Normalized baseline 300: relative index, not literal HP damage.
      const base=300+t.attack,peak=base*mult,expected=base*(1+chance*(mult-1));
      return {...t,chance,mult,peak,expected};
    };
    const candidates=choices.flatMap(c=>(isSafe?['rapid','magic','swift']:[boots]).map(boot=>{
      const ids=[boot,'berserker',...required,...c];
      const m=model(ids);
      const range=ids.includes('gun')?1:0, sustain=ids.includes('haas')?1:0;
      const skill=ids.includes('endless')?1:0;
      const safety=1+range*(.045+dive*.007+denial*.004)+sustain*.018+(boot==='rapid'?.018:0);
      return {ids,metrics:m,scores:{adaptive:m.expected*safety*(1+m.cdr*.003+skill*.045+m.speed*.0006),peak:m.peak,speed:m.expected*(1+m.speed*.0045+m.cdr*.0015+skill*.018)*safety}};
    }));
    function ordered(ids,mode){
      const chosen=new Set(ids),out=[ids[0],'berserker'];
      const push=id=>{if(chosen.has(id)&&!out.includes(id))out.push(id);};
      if(physicalEmergency||magicEmergency)for(const x of pick)if((x.id==='nature'&&physicalEmergency)||(x.id==='meteor'&&magicEmergency))push(x.id);
      const pr=mode==='speed'?['haas','dragon','wind','gun','endless','blade','roar','hunter','hepta']:['dragon','endless','gun','blade','roar','hunter','hepta','haas','wind'];
      if(hardHeal && heal>=6)push('sea');
      for(const id of pr){push(id);if(out.length>=3&&hardHeal)push('sea');if(out.length>=3&&hardMagic)push('meteor');}
      for(const id of ids)push(id);
      return out;
    }
    const alternatives=modes.map(([mode,label])=>{
      const best=candidates.reduce((a,b)=>b.scores[mode]>a.scores[mode]?b:a);
      return {mode,label,order:ordered(best.ids,mode),metrics:best.metrics};
    });
    // One common draft objective for ALL candidate builds, not incomparable mode scores.
    // Passive remains the main source of value even with safe sustained firing windows.
    const pressure=cap((dive+crowd*.55+denial*.65-protection*.22)/12,0,1);
    const sustained=cap((bulky*.12+protection*.055-pressure*.75),0,1);
    const peakWeight=cap(.24+pressure*.24-sustained*.12,.12,.48);
    const speedWeight=.00035+sustained*.0032;
    const cdrWeight=.0015+pressure*.0035;
    const autoScore=c=>{
      const m=c.metrics, ids=c.ids;
      const shot=m.expected*(1-peakWeight)+m.peak*peakWeight;
      const spacing=1+(ids.includes('gun')? .035+pressure*.13:0)+(ids[0]==='rapid'? .012+pressure*.055:0);
      const repeat=1+Math.min(40,m.cdr)*cdrWeight+m.speed*speedWeight+(ids.includes('endless')?.02+pressure*.025:0);
      return shot*spacing*repeat;
    };
    const winner=candidates.reduce((a,b)=>autoScore(b)>autoScore(a)?b:a);
    const focus=sustained>=.55?'speed':pressure>=.45?'adaptive':'peak';
    const active={mode:focus,label:focus==='speed'?'Pasif + attack speed':focus==='adaptive'?'Pasif adaptif':'Critical / burst',order:ordered(winner.ids,focus),metrics:winner.metrics};
    const autoReason=focus==='speed'?'Frontline musuh dan/atau perlindungan teman memberi peluang serangan tambahan; pasif tetap utama.':focus==='adaptive'?'Ancaman masuk, CC atau penghalang tembakan membuat jarak dan siklus pasif lebih penting.':'Tekanan relatif rendah; model memberi bobot lebih besar pada damage per tembakan.';
    const autoAlternatives=alternatives.map(x=>({...x,autoScore:autoScore({ids:x.order,metrics:x.metrics})}));
    const order=active.order;
    const enemyProfiles=enemies.map(h=>({name:h.name,...prof(h)})).sort((a,b)=>b.counterScore-a.counterScore);
    const allyProfiles=allies.map(h=>({name:h.name,...prof(h)})).sort((a,b)=>b.synergyScore-a.synergyScore);
    // A late situational swap is advice, never a silent change in the six equipment slots.
    const lateSwap=hardHeal&&!order.includes('sea')?'Sea Halberd jika heal musuh mulai dominan':
      (hardPhysical&&!order.includes('nature')?'Wind of Nature jika assassin fisik menjadi ancaman utama':
      (hardMagic&&!order.includes('meteor')?'Rose Gold Meteor jika burst magic makin berat':
      (!hardPhysical&&!hardMagic&&!hardHeal?'Jual boots saat full build hanya jika posisi aman; utamakan item damage atau Immortality.':
      'Perhatikan item aktual lawan dan sesuaikan slot fleksibel saat pertandingan.')));

    let style='Hit & run';
    if(hardDive || hardControl) style='Sniper defensif';
    else if(bulky>=5) style='Kite frontline';
    else if(isSafe) style='Pickoff / poke';
    const tactics={
      'Hit & run':'Pancing pasif → tembak → Skill 1 → tembak lagi → mundur. Jangan diam untuk spam basic attack.',
      'Sniper defensif':'Tunggu diver/CC terlihat dulu. Sisakan Skill 2 untuk knockback, tembak dari sudut aman dan hindari ulti dekat assassin.',
      'Kite frontline':'Serang garis depan dengan empowered true damage, jaga jarak. Jangan memaksakan item physical penetration hanya karena ada tank.',
      'Pickoff / poke':'Cari sudut kabut, colek core dengan 2 empowered shot. Pindah posisi sesudah menembak; jangan memaksa duel panjang.'
    };
    const notes={
      swift:'Attack speed untuk ritme basic tambahan.',magic:'CDR membantu siklus skill dan pasif.',rapid:'Speed rotasi dan menjaga jarak saat sniper poke.',tough:'Magic/CC tinggi; jangan terpaku sepatu damage.',
      warrior:'Lane dan burst fisik lebih dominan.',berserker:'Core crit, memperbesar tembakan pasif.',
      endless:'Stat damage, mobilitas dan sustain untuk ritme skill → basic.',
      gun:'Ekstra jarak untuk hit-and-run dan spacing.',blade:'Raw physical attack menaikkan damage tembakan Lesley.',
      sea:'Antiheal situasional bila heal/regen/shield besar.',
      nature:'Aktifkan sebelum burst fisik; tidak memblokir damage magic/true.',
      meteor:'Shield darurat saat mage burst mengancam.',
      immortal:'Cadangan revive bila dive campuran berat.',
      hepta:'Poke first-hit saat aman dan target relatif mudah diisolasi.',
      hunter:'Physical attack, CDR dan penetrasi konversi crit.',dragon:'Crit chance dan CDR untuk siklus pasif.',haas:'Crit, attack speed dan sustain; alternatif hybrid.',wind:'Attack speed untuk basic beruntun, bukan fokus peak pasif.',roar:'Penetrasi dasar masuk model crit damage; bonus dinamis belum dimodelkan.'
    };
    const tags=[hardHeal?'Antiheal':null, hardPhysical?'Anti-fisik':null, hardMagic?'Anti-magic':null,
      hardControl?'CC berat':null,bulky>=5?'HP tebal':null,!hardHeal&&!hardPhysical&&!hardMagic?'Crit sniper':null].filter(Boolean).slice(0,3);
    return {order,spell,style,tactic:tactics[style],tags,signals,notes,lateSwap,metrics:active.metrics,alternatives:autoAlternatives,autoFocus:active.label,autoReason,autoScore:autoScore(winner),enemyProfiles,allyProfiles,
      emblem:'Marksman',talents:['Fatal','Weapon Master','Quantum Charge'],
      selectedCounters:pick.map(x=>x.id),explanations:pick,version:data.patch||'unknown'};
  }
  return {analyzeDraft};
});
