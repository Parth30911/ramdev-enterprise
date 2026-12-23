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
  const kParam = () => (S.khata === 'all' ? null : Number(S.khata));
  function khataFilter(query, col = 'khata_id') {
    return S.khata === 'all' ? query : query.eq(col, S.khata);
  }
  function khataTasks(query) { return S.khata === 'all' ? query : query.or('khata_id.is.null,khata_id.eq.' + Number(S.khata)); }
  function setLang(l) {
    S.lang = l; localStorage.setItem('lang', l);
    setDocLang();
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
    const bz = await sb.from('businesses').select('id,name').maybeSingle();
    S.business = (bz.data && bz.data.name) || C.BUSINESS_NAME;
    if (isOwner()) {
      const p = await q(sb.from('profiles').select('*').order('created_at'));
      S.m.people = Object.fromEntries(p.map((x) => [x.id, x]));
      S.m.users = p;
    }
  }

  // ---------- auth ----------
  // Urdu reads right to left; the whole layout mirrors with dir="rtl".
  function setDocLang() {
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ur' ? 'rtl' : 'ltr';
  }
  async function start() {
    setDocLang();
    const { data } = await sb.auth.getSession();
    if (!data.session) return renderLogin();
    const prof = await sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle();
    // a switched-off login, or a client that the app maker switched off, cannot get in
    const st = await sb.rpc('my_status');
    if (!prof.data || !prof.data.active || !st.data || !st.data.active) { await sb.auth.signOut(); return renderLogin(st.data && !st.data.business_active ? t('bizOff') : t('noAccess')); }
    S.profile = prof.data; S.superAdmin = !!st.data.super_admin;
    try { await loadMasters(); } catch (e) { return; }
    S.tab = S.superAdmin ? 'admin' : isOwner() ? 'home' : 'entry';
    render();
  }

  function errText(code) { const k = 'e_' + code; return (I18N.en[k] ? t(k) : code); }
  async function renderLogin(msg, signup) {
    const app = $('#app'); app.replaceChildren();
    const inp = (id, attrs) => h('input', Object.assign({ id, required: true }, attrs || {}));
    const user = inp('lu', { autocomplete: 'username', autocapitalize: 'none', minlength: 3 });
    const pass = inp('lp', { type: 'password', autocomplete: signup ? 'new-password' : 'current-password', minlength: 6 });
    const biz = inp('lb'), name = inp('ln'), code = inp('lc', { autocapitalize: 'characters' });
    const err = h('p', { class: 'err', role: 'alert' }, msg || '');
    const btn = h('button', { class: 'btn primary big', type: 'submit' }, signup ? t('createAccount') : t('login'));
    const form = h('form', { class: 'card login', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true;
      const u = user.value.trim().toLowerCase();
      try {
        if (signup) {
          const r = await sb.functions.invoke('users', { body: { action: 'signup', business: biz.value, name: name.value, username: u, password: pass.value, code: code.value.trim().toUpperCase() } });
          let ecode = r.data && r.data.error;
          if (!ecode && r.error) { try { ecode = (await r.error.context.json()).error; } catch (x) { ecode = 'net'; } }
          if (ecode) throw new Error(errText(ecode));
        }
        const { error } = await sb.auth.signInWithPassword({ email: u + '@' + C.LOGIN_DOMAIN, password: pass.value });
        if (error) throw new Error(t('badLogin'));
        start();
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    } },
      h('div', { class: 'brand' }, signup ? t('newClient') : C.BUSINESS_NAME),
      signup ? h('p', { class: 'muted small' }, t('signupHelp')) : null,
      signup ? [h('label', { for: 'lb' }, t('businessName')), biz, h('label', { for: 'ln' }, t('yourName')), name] : null,
      h('label', { for: 'lu' }, t('username')), user,
      h('label', { for: 'lp' }, t('password')), pass,
      signup ? [h('label', { for: 'lc' }, t('signupCode')), code] : null,
      err, btn,
      h('button', { type: 'button', class: 'btn ghost center-self', onclick: () => renderLogin('', !signup) }, signup ? t('haveAccount') : t('newClientLink')),
      langSwitch()
    );
    app.appendChild(h('div', { class: 'login-wrap' }, form));
    (signup ? biz : user).focus();
  }

  function langSwitch() {
    return h('div', { class: 'lang', role: 'group', 'aria-label': 'Language' },
      [['hi', 'हिंदी'], ['gu', 'ગુજરાતી'], ['ur', 'اردو'], ['en', 'English']].map(([k, l]) =>
        h('button', { type: 'button', class: S.lang === k ? 'on' : '', onclick: () => setLang(k) }, l)));
  }

  // ---------- shell ----------
  function tabs() {
    return isOwner()
      ? [['home', '⌂', t('tHome')], ['orders', '▤', t('tOrders')], ['karigar', '☺', t('tKarigar')], ['kharcha', '₹', t('tKharcha')], ['report', '▥', t('tReport')], ['entry', '+', t('tEntry')]]
      : [['entry', '+', t('tEntry')], ['korders', '▤', t('tOrders')], ['mine', '☰', t('tMine')], ['settings', '⚙', t('tSettings')]];
  }
  function go(tab, sub) {
    // an edit stays open only for the form that the ✎ button just opened
    if (tab === 'form' && S.edit && S.edit.fresh) S.edit.fresh = false; else S.edit = null;
    S.tab = tab; S.sub = sub || null; render(); window.scrollTo(0, 0);
  }

  function header() {
    const showMonth = ['home', 'orders', 'karigar', 'kharcha', 'mine', 'all'].includes(S.tab) || (S.tab === 'report' && S.rp.mode === 'month');
    const showKhata = isOwner() && ['home', 'orders', 'karigar', 'kharcha', 'report', 'all'].includes(S.tab);
    return h('header', { class: 'top' },
      h('div', { class: 'row' },
        h('div', null, h('div', { class: 'brand' }, S.business),
          h('div', { class: 'sub' }, S.profile.name + ' · ' + t('role_' + S.profile.role))),
        isOwner() ? h('button', { class: 'icon', 'aria-label': t('tSettings'), onclick: () => go('settings') }, '⚙') : null),
      showMonth ? h('div', { class: 'row gap' },
        h('button', { class: 'icon sm', 'aria-label': t('prevMonth'), onclick: () => shiftMonth(-1) }, '‹'),
        h('div', { class: 'month' }, monthLabel(S.month)),
        h('button', { class: 'icon sm', 'aria-label': t('nextMonth'), onclick: () => shiftMonth(1) }, '›')) : null,
      showKhata ? h('div', { class: 'chips' },
        [['all', t('bothTotal')], ...S.m.khatas.filter((k) => k.active).map((k) => [String(k.id), k.name])].map(([id, l]) =>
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
    const screens = { report: screenReport, home: screenHome, orders: screenOrders, karigar: screenKarigar, kharcha: screenKharcha,
      entry: screenEntry, korders: screenHelperOrders, admin: screenAdmin, form: screenForm, mine: screenList, all: screenList, settings: screenSettings, master: screenMaster, users: screenUsers, export: screenExport };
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
      q(khataFilter(sb.from('dispatch').select('pcs,rate').gte('date', a).lt('date', b))),
      q(khataFilter(sb.from('work_receive').select('pcs,rate,karigar_id').gte('date', a).lt('date', b))),
      q(khataFilter(sb.from('expenses').select('amount,khata_id').gte('date', a).lt('date', b))),
      q(sb.rpc('design_status', { p_khata: kParam() })),
      q(khataFilter(sb.from('dispatch').select('pcs,rate'))),
      q(khataFilter(sb.from('payments_in').select('amount'))),
      q(khataFilter(sb.from('kharchi').select('amount').gte('date', wkAgo))),
      q(khataTasks(sb.from('tasks').select('*').eq('done', false)).order('due_date', { nullsFirst: false }).limit(10))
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
    const note = null;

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
  // Helper / master: orders of their own khata, only to look at (pieces only, no money). Owner adds and changes orders.
  async function screenHelperOrders() {
    const data = await q(sb.rpc('my_khata_orders'));
    const st = data.status || [], od = data.orders || [];
    return [
      h('h2', null, t('ordersTitle')),
      h('p', { class: 'muted small' }, t('viewOnly')),
      st.length ? st.map((s) => h('section', { class: 'card' }, h('strong', null, s.code + ' · ' + s.name),
        h('div', { class: 'grid4' }, mini(s.ordered, t('ordered')), mini(s.cut, t('cutTotal')), mini(s.made, t('madeTotal')),
          mini(Math.max(0, s.ordered - s.made), t('toMake')))))
        : h('p', { class: 'muted' }, t('noOrdersView')),
      od.length ? h('h3', null, t('orderList')) : null,
      od.map((o) => h('div', { class: 'card entryrow' }, h('div', null,
        h('div', null, o.code + ' · ' + o.name + ' · ' + count(o.qty) + ' ' + t('pcs')),
        h('div', { class: 'muted small' }, [o.date, o.khata, o.note].filter(Boolean).join(' · ')))))
    ];
  }

  async function screenOrders() {
    const [a, b] = monthRange(S.month);
    const [status, disp, dispAll, pays] = await Promise.all([
      q(sb.rpc('design_status', { p_khata: kParam() })),
      q(khataFilter(sb.from('dispatch').select('design_id,pcs,rate').gte('date', a).lt('date', b))),
      q(khataFilter(sb.from('dispatch').select('pcs,rate'))),
      q(khataFilter(sb.from('payments_in').select('amount,date')))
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
    const text = [S.business, t('slip') + ' · ' + monthLabel(S.month), k.name, '']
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

  // ---------- REPORT ----------
  // Period: one month, one year, or any date range.
  S.rp = { mode: 'month', year: Number(today().slice(0, 4)), from: today().slice(0, 8) + '01', to: today(), full: false };
  const addDay = (d) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  function period() {
    if (S.rp.mode === 'year') return [S.rp.year + '-01-01', (S.rp.year + 1) + '-01-01', t('year') + ' ' + S.rp.year];
    if (S.rp.mode === 'range') return [S.rp.from, addDay(S.rp.to), S.rp.from + ' → ' + S.rp.to];
    const [a, b] = monthRange(S.month); return [a, b, monthLabel(S.month)];
  }
  const ENTRY_TABLES = ['orders', 'fabric_in', 'cutting', 'work_issue', 'work_receive', 'dispatch', 'payments_in', 'kharchi', 'salary_paid', 'expenses'];

  async function loadReport(a, b) {
    const F = (tbl) => q(khataFilter(sb.from(tbl).select('*').gte('date', a).lt('date', b)).order('date').limit(100000));
    const lists = await Promise.all(ENTRY_TABLES.filter((x) => x !== 'salary_paid').map(F));
    const D = {}; ENTRY_TABLES.filter((x) => x !== 'salary_paid').forEach((tb, i) => { D[tb] = lists[i]; });
    // pay given is booked against a month
    D.salary_paid = await q(sb.from('salary_paid').select('*').gte('month', a.slice(0, 7)).lt('month', b.slice(0, 7) === a.slice(0, 7) ? a.slice(0, 7) + 'z' : (b.slice(8) === '01' ? b.slice(0, 7) : b.slice(0, 7) + 'z')).order('date').limit(100000));
    const karInKhata = (kid) => S.khata === 'all' || String((byId(S.m.karigars, kid) || {}).khata_id) === S.khata;
    D.salary_paid = D.salary_paid.filter((r) => karInKhata(r.karigar_id));
    return D;
  }

  // Tables hold raw numbers; fmt says how each column is shown ('t' text, 'c' count, 'm' money, 'n' number)
  function buildSections(D) {
    const sum = (arr, f) => arr.reduce((x, r) => x + num(f(r)), 0);
    const val = (r) => r.pcs * r.rate;
    function totals(kid) {
      const in_ = (r) => kid == null || String(r.khata_id) === String(kid);
      const R = D.work_receive.filter(in_), X = D.dispatch.filter(in_), E = D.expenses.filter(in_);
      const income = sum(X, val), pay = sum(R, val), ex = sum(E, (r) => r.amount);
      const sal = D.salary_paid.filter((r) => kid == null || String((byId(S.m.karigars, r.karigar_id) || {}).khata_id) === String(kid));
      return [
        ['r_orders', sum(D.orders.filter(in_), (r) => r.qty), 'c'], ['r_cut', sum(D.cutting.filter(in_), (r) => r.pcs), 'c'],
        ['r_issued', sum(D.work_issue.filter(in_), (r) => r.pcs), 'c'], ['r_made', sum(R, (r) => r.pcs), 'c'],
        ['r_sent', sum(X, (r) => r.pcs), 'c'], ['income', income, 'm'], ['karigarPay', pay, 'm'],
        ['otherExp', ex, 'm'], ['netProfit', income - pay - ex, 'm'], ['kharchiGiven', sum(D.kharchi.filter(in_), (r) => r.amount), 'm'],
        ['r_salPaid', sum(sal, (r) => r.amount), 'm'], ['received', sum(D.payments_in.filter(in_), (r) => r.amount), 'm'],
        ['taka', sum(D.fabric_in.filter(in_), (r) => r.taka), 'n'], ['meter', sum(D.fabric_in.filter(in_), (r) => r.meter), 'n']
      ];
    }
    const kh_ = S.m.khatas.filter((k) => k.active);
    const cols = S.khata === 'all' ? kh_.map((k) => [k.name, totals(k.id)]).concat([[t('total'), totals(null)]]) : [[khName(S.khata), totals(S.khata)]];
    const summary = { id: 'summary', head: [''].concat(cols.map((c) => c[0])), rowFmt: cols[0][1].map((r) => r[2]),
      rows: cols[0][1].map((row, i) => [t(row[0])].concat(cols.map((c) => c[1][i][1]))) };

    // month by month (useful for a year or a long range)
    const months = {};
    const M = (d) => (months[d.slice(0, 7)] = months[d.slice(0, 7)] || { made: 0, sent: 0, inc: 0, pay: 0, ex: 0 });
    D.work_receive.forEach((r) => { const m = M(r.date); m.made += r.pcs; m.pay += val(r); });
    D.dispatch.forEach((r) => { const m = M(r.date); m.sent += r.pcs; m.inc += val(r); });
    D.expenses.forEach((r) => { M(r.date).ex += num(r.amount); });
    const monthT = { id: 'months', head: [t('month'), t('r_made'), t('r_sent'), t('income'), t('karigarPay'), t('otherExp'), t('netProfit')], fmt: ['t', 'c', 'c', 'm', 'm', 'm', 'm'],
      rows: Object.keys(months).sort().map((k) => { const m = months[k]; return [monthLabel(k), m.made, m.sent, m.inc, m.pay, m.ex, m.inc - m.pay - m.ex]; }) };

    const byDesign = {};
    const Dz = (id) => (byDesign[id] = byDesign[id] || { o: 0, c: 0, m: 0, s: 0, bill: 0 });
    D.orders.forEach((r) => { Dz(r.design_id).o += r.qty; }); D.cutting.forEach((r) => { Dz(r.design_id).c += r.pcs; });
    D.work_receive.forEach((r) => { Dz(r.design_id).m += r.pcs; }); D.dispatch.forEach((r) => { const x = Dz(r.design_id); x.s += r.pcs; x.bill += val(r); });
    const designT = { id: 'design', head: [t('design'), t('r_orders'), t('r_cut'), t('r_made'), t('r_sent'), t('income')], fmt: ['t', 'c', 'c', 'c', 'c', 'm'],
      rows: Object.entries(byDesign).map(([id, x]) => [dName(id), x.o, x.c, x.m, x.s, x.bill]) };

    const byK = {};
    const K = (id) => (byK[id] = byK[id] || { pcs: 0, gross: 0, kh: 0, paid: 0 });
    D.work_receive.forEach((r) => { const x = K(r.karigar_id); x.pcs += r.pcs; x.gross += val(r); });
    D.kharchi.forEach((r) => { K(r.karigar_id).kh += num(r.amount); });
    D.salary_paid.forEach((r) => { K(r.karigar_id).paid += num(r.amount); });
    const karT = { id: 'karigar', head: [t('karigar'), t('khata'), t('pcs'), t('grossPay'), t('kharchiGiven'), t('r_salPaid'), t('balance')], fmt: ['t', 't', 'c', 'm', 'm', 'm', 'm'],
      rows: Object.entries(byK).map(([id, x]) => [kName(id), khName((byId(S.m.karigars, id) || {}).khata_id), x.pcs, x.gross, x.kh, x.paid, x.gross - x.kh - x.paid])
        .sort((x, y) => x[0].localeCompare(y[0])) };

    const byC = {}; D.expenses.forEach((r) => { byC[r.category_id] = (byC[r.category_id] || 0) + num(r.amount); });
    const catT = { id: 'cats', head: [t('category'), t('amount')], fmt: ['t', 'm'], rows: Object.entries(byC).sort((x, y) => y[1] - x[1]).map(([id, v]) => [catName(id), v]) };
    const byF = {}; D.fabric_in.forEach((r) => { const k = (r.color || '—'); byF[k] = byF[k] || [0, 0]; byF[k][0] += num(r.taka); byF[k][1] += num(r.meter); });
    const fabT = { id: 'fabric', head: [t('color'), t('taka'), t('meter')], fmt: ['t', 'n', 'n'], rows: Object.entries(byF).map(([c, v]) => [c, v[0], v[1]]) };

    const out = [[t('r_summary'), summary]];
    if (monthT.rows.length > 1) out.push([t('r_byMonth'), monthT]);
    return out.concat([[t('r_byDesign'), designT], [t('r_byKarigar'), karT], [t('r_byCat'), catT], [t('r_fabric'), fabT]]);
  }
  const fmtCell = (v, f) => (f === 'm' ? money(v) : f === 'c' ? count(v) : f === 'n' ? num(v).toLocaleString('en-IN') : v);
  function entryValue(table, r) {
    if (r.pcs != null && r.rate != null && (table === 'work_receive' || table === 'dispatch')) return r.pcs * r.rate;
    return r.amount != null ? num(r.amount) : null;
  }
  function entryTable(table, rows) {
    const who = (r) => (S.m.people[r.created_by] ? S.m.people[r.created_by].name : '');
    return { id: table, head: [t('date'), t('details'), t('amount'), t('enteredBy')], fmt: ['t', 't', 'm', 't'],
      rows: rows.map((r) => [r.date, summary(table, r) + (r.note ? ' · ' + r.note : '') + (r.challan_no ? ' · ' + t('challan') + ' ' + r.challan_no : ''), entryValue(table, r), who(r)]) };
  }

  async function screenReport() {
    const [a, b, label] = period();
    const D = await loadReport(a, b);
    const sections = buildSections(D);
    const full = S.rp.full ? ENTRY_TABLES.filter((tb) => D[tb].length).map((tb) => [t('f_' + tb) + ' (' + D[tb].length + ')', entryTable(tb, D[tb])]) : [];
    const kLabel = S.khata === 'all' ? t('bothTotal') : khName(S.khata);
    // On screen an entry list shows 3 columns: the person who entered it goes under the details (Excel keeps 4 columns).
    const table = (T0) => {
      const T = T0.id && ENTRY_TABLES.includes(T0.id) ? { ...T0, head: T0.head.slice(0, 3), fmt: T0.fmt.slice(0, 3),
        rows: T0.rows.map((r) => [r[0], r[3] ? [r[1], h('small', { class: 'by' }, r[3])] : r[1], r[2]]) } : T0;
      return tableEl(T);
    };
    const tableEl = (T) => h('div', { class: 'tblwrap' }, h('table', { class: T.id && ENTRY_TABLES.includes(T.id) ? 'tbl entries' : 'tbl' },
      h('thead', null, h('tr', null, T.head.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', null, T.rows.length ? T.rows.map((r, ri) => h('tr', null, r.map((c, i) => {
        const f = T.rowFmt ? (i === 0 ? 't' : T.rowFmt[ri]) : T.fmt[i];
        const txt = c == null ? '' : Array.isArray(c) ? c : fmtCell(c, f);
        return i === 0 ? h('th', { scope: 'row' }, txt) : h('td', { class: T.id && ENTRY_TABLES.includes(T.id) && i === 1 ? 'wrap' : null }, txt);
      }))) : h('tr', null, h('td', { colspan: T.head.length }, t('nothingYet'))))));

    const modeBtn = (m, l) => h('button', { class: S.rp.mode === m ? 'on' : '', onclick: () => { S.rp.mode = m; render(); } }, l);
    const from = h('input', { type: 'date', id: 'rf', value: S.rp.from }), to = h('input', { type: 'date', id: 'rt', value: S.rp.to });
    const controls = h('section', { class: 'card no-print' },
      h('div', { class: 'chips' }, modeBtn('month', t('month')), modeBtn('year', t('year')), modeBtn('range', t('dateRange'))),
      S.rp.mode === 'year' ? h('div', { class: 'row gap' },
        h('button', { class: 'btn sm', 'aria-label': t('prevYear'), onclick: () => { S.rp.year--; render(); } }, '‹'),
        h('strong', null, String(S.rp.year)),
        h('button', { class: 'btn sm', 'aria-label': t('nextYear'), onclick: () => { S.rp.year++; render(); } }, '›')) : null,
      S.rp.mode === 'range' ? h('div', { class: 'form range' },
        h('label', { for: 'rf' }, t('fromDate')), from, h('label', { for: 'rt' }, t('toDate')), to,
        h('button', { class: 'btn primary', onclick: () => { if (from.value && to.value && from.value <= to.value) { S.rp.from = from.value; S.rp.to = to.value; render(); } else toast(t('badRange'), true); } }, t('show'))) : null,
      h('div', { class: 'muted small' }, label + ' · ' + kLabel));
    const title = S.business + ' · ' + t('reportTitle') + ' · ' + label + ' · ' + kLabel;
    const fileBase = 'report_' + label.replace(/[^0-9A-Za-z-]+/g, '_') + (S.khata === 'all' ? '' : '_' + khName(S.khata).replace(/\s+/g, ''));
    return [
      controls,
      h('div', { class: 'row gap no-print' },
        h('button', { class: 'btn primary', onclick: () => { S.rp.full = !S.rp.full; render(); } }, S.rp.full ? t('shortReport') : t('fullReport')),
        h('button', { class: 'btn', onclick: () => downloadXlsx(fileBase + '.xlsx', title, sections, ENTRY_TABLES.map((tb) => [t('f_' + tb), entryTable(tb, D[tb])])) }, '⇩ Excel'),
        h('button', { class: 'btn', onclick: () => printReport() }, t('printPdf'))),
      h('h2', { class: 'print-title' }, title),
      sections.map(([name, T]) => h('section', { class: 'card' }, h('h3', null, name), table(T))),
      full.length ? h('h2', null, t('allEntriesOf') + ' · ' + label) : null,
      full.map(([name, T]) => h('section', { class: 'card' }, h('h3', null, name), table(T)))
    ];
  }

  function printReport() {
    if (window.AndroidApp && window.AndroidApp.print) return window.AndroidApp.print();
    window.print();
  }
  function loadScript(src) {
    return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = rej; document.head.appendChild(el); });
  }
  async function downloadXlsx(name, title, sections, entryTables) {
    toast(t('preparing'));
    if (!window.XLSX) { try { await loadScript('vendor/xlsx.full.min.js'); } catch (e) { return toast(t('error'), true); } }
    const wb = XLSX.utils.book_new();
    const used = new Set();
    const add = (sheetName, T, top) => {
      let n = sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31); let k = 2; while (used.has(n)) n = sheetName.slice(0, 28) + ' ' + k++; used.add(n);
      const aoa = (top ? [[top], []] : []).concat([T.head], T.rows.map((r) => r.map((c) => (c == null ? '' : c))));
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = T.head.map((hd, i) => ({ wch: Math.min(60, Math.max(10, ...[hd].concat(T.rows.map((r) => r[i])).map((v) => String(v == null ? '' : v).length + 2))) }));
      XLSX.utils.book_append_sheet(wb, ws, n);
    };
    sections.forEach(([nm, T], i) => add(nm, T, i === 0 ? title : null));
    entryTables.forEach(([nm, T]) => { if (T.rows.length) add(nm, T); });
    const b64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (window.AndroidApp && window.AndroidApp.saveFileBase64) { window.AndroidApp.saveFileBase64(name, mime, b64); return; }
    const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: mime })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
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
        const ks = S.m.khatas.filter((k) => k.active && (!S.profile.khata_id || k.id === S.profile.khata_id));
        const def = v != null ? v : (S.profile.khata_id || (S.khata !== 'all' ? Number(S.khata) : null) || (ks.length === 1 ? ks[0].id : null));
        input = h('select', { id, required: f.required }, opts(ks, (k) => k.name, f.allowAll ? t('common') : null));
        if (def != null) input.value = def;
        return [lbl(t('khata')), input];
      }
      case 'karigar': {
        const list = S.m.karigars.filter((k) => (k.active || String(k.id) === String(v)) && (!S.profile.khata_id || k.khata_id === S.profile.khata_id));
        input = h('select', { id, required: f.required }, opts(list, (k) => k.name));
        [...input.options].forEach((o) => { const k = byId(list, o.value); if (k) o.dataset.kh = k.khata_id; });
        return [lbl(t('karigar')), input];
      }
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
        const sc = Math.min(1, 1000 / Math.max(img.width, img.height)); // keeps photos small for the free plan
        const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => res(b && b.size < file.size ? b : file), 'image/jpeg', 0.6);
      };
      img.onerror = () => res(file);
      img.src = URL.createObjectURL(file);
    });
  }

  async function screenForm() {
    const f = FORMS.find((x) => x.id === S.sub);
    if (!f) return screenEntry();
    const ed = S.edit && S.edit.table === f.table ? S.edit : null; // changing an old entry
    if (f.special === 'kharchi_bulk' && !ed) return kharchiForm();
    const fields = ed && f.editFields ? f.editFields : f.fields;
    const err = h('p', { class: 'err', role: 'alert' });
    const btn = h('button', { class: 'btn primary big', type: 'submit' }, ed ? t('saveChange') : t('save'));
    const leaveEdit = () => { const back = ed.back || 'entry'; S.edit = null; go(back, back === 'form' ? f.id : null); };
    const form = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      try {
        const row = {};
        for (const fd of fields) { const val = await readField(fd); if (val !== undefined) row[fd.name] = val; }
        if (ed) {
          const done = await q(sb.from(f.table).update(row).eq('id', ed.row.id).select('id'));
          if (!done.length) throw new Error(t('cantEdit'));
          toast('✓ ' + t('saved')); return leaveEdit();
        }
        await q(sb.from(f.table).insert(row));
        toast('✓ ' + t('saved'));
        // keep date/khata/karigar for the next quick entry
        const keep = {}; ['date', 'khata_id', 'karigar_id', 'design_id'].forEach((k) => { if (row[k] != null) keep[k] = row[k]; });
        S.keep = keep; render();
      } catch (ex) { err.textContent = ex.message || t('error'); btn.disabled = false; }
    } }, fields.map((fd) => field(fd, ed ? ed.row : (S.keep || {}))),
      ed && ed.row.photo_path ? h('p', { class: 'muted small' }, t('photoKept')) : null, err, btn,
      ed ? h('button', { class: 'btn', type: 'button', onclick: leaveEdit }, t('cancel')) : null);
    S.keep = null;
    // picking a karigar fills in his khata
    const kSel = form.querySelector('#f_karigar_id'), khSel = form.querySelector('#f_khata_id');
    if (kSel && khSel) {
      // only the karigar of the chosen khata are offered
      const filterK = () => {
        [...kSel.options].forEach((o) => { if (o.value) o.hidden = !!khSel.value && o.dataset.kh !== khSel.value; });
        if (kSel.selectedOptions[0] && kSel.selectedOptions[0].hidden) kSel.value = '';
      };
      khSel.addEventListener('change', filterK); filterK();
      kSel.addEventListener('change', () => { const k = byId(S.m.karigars, kSel.value); if (k && k.khata_id) { khSel.value = k.khata_id; filterK(); } });
    }
    if (ed) return [h('button', { class: 'btn ghost', onclick: leaveEdit }, '‹ ' + t('back')), h('h2', null, t('editEntry') + ' · ' + t('f_' + f.id)), form];
    const recent = await q(sb.from(f.table).select('*').order('created_at', { ascending: false }).limit(8));
    return [
      h('button', { class: 'btn ghost', onclick: () => go('entry') }, '‹ ' + t('back')),
      h('h2', null, t('f_' + f.id)), form,
      recent.length ? h('h2', null, t('recent')) : null,
      recent.map((r) => entryRow(f.table, r))
    ];
  }

  async function kharchiForm() {
    const ks = S.m.khatas.filter((k) => k.active && (!S.profile.khata_id || k.id === S.profile.khata_id));
    let kh = S.profile.khata_id || (S.khata !== 'all' ? Number(S.khata) : null) || (ks[0] && ks[0].id);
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
      case 'orders': return khName(r.khata_id) + ' · ' + dName(r.design_id) + ' · ' + count(r.qty) + ' ' + t('pcs');
      case 'fabric_in': return [khName(r.khata_id), r.color, r.taka ? r.taka + ' ' + t('taka') : null, r.meter ? r.meter + ' ' + t('meter') : null, r.design_id ? dName(r.design_id) : null].filter(Boolean).join(' · ');
      case 'cutting': return khName(r.khata_id) + ' · ' + dName(r.design_id) + (r.size ? ' (' + r.size + ')' : '') + ' · ' + count(r.pcs) + ' ' + t('pcs');
      case 'work_issue': case 'work_receive': return khName(r.khata_id) + ' · ' + kName(r.karigar_id) + ' · ' + dName(r.design_id) + (r.size ? ' (' + r.size + ')' : '') + ' · ' + count(r.pcs) + ' ' + t('pcs');
      case 'dispatch': return khName(r.khata_id) + ' · ' + dName(r.design_id) + ' · ' + count(r.pcs) + ' ' + t('pcs') + (r.potla ? ' · ' + r.potla + ' ' + t('potla') : '');
      case 'payments_in': return khName(r.khata_id) + ' · ' + money(r.amount) + (r.mode ? ' · ' + r.mode : '');
      case 'kharchi': return khName(r.khata_id) + ' · ' + kName(r.karigar_id) + ' · ' + money(r.amount);
      case 'salary_paid': return kName(r.karigar_id) + ' · ' + money(r.amount) + ' · ' + r.month;
      case 'expenses': return catName(r.category_id) + ' · ' + money(r.amount) + ' · ' + khName(r.khata_id);
      case 'tasks': return r.title + (r.done ? ' ✓' : '');
      default: return '';
    }
  }
  // Owner can change any entry; helper / master only their own entry, on the same day (the database checks this too).
  const todayIN = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  function canEdit(table, r) {
    const f = FORMS.find((x) => x.table === table);
    if (!f || (f.special && !f.editFields)) return false;
    if (isOwner()) return true;
    if (f.owner || r.created_by !== S.profile.id) return false;
    return new Date(new Date(r.created_at).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) === todayIN();
  }
  function entryRow(table, r) {
    const who = isOwner() && S.m.people[r.created_by] ? S.m.people[r.created_by].name : null;
    const f = FORMS.find((x) => x.table === table);
    const changed = r.updated_at ? '✎ ' + t('changed') + (isOwner() && S.m.people[r.updated_by] ? ' (' + S.m.people[r.updated_by].name + ')' : '') : null;
    return h('div', { class: 'card entryrow' },
      h('div', null, h('div', null, summary(table, r)),
        h('div', { class: 'muted small' }, [r.date || r.due_date, who, r.note, r.challan_no ? t('challan') + ' ' + r.challan_no : null, changed].filter(Boolean).join(' · '))),
      h('div', { class: 'acts' },
        canEdit(table, r) ? h('button', { class: 'btn sm', 'aria-label': t('editEntry'), onclick: () => {
          S.edit = { table, row: r, back: S.tab, fresh: true }; go('form', f.id);
        } }, '✎ ' + t('edit')) : null,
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
    const rows = await q((S.listTable === 'salary_paid' || S.listTable === 'tasks' ? (x) => x : khataFilter)(sb.from(S.listTable).select('*')).gte(dateCol, a).lt(dateCol, b).order('created_at', { ascending: false }).limit(500));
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
      isOwner() ? h('button', { class: 'card item', onclick: async () => {
        const n = prompt(t('businessName'), S.business); if (!n || !n.trim()) return;
        await q(sb.from('businesses').update({ name: n.trim() }).gt('id', 0)); S.business = n.trim(); toast(t('saved')); render();
      } }, h('span', null, h('strong', null, t('businessName')), h('span', { class: 'muted small' }, S.business)), h('span', null, '✎')) : null,
      isOwner() ? h('button', { class: 'card item', onclick: () => go('users') }, h('strong', null, t('s_users')), h('span', null, '›')) : null,
      isOwner() ? h('button', { class: 'card item', onclick: () => go('export') }, h('strong', null, t('s_export')), h('span', null, '›')) : null,
      S.superAdmin ? h('button', { class: 'card item', onclick: () => go('admin') }, h('strong', null, t('s_admin')), h('span', null, '›')) : null,
      isOwner() ? storageCard() : null,
      isOwner() ? h('button', { class: 'card item', onclick: async () => {
        const p = prompt(t('newPassword')); if (!p) return;
        if (p.length < 6) return toast(t('newPassword'), true);
        const { error } = await sb.auth.updateUser({ password: p });
        toast(error ? t('error') : t('saved'), !!error);
      } }, h('strong', null, t('myPassword')), h('span', null, '›')) : null,
      h('button', { class: 'btn big', onclick: async () => { await sb.auth.signOut(); S.profile = null; renderLogin(); } }, t('logout')),
      h('p', { class: 'muted small center' }, S.business + ' · v1.7')
    ];
  }

  // ---------- ADMIN (app maker only): all clients, switch a client off / on, sign-up codes ----------
  async function screenAdmin() {
    if (!S.superAdmin) return screenSettings();
    const d = await q(sb.rpc('admin_overview'));
    const MB = 1048576, day = (x) => (x ? new Date(new Date(x).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : '');
    const made = S.newCode; S.newCode = null;
    const note = h('input', { id: 'cn', type: 'text', required: true });
    const uses = h('input', { id: 'cu', type: 'number', min: 1, max: 100, value: 1 });
    const codeForm = h('form', { class: 'card form', onsubmit: async (e) => {
      e.preventDefault();
      S.newCode = await q(sb.rpc('admin_new_code', { p_note: note.value, p_uses: Number(uses.value) || 1 })); render();
    } }, h('strong', null, t('ad_newCode')), h('label', { for: 'cn' }, t('ad_codeFor')), note, h('label', { for: 'cu' }, t('ad_uses')), uses,
      h('button', { class: 'btn primary', type: 'submit' }, t('ad_make')));
    const client = (c) => h('section', { class: 'card' + (c.active ? '' : ' off') },
      h('div', { class: 'row' }, h('strong', null, c.name), h('span', { class: 'pill' + (c.active ? ' on' : '') }, c.active ? t('ad_active') : t('ad_off'))),
      h('div', { class: 'muted small' }, t('ad_owner') + ': ' + (c.owner_user || '—') + (c.owner_name ? ' (' + c.owner_name + ')' : '') + ' · ' + t('ad_since') + ' ' + day(c.created_at)),
      h('div', { class: 'grid4' }, mini(c.logins, t('ad_logins')), mini(c.karigars, t('ad_karigars')), mini(c.entries, t('ad_entries')), mini(c.last30, t('ad_last30'))),
      h('div', { class: 'muted small' }, (c.last_at ? t('ad_lastUsed') + ': ' + day(c.last_at) : t('ad_never')) + ' · ' + t('ad_photos') + ' ' + (c.photo_bytes / MB).toFixed(1) + ' MB'),
      h('div', { class: 'row gap' }, h('button', { class: 'btn sm ' + (c.active ? 'danger' : 'primary'), onclick: async () => {
        if (c.active && !confirm(t('ad_confirmOff'))) return;
        await q(sb.rpc('admin_set_active', { p_business: c.id, p_on: !c.active })); toast(t('saved')); render();
      } }, c.active ? t('ad_turnOff') : t('ad_turnOn'))));
    return [
      h('h2', null, t('ad_title')),
      h('div', { class: 'grid2' },
        h('section', { class: 'card' }, h('div', { class: 'muted small' }, t('ad_clients')), h('div', { class: 'v' }, count(d.clients.length)),
          h('div', { class: 'muted small' }, d.clients.filter((c) => c.active).length + ' ' + t('ad_active'))),
        h('section', { class: 'card' }, h('div', { class: 'muted small' }, t('ad_space')),
          h('div', null, (d.db_bytes / MB).toFixed(0) + ' / 500 MB'), h('div', null, (d.files_bytes / MB).toFixed(1) + ' MB / 1 GB'))),
      d.clients.map(client),
      h('h2', null, t('ad_codes')),
      made ? h('section', { class: 'card dark' }, h('div', { class: 'small' }, t('ad_codeMade')), h('div', { class: 'big' }, made),
        h('button', { class: 'btn sm', onclick: async (e) => { try { await navigator.clipboard.writeText(made); e.target.textContent = t('copied'); } catch (x) { /* copy not allowed: code is on screen */ } } }, t('copy'))) : null,
      codeForm,
      // only codes that still work; used-up or stopped ones are just counted
      d.codes.filter((c) => c.uses_left > 0).map((c) => h('div', { class: 'card entryrow' },
        h('div', null, h('strong', null, c.code), h('div', { class: 'muted small' }, [c.note, c.uses_left + ' ' + t('ad_usesLeft'), day(c.created_at)].filter(Boolean).join(' · '))),
        c.uses_left > 0 ? h('div', { class: 'acts' }, h('button', { class: 'btn sm danger', onclick: async () => {
          await q(sb.rpc('admin_code_uses', { p_code: c.code, p_uses: 0 })); toast(t('saved')); render();
        } }, t('ad_stopCode'))) : null)),
      h('p', { class: 'muted small' }, d.codes.filter((c) => c.uses_left <= 0).length + ' ' + t('ad_oldCodes')),
      h('button', { class: 'btn big', onclick: () => go('settings') }, t('tSettings'))
    ];
  }

  // Space used against the free plan (500 MB data, 1 GB photos + backups), filled in when it arrives.
  function storageCard() {
    const title = h('strong', null, t('s_storage'));
    const box = h('section', { class: 'card' }, title, h('p', { class: 'muted small' }, t('loading')));
    const MB = 1048576, mb = (b) => (b / MB).toFixed(b < 10 * MB ? 1 : 0) + ' MB';
    const meter = (label, used, max) => {
      const pc = Math.min(100, (used / max) * 100);
      return h('div', { class: 'meter' + (pc >= 80 ? ' warn' : '') },
        h('div', { class: 'row' }, h('span', null, label), h('span', { class: 'muted small' }, mb(used) + ' / ' + (max >= 1024 * MB ? '1 GB' : mb(max)))),
        h('div', { class: 'bar' }, h('i', { class: 'a', style: 'width:' + Math.max(pc, 1).toFixed(1) + '%' })));
    };
    sb.rpc('usage_stats').then(({ data, error }) => {
      if (error || !data) return box.replaceChildren(title, h('p', { class: 'muted small' }, t('error')));
      const full = data.db_bytes >= 400 * MB || data.files_bytes >= 820 * MB;
      box.replaceChildren(...[title,
        meter(t('st_data'), data.db_bytes, 500 * MB),
        meter(t('st_files'), data.files_bytes, 1024 * MB),
        h('p', { class: 'muted small' }, data.last_backup ? t('st_lastBackup') + ': ' + data.last_backup : t('st_noBackup')),
        full ? h('p', { class: 'err' }, t('st_warn')) : null].filter(Boolean));
    });
    return box;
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
      let ecode = r.data && r.data.error;
      if (!ecode && r.error) { try { ecode = (await r.error.context.json()).error; } catch (x) { ecode = 'net'; } }
      if (ecode) { toast(errText(ecode), true); return false; }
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
    if (window.AndroidApp && window.AndroidApp.saveFile) { window.AndroidApp.saveFile(name, 'text/csv', csv); return; }
    const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- go ----------
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { S.profile = null; } });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  start();
})();
