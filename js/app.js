// ===== Ramdev Enterprise: the app =====
(function () {
  'use strict';
  const C = window.APP_CONFIG;
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ramdev-auth' }
  });

  // ---------- state ----------
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const S = {
    lang: localStorage.getItem('lang') || C.DEFAULT_LANG,
    profile: null, tab: null, sub: null,
    month: today().slice(0, 7), khata: 'all',
    m: { khatas: [], karigars: [], designs: [], cats: [], people: {} }
  };
  const isOwner = () => S.profile && S.profile.role === 'owner';

  // ---------- helpers ----------
  const t = (k) => (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
  const $ = (sel) => document.querySelector(sel);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const num = (v) => Number(v || 0);
  const money = (v) => (num(v) < 0 ? '−' : '') + '₹' + Math.abs(Math.round(num(v))).toLocaleString('en-IN');
  const count = (v) => Math.round(num(v)).toLocaleString('en-IN');
  const byId = (list, id) => list.find((x) => String(x.id) === String(id));
  const dName = (id) => { const d = byId(S.m.designs, id); return d ? (d.code + ' · ' + d.name) : '—'; };
  const kName = (id) => { const k = byId(S.m.karigars, id); return k ? k.name : '—'; };
  const khName = (id) => { const k = byId(S.m.khatas, id); return k ? k.name : t('common'); };
  const catName = (id) => { const c = byId(S.m.cats, id); return c ? c.name : '—'; };
  function monthRange(ym) {
    const [y, m] = ym.split('-').map(Number);
    const end = m === 12 ? (y + 1) + '-01-01' : y + '-' + String(m + 1).padStart(2, '0') + '-01';
    return [ym + '-01', end];
  }
  function monthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return t('months').split(',')[m - 1] + ' ' + y;
  }
  function toast(msg, bad) {
    const el = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  async function q(promise) {
    const { data, error } = await promise;
    if (error) { console.error(error); toast(t('error') + ': ' + error.message, true); throw error; }
    return data;
  }
  function khataFilter(query, col = 'khata_id') {
    return S.khata === 'all' ? query : query.eq(col, S.khata);
  }
  function setLang(l) {
    S.lang = l; localStorage.setItem('lang', l);
    document.documentElement.lang = l === 'en' ? 'en' : l;
    render();
  }

  // ---------- data ----------
  async function loadMasters() {
    const [kh, ka, de, ca] = await Promise.all([
      q(sb.from('khatas').select('*').order('id')),
      q(sb.from('karigars').select('*').order('name')),
      q(sb.from('designs').select('*').order('code')),
      q(sb.from('expense_categories').select('*').order('sort'))
    ]);
    S.m.khatas = kh; S.m.karigars = ka; S.m.designs = de; S.m.cats = ca;
    if (isOwner()) {
      const p = await q(sb.from('profiles').select('*').order('created_at'));
      S.m.people = Object.fromEntries(p.map((x) => [x.id, x]));
      S.m.users = p;
    }
  }

  // ---------- auth ----------
  async function start() {
    document.documentElement.lang = S.lang === 'en' ? 'en' : S.lang;
    const { data } = await sb.auth.getSession();
    if (!data.session) return renderLogin();
    const prof = await sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle();
    if (!prof.data || !prof.data.active) { await sb.auth.signOut(); return renderLogin(t('noAccess')); }
    S.profile = prof.data;
    try { await loadMasters(); } catch (e) { return; }
    S.tab = isOwner() ? 'home' : 'entry';
    render();
  }

  async function renderLogin(msg) {
    const app = $('#app'); app.replaceChildren();
    let firstRun = false;
    try { const r = await sb.rpc('owner_exists'); firstRun = r.data === false; } catch (e) { /* offline */ }
    const user = h('input', { id: 'lu', autocomplete: 'username', autocapitalize: 'none', required: true });
    const pass = h('input', { id: 'lp', type: 'password', autocomplete: firstRun ? 'new-password' : 'current-password', required: true, minlength: 6 });
    const name = h('input', { id: 'ln', required: true });
    const err = h('p', { class: 'err', role: 'alert' }, msg || '');
    const btn = h('button', { class: 'btn primary big', type: 'submit' }, firstRun ? t('createOwner') : t('login'));
    const form = h('form', { class: 'card login', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true;
      const u = user.value.trim().toLowerCase();
      try {
        if (firstRun) {
          const r = await sb.functions.invoke('users', { body: { action: 'bootstrap', username: u, password: pass.value, name: name.value } });
          if (r.error || (r.data && r.data.error)) throw new Error((r.data && r.data.error) || r.error.message);
        }
        const { error } = await sb.auth.signInWithPassword({ email: u + '@' + C.LOGIN_DOMAIN, password: pass.value });
        if (error) throw new Error(t('badLogin'));
        start();
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    } },
      h('div', { class: 'brand' }, C.BUSINESS_NAME),
      firstRun ? h('p', { class: 'muted' }, t('firstRunHelp')) : null,
      firstRun ? h('label', { for: 'ln' }, t('yourName')) : null, firstRun ? name : null,
      h('label', { for: 'lu' }, t('username')), user,
      h('label', { for: 'lp' }, t('password')), pass,
      err, btn,
      langSwitch()
    );
    app.appendChild(h('div', { class: 'login-wrap' }, form));
    user.focus();
  }

  function langSwitch() {
    return h('div', { class: 'lang', role: 'group', 'aria-label': 'Language' },
      [['hi', 'हिंदी'], ['gu', 'ગુજરાતી'], ['en', 'English']].map(([k, l]) =>
        h('button', { type: 'button', class: S.lang === k ? 'on' : '', onclick: () => setLang(k) }, l)));
  }

  // ---------- shell ----------
  function tabs() {
    return isOwner()
      ? [['home', '⌂', t('tHome')], ['orders', '▤', t('tOrders')], ['karigar', '☺', t('tKarigar')], ['kharcha', '₹', t('tKharcha')], ['entry', '+', t('tEntry')]]
      : [['entry', '+', t('tEntry')], ['mine', '☰', t('tMine')], ['settings', '⚙', t('tSettings')]];
  }
  function go(tab, sub) { S.tab = tab; S.sub = sub || null; render(); window.scrollTo(0, 0); }

  function header() {
    const showMonth = ['home', 'orders', 'karigar', 'kharcha', 'mine', 'all'].includes(S.tab);
    const showKhata = isOwner() && ['home', 'karigar', 'kharcha'].includes(S.tab);
    return h('header', { class: 'top' },
      h('div', { class: 'row' },
        h('div', null, h('div', { class: 'brand' }, C.BUSINESS_NAME),
          h('div', { class: 'sub' }, S.profile.name + ' · ' + t('role_' + S.profile.role))),
        isOwner() ? h('button', { class: 'icon', 'aria-label': t('tSettings'), onclick: () => go('settings') }, '⚙') : null),
      showMonth ? h('div', { class: 'row gap' },
        h('button', { class: 'icon sm', 'aria-label': t('prevMonth'), onclick: () => shiftMonth(-1) }, '‹'),
        h('div', { class: 'month' }, monthLabel(S.month)),
        h('button', { class: 'icon sm', 'aria-label': t('nextMonth'), onclick: () => shiftMonth(1) }, '›')) : null,
      showKhata ? h('div', { class: 'chips' },
        [['all', t('allKhata')], ...S.m.khatas.filter((k) => k.active).map((k) => [String(k.id), k.name])].map(([id, l]) =>
          h('button', { class: S.khata === id ? 'on' : '', onclick: () => { S.khata = id; render(); } }, l))) : null
    );
  }
  function shiftMonth(d) {
    let [y, m] = S.month.split('-').map(Number); m += d;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    S.month = y + '-' + String(m).padStart(2, '0'); render();
  }
  function nav() {
    return h('nav', { class: 'tabs', 'aria-label': 'Menu' },
      tabs().map(([id, ic, l]) => h('button', { class: S.tab === id ? 'on' : '', onclick: () => go(id) },
        h('span', { class: 'ic', 'aria-hidden': 'true' }, ic), h('span', null, l))));
  }

  async function render() {
    if (!S.profile) return renderLogin();
    const app = $('#app');
    const main = h('main', { class: 'main' }, h('div', { class: 'loading' }, t('loading')));
    app.replaceChildren(header(), main, nav());
    const screens = { home: screenHome, orders: screenOrders, karigar: screenKarigar, kharcha: screenKharcha,
      entry: screenEntry, form: screenForm, mine: screenList, all: screenList, settings: screenSettings, master: screenMaster, users: screenUsers, export: screenExport };
    try {
      const content = await (screens[S.tab] || screenEntry)();
      main.replaceChildren(...[].concat(content).flat(Infinity).filter((x) => x instanceof Node));
    } catch (e) { main.replaceChildren(h('p', { class: 'err' }, t('error'))); }
  }

  // ---------- HOME ----------
  async function screenHome() {
    const [a, b] = monthRange(S.month);
    const wkAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
    const [disp, recv, exps, status, dispAll, pays, kh, tasks] = await Promise.all([
      q(sb.from('dispatch').select('pcs,rate').gte('date', a).lt('date', b)),
      q(khataFilter(sb.from('work_receive').select('pcs,rate,karigar_id').gte('date', a).lt('date', b))),
      q(khataFilter(sb.from('expenses').select('amount,khata_id').gte('date', a).lt('date', b))),
      q(sb.rpc('design_status')),
      q(sb.from('dispatch').select('pcs,rate')),
      q(sb.from('payments_in').select('amount')),
      q(khataFilter(sb.from('kharchi').select('amount').gte('date', wkAgo))),
      q(sb.from('tasks').select('*').eq('done', false).order('due_date', { nullsFirst: false }).limit(10))
    ]);
    const income = disp.reduce((s, r) => s + r.pcs * r.rate, 0);
    const pay = recv.reduce((s, r) => s + r.pcs * r.rate, 0);
    const exp = exps.reduce((s, r) => s + num(r.amount), 0);
    const made = recv.reduce((s, r) => s + r.pcs, 0);
    const kars = new Set(recv.map((r) => r.karigar_id)).size;
    let godown = 0, godownVal = 0;
    status.forEach((s) => { const g = Math.max(num(s.made) - num(s.sent), 0); godown += g; const d = byId(S.m.designs, s.design_id); godownVal += g * (d ? num(d.vepari_rate) : 0); });
    const due = dispAll.reduce((s, r) => s + r.pcs * r.rate, 0) - pays.reduce((s, r) => s + num(r.amount), 0);
    const wk = kh.reduce((s, r) => s + num(r.amount), 0);
    const profit = income - pay - exp;
    const note = S.khata !== 'all' ? h('p', { class: 'muted small' }, t('incomeAllNote')) : null;

    return [
      h('section', { class: 'card hero' },
        h('div', { class: 'muted' }, t('profit')),
        h('div', { class: 'big ' + (profit < 0 ? 'neg' : 'pos') }, money(profit)),
        h('div', { class: 'grid2' },
          stat(t('income'), money(income)), stat(t('karigarPay'), money(pay), 'neg'),
          stat(t('otherExp'), money(exp), 'neg'), stat(t('madePcs'), count(made), null, kars + ' ' + t('karigarCount'))),
        note),
      h('div', { class: 'grid2' },
        tile(t('godownPcs'), count(godown), t('worth') + ' ' + money(godownVal), () => go('orders')),
        tile(t('vepariDue'), money(due), t('allTime'), () => go('orders')),
        tile(t('kharchiWeek'), money(wk), t('last7'), () => go('karigar')),
        tile(t('newEntry'), '+', t('tapToAdd'), () => go('entry'))),
      taskCard(tasks)
    ];
  }
  function stat(label, value, cls, sub) {
    return h('div', { class: 'stat' }, h('span', { class: 'muted small' }, label), h('span', { class: 'v ' + (cls || '') }, value), sub ? h('span', { class: 'muted small' }, sub) : null);
  }
  function tile(label, value, sub, onclick) {
    return h('button', { class: 'card tile', onclick }, h('span', { class: 'muted small' }, label), h('span', { class: 'v' }, value), h('span', { class: 'muted small' }, sub));
  }
  function taskCard(tasks) {
    return h('section', { class: 'card' },
      h('div', { class: 'row' }, h('h2', null, t('todayTasks')), h('button', { class: 'btn sm', onclick: () => go('form', 'tasks') }, '+ ' + t('add'))),
      tasks.length ? tasks.map((tk) => h('label', { class: 'task' },
        h('input', { type: 'checkbox', onchange: async (e) => { await q(sb.from('tasks').update({ done: e.target.checked }).eq('id', tk.id)); toast(t('saved')); } }),
        h('span', null, tk.title, tk.due_date ? h('span', { class: 'muted small' }, '  · ' + tk.due_date) : null))) : h('p', { class: 'muted' }, t('noTasks')));
  }

  // ---------- ORDERS & GODOWN ----------
  async function screenOrders() {
    const [a, b] = monthRange(S.month);
    const [status, disp, dispAll, pays] = await Promise.all([
      q(sb.rpc('design_status')),
      q(sb.from('dispatch').select('design_id,pcs,rate').gte('date', a).lt('date', b)),
      q(sb.from('dispatch').select('pcs,rate')),
      q(sb.from('payments_in').select('amount,date'))
    ]);
    const rows = status.filter((s) => num(s.ordered) || num(s.made) || num(s.sent))
      .map((s) => ({ ...s, d: byId(S.m.designs, s.design_id) })).filter((s) => s.d);
    const billBy = {};
    disp.forEach((r) => { billBy[r.design_id] = billBy[r.design_id] || { pcs: 0, amt: 0 }; billBy[r.design_id].pcs += r.pcs; billBy[r.design_id].amt += r.pcs * r.rate; });
    const bill = Object.values(billBy).reduce((s, x) => s + x.amt, 0);
    const totalDisp = dispAll.reduce((s, r) => s + r.pcs * r.rate, 0);
    const paid = pays.reduce((s, r) => s + num(r.amount), 0);
    const paidMonth = pays.filter((p) => p.date >= a && p.date < b).reduce((s, r) => s + num(r.amount), 0);

    return [
      h('div', { class: 'row' }, h('h2', null, t('ordersTitle')),
        h('div', { class: 'row gap' }, h('button', { class: 'btn sm', onclick: () => go('form', 'orders') }, '+ ' + t('f_orders')),
          h('button', { class: 'btn sm', onclick: () => go('form', 'dispatch') }, '+ ' + t('f_dispatch')))),
      rows.length ? rows.map((s) => {
        const ord = num(s.ordered), made = num(s.made), sent = num(s.sent);
        const base = Math.max(ord, made, 1);
        const gd = Math.max(made - sent, 0), left = Math.max(ord - made, 0);
        return h('section', { class: 'card' },
          h('div', { class: 'row' }, h('strong', null, s.d.code + ' · ' + s.d.name), h('span', { class: 'muted small' }, '₹' + num(s.d.vepari_rate) + ' ' + t('perPc'))),
          h('div', { class: 'bar' }, h('i', { class: 'a', style: 'width:' + (sent / base * 100) + '%' }), h('i', { class: 'b', style: 'width:' + (gd / base * 100) + '%' })),
          h('div', { class: 'grid4' }, mini(ord, t('ordered')), mini(sent, t('sent'), 'pos'), mini(gd, t('godown'), 'warn'), mini(left, t('toMake'))),
          h('div', { class: 'muted small' }, t('cutTotal') + ': ' + count(s.cut) + ' · ' + t('madeTotal') + ': ' + count(made)));
      }) : h('p', { class: 'muted card' }, t('noOrders')),
      h('section', { class: 'card dark' },
        h('div', { class: 'small' }, t('monthBill') + ' · ' + monthLabel(S.month)),
        h('div', { class: 'big' }, money(bill)),
        Object.entries(billBy).map(([id, x]) => h('div', { class: 'small' }, dName(id) + ': ' + count(x.pcs) + ' ' + t('pcs') + ' = ' + money(x.amt)))),
      h('section', { class: 'card' },
        h('div', { class: 'row' }, h('h2', null, t('vepariAccount')), isOwner() ? h('button', { class: 'btn sm', onclick: () => go('form', 'payments_in') }, '+ ' + t('f_payments_in')) : null),
        line(t('totalDelivered'), money(totalDisp)), line(t('received'), money(paid)), line(t('receivedMonth'), money(paidMonth)),
        h('hr'), line(t('vepariDue'), money(totalDisp - paid), 'strong'))
    ];
  }
  const mini = (v, l, cls) => h('div', { class: 'mini' }, h('span', { class: 'v ' + (cls || '') }, count(v)), h('span', { class: 'muted small' }, l));
  const line = (a, b, cls) => h('div', { class: 'line ' + (cls || '') }, h('span', null, a), h('span', null, b));

  // ---------- KARIGAR PAGAR ----------
  async function screenKarigar() {
    const [a, b] = monthRange(S.month);
    const [recv, kh, paid] = await Promise.all([
      q(khataFilter(sb.from('work_receive').select('karigar_id,design_id,pcs,rate').gte('date', a).lt('date', b))),
      q(khataFilter(sb.from('kharchi').select('karigar_id,amount').gte('date', a).lt('date', b))),
      q(sb.from('salary_paid').select('karigar_id,amount').eq('month', S.month))
    ]);
    const map = {};
    const get = (id) => (map[id] = map[id] || { id, lines: {}, gross: 0, pcs: 0, kh: 0, paid: 0 });
    recv.forEach((r) => { const k = get(r.karigar_id); const key = r.design_id + '@' + r.rate; k.lines[key] = k.lines[key] || { design: r.design_id, rate: r.rate, pcs: 0 }; k.lines[key].pcs += r.pcs; k.gross += r.pcs * r.rate; k.pcs += r.pcs; });
    kh.forEach((r) => { get(r.karigar_id).kh += num(r.amount); });
    paid.forEach((r) => { if (map[r.karigar_id]) map[r.karigar_id].paid += num(r.amount); });
    S.m.karigars.filter((k) => k.active && (S.khata === 'all' || String(k.khata_id) === S.khata)).forEach((k) => get(k.id));
    const list = Object.values(map).map((k) => ({ ...k, name: kName(k.id), baki: k.gross - k.kh - k.paid })).sort((x, y) => x.name.localeCompare(y.name));
    const tot = list.reduce((s, k) => ({ gross: s.gross + k.gross, kh: s.kh + k.kh, baki: s.baki + k.baki }), { gross: 0, kh: 0, baki: 0 });
    const sel = S.sub && list.find((k) => String(k.id) === String(S.sub));

    if (sel) return slip(sel);
    return [
      h('div', { class: 'row' }, h('h2', null, t('karigarTitle')),
        h('button', { class: 'btn sm', onclick: () => go('form', 'kharchi') }, '+ ' + t('f_kharchi'))),
      h('section', { class: 'card' }, line(t('grossPay'), money(tot.gross)), line(t('kharchiGiven'), '− ' + money(tot.kh)), h('hr'), line(t('balanceAll'), money(tot.baki), 'strong')),
      list.map((k) => h('button', { class: 'card item', onclick: () => go('karigar', k.id) },
        h('span', null, h('strong', null, k.name), h('span', { class: 'muted small' }, count(k.pcs) + ' ' + t('pcs') + ' · ' + t('kharchi') + ' ' + money(k.kh))),
        h('span', { class: 'right' }, h('span', { class: 'muted small' }, t('balance')), h('strong', { class: k.baki < 0 ? 'neg' : 'pos' }, money(k.baki)))))
    ];
  }
  function slip(k) {
    const kar = byId(S.m.karigars, k.id) || {};
    const lines = Object.values(k.lines);
    const text = [C.BUSINESS_NAME, t('slip') + ' · ' + monthLabel(S.month), k.name, '']
      .concat(lines.map((l) => dName(l.design) + ': ' + l.pcs + ' × ₹' + num(l.rate) + ' = ' + money(l.pcs * l.rate)))
      .concat(['', t('grossPay') + ': ' + money(k.gross), t('kharchiGiven') + ': − ' + money(k.kh)])
      .concat(k.paid ? [t('alreadyPaid') + ': − ' + money(k.paid)] : [])
      .concat([t('payNow') + ': ' + money(k.baki)]).join('\n');
    const phone = (kar.phone || '').replace(/\D/g, '');
    const wa = 'https://wa.me/' + (phone ? (phone.length === 10 ? '91' + phone : phone) : '') + '?text=' + encodeURIComponent(text);
    return [
      h('button', { class: 'btn ghost', onclick: () => go('karigar') }, '‹ ' + t('back')),
      h('section', { class: 'card' },
        h('h2', null, k.name + ' · ' + t('slip')),
        h('div', { class: 'muted small' }, monthLabel(S.month) + ' · ' + khName(kar.khata_id)),
        lines.length ? lines.map((l) => line(dName(l.design) + '  ' + l.pcs + ' × ₹' + num(l.rate), money(l.pcs * l.rate))) : h('p', { class: 'muted' }, t('noWork')),
        h('hr'),
        line(t('grossPay'), money(k.gross)),
        line(t('kharchiGiven'), '− ' + money(k.kh), 'neg'),
        k.paid ? line(t('alreadyPaid'), '− ' + money(k.paid), 'neg') : null,
        h('hr'),
        line(t('payNow'), money(k.baki), 'strong'),
        h('a', { class: 'btn wa big', href: wa, target: '_blank', rel: 'noopener' }, t('sendWhatsapp')),
        isOwner() && k.baki > 0 ? h('button', { class: 'btn primary big', onclick: async () => {
          if (!confirm(t('confirmPaid') + ' ' + money(k.baki) + '?')) return;
          await q(sb.from('salary_paid').insert({ month: S.month, karigar_id: k.id, amount: k.baki, date: today() }));
          toast(t('saved')); render();
        } }, t('markPaid') + ' ' + money(k.baki)) : null)
    ];
  }

  // ---------- KHARCHA ----------
  async function screenKharcha() {
    const [a, b] = monthRange(S.month);
    const rows = await q(khataFilter(sb.from('expenses').select('*').gte('date', a).lt('date', b).order('date', { ascending: false })));
    const by = {};
    rows.forEach((r) => { by[r.category_id] = (by[r.category_id] || 0) + num(r.amount); });
    const total = rows.reduce((s, r) => s + num(r.amount), 0);
    return [
      h('div', { class: 'row' }, h('h2', null, t('kharchaTitle')), h('button', { class: 'btn sm', onclick: () => go('form', 'expenses') }, '+ ' + t('add'))),
      h('section', { class: 'card' },
        Object.entries(by).sort((x, y) => y[1] - x[1]).map(([id, v]) => line(catName(id), money(v))),
        Object.keys(by).length ? null : h('p', { class: 'muted' }, t('nothingYet')),
        h('hr'), line(t('total'), money(total), 'strong')),
      h('h2', null, t('entries')),
      rows.map((r) => entryRow('expenses', r))
    ];
  }

  // ---------- ENTRY ----------
  function screenEntry() {
    const forms = FORMS.filter((f) => !f.owner || isOwner());
    return [
      h('h2', null, t('newEntry')),
      h('div', { class: 'grid2' }, forms.map((f) => h('button', { class: 'card tile entry', onclick: () => go('form', f.id) },
        h('span', { class: 'ic', 'aria-hidden': 'true' }, f.icon), h('strong', null, t('f_' + f.id)), h('span', { class: 'muted small' }, t('h_' + f.id))))),
      isOwner() ? h('button', { class: 'btn big', onclick: () => go('all') }, t('allEntries')) : null
    ];
  }

  function field(f, values) {
    const id = 'f_' + f.name;
    const lbl = (txt) => h('label', { for: id }, txt + (f.required ? ' *' : ''));
    const v = values[f.name];
    let input;
    const opts = (list, label, allowEmpty) => [allowEmpty ? h('option', { value: '' }, allowEmpty) : h('option', { value: '', disabled: true, selected: v == null }, t('choose'))]
      .concat(list.map((x) => h('option', { value: x.id, selected: String(v) === String(x.id) }, label(x))));
    switch (f.type) {
      case 'date': input = h('input', { id, type: 'date', value: v || today() }); return [lbl(t(f.label || 'date')), input];
      case 'khata': {
        const ks = S.m.khatas.filter((k) => k.active);
        const def = v != null ? v : (S.profile.khata_id || (ks.length === 1 ? ks[0].id : null));
        input = h('select', { id, required: f.required }, opts(ks, (k) => k.name, f.allowAll ? t('common') : null));
        if (def != null) input.value = def;
        return [lbl(t('khata')), input];
      }
      case 'karigar': input = h('select', { id, required: f.required }, opts(S.m.karigars.filter((k) => k.active || String(k.id) === String(v)), (k) => k.name + ' · ' + khName(k.khata_id))); return [lbl(t('karigar')), input];
      case 'design': input = h('select', { id, required: f.required }, opts(S.m.designs.filter((d) => d.active || String(d.id) === String(v)), (d) => d.code + ' · ' + d.name, f.required ? null : '—')); return [lbl(t('design')), input];
      case 'category': input = h('select', { id, required: f.required }, opts(S.m.cats.filter((c) => c.active || String(c.id) === String(v)), (c) => c.name)); return [lbl(t('category')), input];
      case 'number': case 'money': input = h('input', { id, type: 'number', inputmode: 'decimal', min: '0', step: f.step || (f.type === 'money' ? '0.01' : '1'), required: f.required, value: v != null ? v : '' }); return [lbl(t(f.label)), input];
      case 'select': input = h('select', { id }, f.options.map((o) => h('option', { value: o, selected: v === o }, o))); return [lbl(t(f.label)), input];
      case 'bool': input = h('input', { id, type: 'checkbox', checked: v !== false }); return [h('label', { class: 'check', for: id }, input, ' ' + t(f.label))];
      case 'photo': input = h('input', { id, type: 'file', accept: 'image/*', capture: 'environment' }); return [lbl(t('photo')), input];
      default: input = h('input', { id, type: 'text', required: f.required, value: v || '' }); return [lbl(t(f.label)), input];
    }
  }
  async function readField(f) {
    const el = document.getElementById('f_' + f.name);
    if (!el) return undefined;
    if (f.type === 'bool') return el.checked;
    if (f.type === 'photo') return el.files && el.files[0] ? await uploadPhoto(el.files[0]) : undefined;
    const val = el.value.trim();
    if (val === '') return null;
    if (['number', 'money', 'khata', 'karigar', 'design', 'category'].includes(f.type)) return Number(val);
    return val;
  }
  async function uploadPhoto(file) {
    const blob = await shrink(file);
    const path = S.profile.id + '/' + Date.now() + '.jpg';
    await q(sb.storage.from('bills').upload(path, blob, { contentType: 'image/jpeg' }));
    return path;
  }
  function shrink(file) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, 1400 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => res(b || file), 'image/jpeg', 0.75);
      };
      img.onerror = () => res(file);
      img.src = URL.createObjectURL(file);
    });
  }

  async function screenForm() {
    const f = FORMS.find((x) => x.id === S.sub);
    if (!f) return screenEntry();
    if (f.special === 'kharchi_bulk') return kharchiForm();
    const err = h('p', { class: 'err', role: 'alert' });
    const btn = h('button', { class: 'btn primary big', type: 'submit' }, t('save'));
    const form = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      try {
        const row = {};
        for (const fd of f.fields) { const val = await readField(fd); if (val !== undefined) row[fd.name] = val; }
        await q(sb.from(f.table).insert(row));
        toast('✓ ' + t('saved'));
        // keep date/khata/karigar for the next quick entry
        const keep = {}; ['date', 'khata_id', 'karigar_id', 'design_id'].forEach((k) => { if (row[k] != null) keep[k] = row[k]; });
        S.keep = keep; render();
      } catch (ex) { err.textContent = ex.message || t('error'); btn.disabled = false; }
    } }, f.fields.map((fd) => field(fd, S.keep || {})), err, btn);
    S.keep = null;
    // picking a karigar fills in his khata
    const kSel = form.querySelector('#f_karigar_id'), khSel = form.querySelector('#f_khata_id');
    if (kSel && khSel) kSel.addEventListener('change', () => { const k = byId(S.m.karigars, kSel.value); if (k && k.khata_id) khSel.value = k.khata_id; });
    const recent = await q(sb.from(f.table).select('*').order('created_at', { ascending: false }).limit(8));
    return [
      h('button', { class: 'btn ghost', onclick: () => go('entry') }, '‹ ' + t('back')),
      h('h2', null, t('f_' + f.id)), form,
      recent.length ? h('h2', null, t('recent')) : null,
      recent.map((r) => entryRow(f.table, r))
    ];
  }

  async function kharchiForm() {
    const ks = S.m.khatas.filter((k) => k.active);
    let kh = S.profile.khata_id || (ks[0] && ks[0].id);
    const date = h('input', { id: 'kdate', type: 'date', value: lastSunday() });
    const khSel = h('select', { id: 'kkh', onchange: () => { kh = Number(khSel.value); draw(); } }, ks.map((k) => h('option', { value: k.id }, k.name)));
    if (kh) khSel.value = kh;
    const list = h('div', { class: 'klist' });
    const draw = () => {
      list.replaceChildren(...S.m.karigars.filter((k) => k.active && String(k.khata_id) === String(kh)).map((k) =>
        h('div', { class: 'krow' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, 'data-k': k.id }), ' ' + k.name),
          h('input', { type: 'number', inputmode: 'numeric', min: '0', value: C.DEFAULT_KHARCHI, 'data-a': k.id, 'aria-label': k.name }))));
      if (!list.children.length) list.appendChild(h('p', { class: 'muted' }, t('noKarigar')));
    };
    draw();
    const btn = h('button', { class: 'btn primary big', type: 'submit' }, t('saveAll'));
    const form = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true;
      const rows = [...list.querySelectorAll('input[data-k]')].filter((c) => c.checked).map((c) => {
        const amt = Number(list.querySelector('input[data-a="' + c.dataset.k + '"]').value || 0);
        return { date: date.value, khata_id: kh, karigar_id: Number(c.dataset.k), amount: amt };
      }).filter((r) => r.amount > 0);
      if (!rows.length) { btn.disabled = false; return; }
      try { await q(sb.from('kharchi').insert(rows)); toast('✓ ' + rows.length + ' ' + t('saved')); go('karigar'); } catch (ex) { btn.disabled = false; }
    } },
      h('p', { class: 'muted small' }, t('kharchiHelp')),
      h('label', { for: 'kdate' }, t('date')), date,
      h('label', { for: 'kkh' }, t('khata')), khSel, list, btn);
    const recent = await q(sb.from('kharchi').select('*').order('created_at', { ascending: false }).limit(10));
    return [h('button', { class: 'btn ghost', onclick: () => go('entry') }, '‹ ' + t('back')), h('h2', null, t('f_kharchi')), form,
      recent.length ? h('h2', null, t('recent')) : null, recent.map((r) => entryRow('kharchi', r))];
  }
  function lastSunday() {
    const d = new Date(); d.setDate(d.getDate() - d.getDay());
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  // one saved entry, as a row
  function summary(table, r) {
    switch (table) {
      case 'orders': return dName(r.design_id) + ' · ' + count(r.qty) + ' ' + t('pcs');
      case 'fabric_in': return [khName(r.khata_id), r.color, r.taka ? r.taka + ' ' + t('taka') : null, r.meter ? r.meter + ' ' + t('meter') : null, r.design_id ? dName(r.design_id) : null].filter(Boolean).join(' · ');
      case 'cutting': return dName(r.design_id) + (r.size ? ' (' + r.size + ')' : '') + ' · ' + count(r.pcs) + ' ' + t('pcs');
      case 'work_issue': case 'work_receive': return kName(r.karigar_id) + ' · ' + dName(r.design_id) + (r.size ? ' (' + r.size + ')' : '') + ' · ' + count(r.pcs) + ' ' + t('pcs');
      case 'dispatch': return dName(r.design_id) + ' · ' + count(r.pcs) + ' ' + t('pcs') + (r.potla ? ' · ' + r.potla + ' ' + t('potla') : '');
      case 'payments_in': return money(r.amount) + (r.mode ? ' · ' + r.mode : '');
      case 'kharchi': return kName(r.karigar_id) + ' · ' + money(r.amount);
      case 'salary_paid': return kName(r.karigar_id) + ' · ' + money(r.amount) + ' · ' + r.month;
      case 'expenses': return catName(r.category_id) + ' · ' + money(r.amount) + ' · ' + khName(r.khata_id);
      case 'tasks': return r.title + (r.done ? ' ✓' : '');
      default: return '';
    }
  }
  function entryRow(table, r) {
    const who = isOwner() && S.m.people[r.created_by] ? S.m.people[r.created_by].name : null;
    return h('div', { class: 'card entryrow' },
      h('div', null, h('div', null, summary(table, r)),
        h('div', { class: 'muted small' }, [r.date || r.due_date, who, r.note, r.challan_no ? t('challan') + ' ' + r.challan_no : null].filter(Boolean).join(' · '))),
      h('div', { class: 'acts' },
        r.photo_path ? h('button', { class: 'btn sm', onclick: async () => {
          const s = await q(sb.storage.from('bills').createSignedUrl(r.photo_path, 300)); window.open(s.signedUrl, '_blank');
        } }, t('photo')) : null,
        isOwner() ? h('button', { class: 'btn sm danger', 'aria-label': t('delete'), onclick: async () => {
          if (!confirm(t('confirmDelete'))) return;
          await q(sb.from(table).delete().eq('id', r.id)); toast(t('deleted')); render();
        } }, '✕') : null));
  }

  // ---------- LIST of entries (helper: own; owner: all) ----------
  async function screenList() {
    const tables = FORMS.filter((f) => !f.owner || isOwner()).map((f) => f.table).concat(isOwner() ? ['salary_paid'] : []);
    S.listTable = S.listTable && tables.includes(S.listTable) ? S.listTable : 'work_receive';
    const [a, b] = monthRange(S.month);
    const dateCol = S.listTable === 'tasks' ? 'created_at' : 'date';
    const rows = await q(sb.from(S.listTable).select('*').gte(dateCol, a).lt(dateCol, b).order('created_at', { ascending: false }).limit(500));
    return [
      S.tab === 'all' ? h('button', { class: 'btn ghost', onclick: () => go('entry') }, '‹ ' + t('back')) : null,
      h('h2', null, isOwner() ? t('allEntries') : t('tMine')),
      h('div', { class: 'chips scroll' }, tables.map((tb) => h('button', { class: S.listTable === tb ? 'on' : '', onclick: () => { S.listTable = tb; render(); } }, t('f_' + tb)))),
      h('p', { class: 'muted small' }, rows.length + ' ' + t('entries')),
      rows.map((r) => entryRow(S.listTable, r))
    ];
  }

  // ---------- SETTINGS ----------
  function screenSettings() {
    const items = isOwner() ? [
      ['designs', t('s_designs')], ['karigars', t('s_karigars')], ['expense_categories', t('s_cats')], ['khatas', t('s_khatas')]
    ] : [];
    return [
      h('h2', null, t('tSettings')),
      h('section', { class: 'card' }, h('div', { class: 'muted small' }, t('language')), langSwitch()),
      items.map(([id, l]) => h('button', { class: 'card item', onclick: () => go('master', id) }, h('strong', null, l), h('span', null, '›'))),
      isOwner() ? h('button', { class: 'card item', onclick: () => go('users') }, h('strong', null, t('s_users')), h('span', null, '›')) : null,
      isOwner() ? h('button', { class: 'card item', onclick: () => go('export') }, h('strong', null, t('s_export')), h('span', null, '›')) : null,
      h('button', { class: 'card item', onclick: async () => {
        const p = prompt(t('newPassword')); if (!p) return;
        if (p.length < 6) return toast(t('newPassword'), true);
        const { error } = await sb.auth.updateUser({ password: p });
        toast(error ? t('error') : t('saved'), !!error);
      } }, h('strong', null, t('myPassword')), h('span', null, '›')),
      h('button', { class: 'btn big', onclick: async () => { await sb.auth.signOut(); S.profile = null; renderLogin(); } }, t('logout')),
      h('p', { class: 'muted small center' }, C.BUSINESS_NAME + ' · v1.0')
    ];
  }

  async function screenMaster() {
    const table = S.sub, cfg = MASTERS[table];
    const rows = await q(sb.from(table).select('*').order(cfg.order));
    const edit = S.editRow || {};
    const err = h('p', { class: 'err', role: 'alert' });
    const form = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        const row = {};
        for (const fd of cfg.fields) { const v = await readField(fd); if (v !== undefined) row[fd.name] = v; }
        if (edit.id) await q(sb.from(table).update(row).eq('id', edit.id)); else await q(sb.from(table).insert(row));
        S.editRow = null; await loadMasters(); toast(t('saved')); render();
      } catch (ex) { err.textContent = ex.message; }
    } },
      h('strong', null, edit.id ? t('edit') : t('addNew')),
      cfg.fields.map((fd) => field(fd, edit)), err,
      h('div', { class: 'row gap' }, h('button', { class: 'btn primary', type: 'submit' }, t('save')),
        edit.id ? h('button', { class: 'btn', type: 'button', onclick: () => { S.editRow = null; render(); } }, t('cancel')) : null));
    const show = (r) => {
      if (table === 'designs') return [r.code + ' · ' + r.name, t('vepari_rate') + ' ₹' + num(r.vepari_rate) + ' · ' + t('karigar_rate') + ' ₹' + num(r.karigar_rate)];
      if (table === 'karigars') return [r.name, [khName(r.khata_id), r.phone].filter(Boolean).join(' · ')];
      return [r.name, ''];
    };
    return [
      h('button', { class: 'btn ghost', onclick: () => { S.editRow = null; go('settings'); } }, '‹ ' + t('back')),
      h('h2', null, t({ designs: 's_designs', karigars: 's_karigars', expense_categories: 's_cats', khatas: 's_khatas' }[table])),
      table === 'designs' ? h('p', { class: 'muted small' }, t('rateNote')) : null,
      form,
      rows.map((r) => { const [a, b] = show(r); return h('button', { class: 'card item' + (r.active ? '' : ' off'), onclick: () => { S.editRow = r; render(); window.scrollTo(0, 0); } },
        h('span', null, h('strong', null, a), h('span', { class: 'muted small' }, b + (r.active ? '' : ' · ' + t('inactive')))), h('span', null, '✎')); })
    ];
  }

  async function screenUsers() {
    await loadMasters();
    const call = async (body) => {
      const r = await sb.functions.invoke('users', { body });
      if (r.error || (r.data && r.data.error)) { toast((r.data && r.data.error) || t('error'), true); return false; }
      return true;
    };
    const err = h('p', { class: 'err', role: 'alert' });
    const form = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault();
      const ok = await call({ action: 'create', name: $('#un').value, username: $('#uu').value, password: $('#up').value, role: $('#ur').value, khata_id: $('#uk').value ? Number($('#uk').value) : null });
      if (ok) { toast(t('saved')); render(); }
    } },
      h('strong', null, t('addUser')),
      h('label', { for: 'un' }, t('name')), h('input', { id: 'un', required: true }),
      h('label', { for: 'uu' }, t('username')), h('input', { id: 'uu', required: true, autocapitalize: 'none', minlength: 3 }),
      h('label', { for: 'up' }, t('password')), h('input', { id: 'up', required: true, minlength: 6 }),
      h('label', { for: 'ur' }, t('role')), h('select', { id: 'ur' }, ['helper', 'master', 'owner'].map((r) => h('option', { value: r }, t('role_' + r)))),
      h('label', { for: 'uk' }, t('khata')), h('select', { id: 'uk' }, h('option', { value: '' }, t('allKhata')), S.m.khatas.map((k) => h('option', { value: k.id }, k.name))),
      err, h('button', { class: 'btn primary big', type: 'submit' }, t('add')));
    return [
      h('button', { class: 'btn ghost', onclick: () => go('settings') }, '‹ ' + t('back')),
      h('h2', null, t('s_users')), h('p', { class: 'muted small' }, t('usersHelp')), form,
      (S.m.users || []).map((u) => h('section', { class: 'card' + (u.active ? '' : ' off') },
        h('div', { class: 'row' }, h('span', null, h('strong', null, u.name), h('div', { class: 'muted small' }, u.username + ' · ' + t('role_' + u.role) + (u.khata_id ? ' · ' + khName(u.khata_id) : ''))),
          u.id === S.profile.id ? h('span', { class: 'muted small' }, t('you')) : null),
        u.id === S.profile.id ? null : h('div', { class: 'row gap' },
          h('button', { class: 'btn sm', onclick: async () => { const p = prompt(t('newPassword')); if (p && await call({ action: 'password', id: u.id, password: p })) toast(t('saved')); } }, t('resetPass')),
          h('button', { class: 'btn sm ' + (u.active ? 'danger' : ''), onclick: async () => { if (await call({ action: 'active', id: u.id, active: !u.active })) { toast(t('saved')); render(); } } }, u.active ? t('disable') : t('enable')))))
    ];
  }

  // ---------- EXPORT ----------
  function screenExport() {
    const tables = FORMS.map((f) => f.table).concat(['salary_paid']);
    const sel = h('select', { id: 'xt' }, tables.map((tb) => h('option', { value: tb }, t('f_' + tb))));
    const all = h('input', { id: 'xa', type: 'checkbox' });
    return [
      h('button', { class: 'btn ghost', onclick: () => go('settings') }, '‹ ' + t('back')),
      h('h2', null, t('s_export')),
      h('section', { class: 'card form' },
        h('p', { class: 'muted small' }, t('exportHelp')),
        h('label', { for: 'xt' }, t('which')), sel,
        h('label', { class: 'check', for: 'xa' }, all, ' ' + t('allMonths')),
        h('button', { class: 'btn primary big', onclick: async () => {
          let qq = sb.from(sel.value).select('*').order('id');
          if (!all.checked && sel.value !== 'tasks') { const [a, b] = monthRange(S.month); qq = qq.gte('date', a).lt('date', b); }
          const rows = await q(qq.limit(50000));
          downloadCsv(sel.value + (all.checked ? '' : '_' + S.month) + '.csv', rows.map((r) => decorate(sel.value, r)));
        } }, t('downloadExcel') + ' · ' + monthLabel(S.month)))
    ];
  }
  function decorate(table, r) {
    const o = { ...r };
    if ('design_id' in r) o.design = dName(r.design_id);
    if ('karigar_id' in r) o.karigar = kName(r.karigar_id);
    if ('khata_id' in r) o.khata = khName(r.khata_id);
    if ('category_id' in r) o.category = catName(r.category_id);
    if (S.m.people[r.created_by]) o.entered_by = S.m.people[r.created_by].name;
    if ('pcs' in r && 'rate' in r) o.value = r.pcs * r.rate;
    return o;
  }
  function downloadCsv(name, rows) {
    if (!rows.length) return toast(t('nothingYet'));
    const cols = Object.keys(rows[0]);
    const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '\ufeff' + [cols.join(',')].concat(rows.map((r) => cols.map((c) => esc(r[c])).join(','))).join('\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- go ----------
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { S.profile = null; } });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  start();
})();
