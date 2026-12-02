/* Jarvis para o MedVisit — comandos de voz sem IA (regras de texto).
   Coloque este arquivo na raiz do repositório e adicione, antes de </body> no index.html:
   <script src="jarvis-medvisit.js"></script> */
(function () {
  'use strict';
  var NOME = 'Rogério';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var voz = null, ouvindo = false, rec = null, btn = null;

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function p2(x) { return (x < 10 ? '0' : '') + x; }
  function iso(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function aviso(msg) { try { toast(msg, 3500); } catch (e) {} }

  /* ---------- voz de saída (feminina) ---------- */
  function escolherVoz() {
    if (!window.speechSynthesis) return;
    var v = speechSynthesis.getVoices().filter(function (x) { return /^pt/i.test(x.lang); });
    var fem = /luciana|francisca|maria|fernanda|vit[oó]ria|camila|thalita|female|feminina/i;
    var masc = /daniel|felipe|ricardo|antonio|ant[oô]nio|jo[aã]o|masc/i;
    voz = v.find(function (x) { return fem.test(x.name) && /pt-BR/i.test(x.lang); }) ||
          v.find(function (x) { return /google/i.test(x.name) && /pt-BR/i.test(x.lang) && !masc.test(x.name); }) ||
          v.find(function (x) { return /pt-BR/i.test(x.lang) && !masc.test(x.name); }) || v[0] || null;
  }
  if (window.speechSynthesis) { speechSynthesis.onvoiceschanged = escolherVoz; escolherVoz(); }
  function falar(t) {
    aviso(t);
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(t);
    u.lang = 'pt-BR'; if (voz) u.voice = voz; u.rate = 1.05; u.pitch = 1.05;
    speechSynthesis.speak(u);
  }

  /* ---------- datas e horas ---------- */
  var DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  function acharDia(n) {
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var d = new Date(hoje), m;
    if (/depois de amanha/.test(n)) d.setDate(d.getDate() + 2);
    else if (/amanha/.test(n)) d.setDate(d.getDate() + 1);
    else if (/\bhoje\b/.test(n)) { /* hoje */ }
    else if ((m = n.match(/\bdia (\d{1,2})\b/))) {
      d.setDate(+m[1]); if (d < hoje) d.setMonth(d.getMonth() + 1);
    } else {
      for (var i = 0; i < DIAS.length; i++) {
        if (new RegExp('\\b' + DIAS[i]).test(n)) {
          var diff = (i - hoje.getDay() + 7) % 7; if (diff === 0) diff = 7;
          d.setDate(d.getDate() + diff); break;
        }
      }
    }
    return d;
  }
  function acharHora(n) {
    if (/meio dia/.test(n)) return '12:00';
    var m = n.match(/\b(?:as|a)\s*(\d{1,2})\s*(?:h|horas?|:)?\s*(\d{2})?/) ||
            n.match(/\b(\d{1,2})\s*(?:h\b|horas?\b|:)\s*(\d{2})?/);
    if (!m) return '';
    var h = +m[1], mi = m[2] ? +m[2] : 0;
    if (h > 23 || mi > 59) return '';
    if (/tarde|noite/.test(n) && h < 12) h += 12;
    return p2(h) + ':' + p2(mi);
  }
  function nomeDia(d) {
    var h = iso(new Date()), a = new Date(); a.setDate(a.getDate() + 1);
    if (iso(d) === h) return 'hoje';
    if (iso(d) === iso(a)) return 'amanhã';
    return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  /* ---------- comandos ---------- */
  function consultarAgenda(n) {
    var d = acharDia(n), k = iso(d), itens = [];
    (agendamentos || []).forEach(function (a) { if (a.data === k) itens.push({ h: a.hora || '', t: a.desc }); });
    (cirurgias || []).forEach(function (c) { if (c.data === k) itens.push({ h: c.hora || '', t: 'cirurgia ' + (c.hospital || '') }); });
    itens.sort(function (a, b) { return a.h < b.h ? -1 : 1; });
    if (!itens.length) return 'Você não tem nada na agenda ' + nomeDia(d) + '.';
    return 'Para ' + nomeDia(d) + ', você tem ' + itens.length + ': ' +
      itens.map(function (i) { return (i.h ? 'às ' + i.h + ', ' : '') + i.t; }).join('; ') + '.';
  }

  function temDia(n) {
    return /amanha|\bhoje\b|\bdia \d{1,2}\b|segunda|terca|quarta|quinta|sexta|sabado|domingo/.test(n);
  }

  function agendarCirurgia(t, n) {
    var d = acharDia(n), hora = acharHora(n);
    var m = t.match(/\b(?:no|na|em|do|da)\s+((?:hospital|santa casa|cl[ií]nica|policl[ií]nica|fundação|fundacao)[^,.]*?)(?=\s+(?:amanh|hoje|dia\s|às|as\s|\d|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)|$)/i);
    if (!m) return 'Em qual hospital será a cirurgia? Diga, por exemplo: agendar cirurgia no Hospital da Baleia dia 10 às 8 horas.';
    var c = {
      id: 'cir' + Date.now(), data: iso(d), hospital: m[1].trim().toUpperCase(),
      medico: '', paciente: '', conv: '', status: (typeof cirStatusAtual !== 'undefined' ? cirStatusAtual : ''),
      procedimento: '', material: '', valor: 0, comissaoPct: 3, comissaoValor: 0,
      obs: 'Criado pelo Jarvis' + (hora ? ' (horário ' + hora + ')' : ''), itens: [], orcId: null, updatedAt: Date.now()
    };
    cirurgias.unshift(c);
    try { saveNewData(); } catch (e) {}
    try { fbPutRecord('cirurgias', c); } catch (e) {}
    try { rCirurgias(); } catch (e) {}
    return 'Cirurgia agendada: ' + c.hospital + ', ' + nomeDia(d) + (hora ? ' às ' + hora : '') + '. Complete médico e paciente na aba Cirurgias.';
  }

  function agendar(t, n) {
    if (!temDia(n)) return 'Para qual dia? Diga, por exemplo: agendar ' + (/cirurgia/.test(n) ? 'cirurgia no Hospital da Baleia' : 'reunião') + ' amanhã às 9 horas.';
    if (/cirurgia/.test(n)) return agendarCirurgia(t, n);
    var d = acharDia(n), hora = acharHora(n);
    var desc = t
      .replace(/^\s*(?:jarvis[,\s]*)?(?:por favor[,\s]*)?(?:agend\w+|marc\w+|anot\w+)\s*(?:um|uma|o|a)?\s*/i, '')
      .replace(/\b(?:depois de )?(?:amanh[ãa]|hoje)/gi, '')
      .replace(/\b(?:na |para |pra |no )?(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?/gi, '')
      .replace(/\bdia \d{1,2}\b/gi, '')
      .replace(/meio[- ]dia/gi, '')
      .replace(/(?:\s|^)(?:às|as|a)\s*\d{1,2}\s*(?:h|horas?|:)?\s*\d{0,2}(?:\s*da\s*(?:manhã|manha|tarde|noite))?/gi, ' ')
      .replace(/\s+/g, ' ').replace(/^(?:para|pra|que|de)\s+/i, '').trim();
    if (!desc) return 'O que devo agendar? Diga, por exemplo: agendar visita ao Dr. Carlos amanhã às 9 horas.';
    var tipo = /visit/.test(n) ? 'visita' : /reuni/.test(n) ? 'reuniao' : /cirurgia|entrega/.test(n) ? 'entrega' : 'outro';
    var obj = { id: 'agd' + Date.now(), data: iso(d), hora: hora, desc: cap(desc), tipo: tipo, obs: 'Criado pelo Jarvis', updatedAt: Date.now() };
    agendamentos.push(obj);
    saveAgd_data();
    try { fbPutRecord('agendamentos', obj); } catch (e) {}
    try { rCal(); rUpcoming(); } catch (e) {}
    return 'Agendado: ' + obj.desc + ', ' + nomeDia(d) + (hora ? ' às ' + hora : '') + '.';
  }

  function acharMedico(n) {
    var melhor = null, pontos = 0;
    (docs || []).forEach(function (doc) {
      var toks = norm(doc.nome).split(/\s+/).filter(function (x) { return x.length > 3 && !/^(dr|dra|doutor|doutora)$/.test(x); });
      var p = toks.filter(function (x) { return n.indexOf(x) >= 0; }).length;
      if (p > pontos) { pontos = p; melhor = doc; }
    });
    return melhor;
  }

  function registrarVisita(t, n) {
    var doc = acharMedico(n);
    if (!doc) return 'Não achei esse médico no cadastro. Diga o nome como está no MedVisit.';
    var m = t.match(/\b(?:dizendo|nota|obs|observa[çc][ãa]o|falei|conversamos|que)\s+(.+)$/i);
    var entry = {
      id: 'v' + Date.now(), medico: doc.nome, esp: doc.esp, data: d2x(iso(new Date())), proxima: null,
      local: doc.hosp || doc.local || '', objetivo: '', nota: m ? cap(m[1].trim()) : '', reminder: false, updatedAt: Date.now()
    };
    visits.unshift(entry);
    saveData(); render();
    try { fbPutRecord('visits', entry); } catch (e) {}
    return 'Visita registrada: ' + doc.nome + ', hoje.';
  }

  function contagens(n) {
    if (/orcamento/.test(n)) {
      var ab = (orcs || []).filter(function (o) { return /^aberto$/i.test(o.status || ''); });
      var tot = ab.reduce(function (s, o) { return s + (+o.valor || 0); }, 0);
      return 'Você tem ' + ab.length + ' orçamentos em aberto, somando ' +
        tot.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) + '.';
    }
    if (/cirurgia/.test(n)) {
      var mes = iso(new Date()).slice(0, 7);
      var c = (cirurgias || []).filter(function (x) { return (x.data || '').indexOf(mes) === 0; });
      return 'Você tem ' + c.length + ' cirurgias neste mês.';
    }
    return null;
  }

  function processar(t) {
    t = (t || '').replace(/^\s*jarvis[,\s]*/i, '').trim();
    var n = norm(t), r = null;
    try {
      if (/\b(registr\w+|fiz|fui|visitei)\b.*visita|visita.*\b(registr\w+|fiz|fui)\b|\bvisitei\b/.test(n)) r = registrarVisita(t, n);
      else if (/\b(agend\w+|marc\w+|anot\w+)\b/.test(n)) r = agendar(t, n);
      else if (/(o que|quais|que).*(tenho|compromisso)|minha agenda|agenda d/.test(n)) r = consultarAgenda(n);
      else if (/quant(os|as)/.test(n)) r = contagens(n);
      if (!r) r = 'Não entendi, ' + NOME + '. Posso agendar compromissos, registrar visitas, ler sua agenda e contar orçamentos ou cirurgias.';
    } catch (e) {
      r = 'Deu erro ao executar o comando. Tente de novo.';
      console.error('Jarvis:', e);
    }
    falar(r);
  }

  /* ---------- botão e microfone ---------- */
  function parar() { try { if (rec) { rec.onend = null; rec.abort(); } } catch (e) {} ouvindo = false; pintar(); }
  function pintar() {
    if (!btn) return;
    btn.style.background = ouvindo ? '#ffb23e' : '#0b3a52';
    btn.style.boxShadow = ouvindo ? '0 0 0 6px #ffb23e55' : '0 2px 10px #0006';
    btn.setAttribute('aria-pressed', String(ouvindo));
  }
  function ouvir() {
    if (ouvindo) { parar(); return; }
    if (!SR) { var x = window.prompt('Jarvis — o que você precisa?'); if (x) processar(x); return; }
    var final = '';
    rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = false; rec.continuous = false;
    rec.onstart = function () { ouvindo = true; pintar(); aviso('Ouvindo…'); };
    rec.onresult = function (ev) { for (var i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) final += ev.results[i][0].transcript; };
    rec.onerror = function (ev) {
      ouvindo = false; pintar();
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') aviso('Microfone bloqueado. Libere nas permissões do site.');
    };
    rec.onend = function () { ouvindo = false; pintar(); if (final.trim()) processar(final); };
    try { rec.start(); } catch (e) { ouvindo = false; pintar(); }
  }
  function criarBotao() {
    btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = '🎙'; btn.title = 'Jarvis'; btn.setAttribute('aria-label', 'Falar com o Jarvis');
    btn.style.cssText = 'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));width:56px;height:56px;border-radius:50%;border:2px solid #46d5ff;color:#fff;font-size:26px;cursor:pointer;z-index:9999;';
    btn.onclick = ouvir;
    document.body.appendChild(btn); pintar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarBotao); else criarBotao();
})();
