// Live trading layer for trade.html. Reaches the chart only through window.TRADE (set in index.html).
(async () => {
  const cloud = (await import('./cloud.js')).default, cfg = await import('./config.js'), API = cfg.tradeApi || 'https://drezafx.ochoyomoses.workers.dev';
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
  const q = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function call(path, body) {
    const r = await fetch(API + '/trade/' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + await cloud.idToken(), 'Content-Type': 'application/json' } });
    const d = await r.json(); if (r.status === 503) throw Error(`One step left. In Cloudflare, add the secrets METAAPI_TOKEN and OWNER. OWNER is ${cfg.firebaseConfig.projectId}:${cloud.uid}`); if (!r.ok) throw Error(d.error || 'Request failed'); return d;
  }
  const money = (v, c) => `${v < 0 ? '-' : ''}${Math.abs(v).toFixed(2)} ${c}` + (c === 'USC' ? ` ($${(Math.abs(v) / 100).toFixed(2)})` : '');
  const tone = v => v < 0 ? 'dn' : 'up';

  document.head.append(el(`<style>
  #tdp,#tdm{position:fixed;inset:0;display:none;color:var(--tx,#d1d4dc);user-select:text;overflow-wrap:anywhere}
  #tdp{z-index:60;background:var(--bg,#131722);overflow-y:auto;overscroll-behavior:contain}
  #tdm{z-index:70;background:#0008;align-items:flex-end;justify-content:center}
  #tdm .box{background:var(--bg,#131722);box-sizing:border-box;width:100%;max-width:420px;max-height:92%;overflow-y:auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0}
  body.light #tdp,body.light #tdm .box,body.light #tdp .tdtop{background:#fff;color:#131722}
  @media(max-width:767px){#tdp{bottom:calc(56px + env(safe-area-inset-bottom))}}
  .td h3{margin:0 0 10px;font-size:18px}
  .td label{display:block;font-size:13px;opacity:.85}
  .td input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;height:44px;padding:0 10px;margin:4px 0 10px;font-size:16px;background:transparent;color:inherit;border:1px solid var(--bd,#2a2e39);border-radius:8px}
  .td button{min-height:40px;padding:0 14px;border:1px solid var(--bd,#2a2e39);border-radius:8px;font-size:14px}
  .td .go{width:100%;background:#2962ff;color:#fff;border:0;height:48px;margin:10px 0 8px;font-weight:600}.td .go:disabled{opacity:.4}
  .td .wide{width:100%}
  .tdwrap{max-width:560px;margin:0 auto;padding:0 12px 24px}
  .tdtop{position:sticky;top:0;z-index:1;background:var(--bg,#131722);padding:calc(10px + env(safe-area-inset-top)) 0 10px}
  .tdbar{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.tdbar b{font-size:20px}
  .tdtabs{display:grid;grid-template-columns:1fr 1fr;gap:8px}.tdtabs button.sel{background:#2962ff;border-color:#2962ff;color:#fff}
  .tdsum{padding:8px 0;border-bottom:1px solid var(--bd,#2a2e39)}
  .tdc{border:1px solid var(--bd,#2a2e39);border-radius:12px;padding:12px;margin-bottom:10px}
  .tdl{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
  .tdg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
  .tdg small,.td .mut{display:block;opacity:.65;font-size:12px}.tdg span{font-size:14px}
  .tdacts{display:flex;gap:8px;margin-top:12px}.tdacts button{flex:1}
  .td .up{color:#26a69a}.td .dn{color:#f6465d}
  .tdbar .tdsrv{margin-left:auto;margin-right:8px;display:flex;align-items:center;gap:6px}
  .tdsrv i{font-size:20px}.tdsrv s{width:10px;height:10px;border-radius:50%;background:#787b86}
  .tdsrv.on s{background:#26a69a}.tdsrv.starting s{background:#f0b90b;animation:tdb 1s steps(2,start) infinite}
  @keyframes tdb{to{visibility:hidden}}
  #tdf{position:fixed;right:16px;bottom:16px;z-index:55;background:#2962ff;color:#fff;border-radius:22px;padding:10px 18px}
  @media(max-width:767px){#tdf{display:none}}</style>`));
  const pane = el('<section id="tdp" class="td"></section>'), modal = el('<div id="tdm" class="td"><div class="box"></div></div>'), box = modal.firstChild;
  document.body.append(pane, modal);
  let timer = 0, openedAt = 0;
  const closeModal = () => { modal.style.display = 'none'; clearInterval(timer); };
  const openModal = html => { closeModal(); box.innerHTML = html; modal.style.display = 'flex'; openedAt = Date.now(); };
  modal.onclick = e => { if ((e.target === modal && Date.now() - openedAt > 600) || e.target.dataset.x !== undefined) closeModal(); };

  function connectForm() {
    openModal(`<h3>Connect MT5 account</h3><label>Server<input id="cS" placeholder="Exactly as shown in MT5" autocapitalize="none"></label>
      <label>Login<input id="cL" inputmode="numeric"></label><label>Trading password<input id="cP" type="password" autocomplete="off"></label>
      <div id="cE" class="dn"></div><button class="go" id="cGo">Connect</button><button data-x>Cancel</button>`);
    q('#cGo', box).onclick = async e => {
      const b = { server: q('#cS', box).value, login: q('#cL', box).value, password: q('#cP', box).value,
        txid: [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('') };
      e.target.disabled = true; q('#cE', box).textContent = 'Connecting. This can take a minute or two.';
      try {
        let r; for (let i = 0; i < 12; i++) { r = await call('connect', b); if (!r.retry) break; await new Promise(s => setTimeout(s, 10000)); }
        if (r.retry) throw Error('Still working. Try Connect again in a minute.');
        closeModal(); book();
      } catch (x) { q('#cE', box).textContent = x.message; e.target.disabled = false; }
    };
  }

  // Returns true when the account is ready; otherwise starts it or shows why not
  async function ready(say) {
    const s = await call('status');
    if (!s.linked) { say('<p>No account connected.</p><button class="go" data-a="connect">Connect account</button>'); return false; }
    srv = s.state === 'DEPLOYED' && s.connection === 'CONNECTED' ? 'on' : s.state === 'DEPLOYED' || s.state === 'DEPLOYING' ? 'starting' : 'off';
    if (srv !== 'on') {
      say(srv === 'starting' ? '<p>Starting your server. Please wait.</p>' : '<p>Your server is off.</p><button class="go" data-a="start">Start server</button>');
      return false;
    }
    return true;
  }

  let view = 'open', busy = false, again = false, hold2 = 0, shown = '', srv = 'off';
  const head = () => `<div class="tdtop"><div class="tdbar"><b>Trades</b><button class="tdsrv ${srv}" data-a="server" aria-label="Server ${srv}"><i class="ph ph-hard-drives"></i><s></s></button><button data-a="shut" aria-label="Close">✕</button></div>
    <div class="tdtabs"><button data-a="open" class="${view === 'open' ? 'sel' : ''}">Current</button><button data-a="hist" class="${view === 'hist' ? 'sel' : ''}">History</button></div></div>`;
  function paint(body) {
    const h = `<div class="tdwrap">${head()}${body}</div>`;
    if (h !== shown) { shown = h; pane.innerHTML = h; }
  }
  const cell = (k, v) => `<span><small>${k}</small>${v}</span>`;
  const side = t => t.endsWith('BUY') ? 'Buy' : 'Sell';
  const removeBtn = '<button class="wide dn" data-a="remove">Remove account</button>';

  function historyHtml(deals) {
    const total = {};
    deals.forEach(x => total[x.positionId] = (total[x.positionId] || 0) + (x.profit || 0) + (x.swap || 0) + (x.commission || 0));
    const closed = deals.filter(x => x.symbol && x.entryType !== 'DEAL_ENTRY_IN').reverse(), seen = new Set();
    return closed.filter(x => !seen.has(x.positionId) && seen.add(x.positionId)).map(x => {
      const net = total[x.positionId], was = (x.type || '').endsWith('SELL') ? 'Buy' : 'Sell';
      return `<div class="tdc"><div class="tdl"><b>${esc(x.symbol)} · ${was} ${x.volume}</b><b class="${tone(net)}">${net.toFixed(2)}</b></div>
        <span class="mut">Closed at ${x.price} · ${new Date(x.time).toLocaleString()}</span></div>`;
    }).join('') || '<p>No closed trades in the last 30 days.</p>';
  }

  function openHtml({ info: i, positions: p, orders: o }) {
    const fl = i.equity - i.balance;
    return `<div class="tdc"><div class="tdg">${cell('Balance', money(i.balance, i.currency))}${cell('Equity', money(i.equity, i.currency))}${cell('Floating', `<b class="${tone(fl)}">${money(fl, i.currency)}</b>`)}</div></div>` +
      p.map(x => `<div class="tdc"><div class="tdl"><b>${esc(x.symbol)} · ${side(x.type)} ${x.volume}</b><b class="${tone(x.profit)}">${x.profit.toFixed(2)}</b></div>
        <div class="tdg">${cell('Entry', x.openPrice)}${cell('Now', x.currentPrice)}${cell('Stop loss', x.stopLoss || 'none')}${cell('Take profit', x.takeProfit || 'none')}</div>
        <div class="tdacts"><button data-a="edit" data-id="${esc(x.id)}" data-sl="${x.stopLoss || ''}" data-tp="${x.takeProfit || ''}">Edit</button><button data-a="close" data-id="${esc(x.id)}">Close trade</button></div></div>`).join('') +
      o.map(x => `<div class="tdc"><div class="tdl"><b>${esc(x.symbol)} · ${esc(x.type.replace('ORDER_TYPE_', '').replace(/_/g, ' ').toLowerCase())} ${x.currentVolume}</b><span class="mut">pending</span></div>
        <div class="tdg">${cell('Price', x.openPrice)}${cell('Stop loss', x.stopLoss || 'none')}</div>
        <div class="tdacts"><button data-a="cancel" data-id="${esc(x.id)}">Cancel order</button></div></div>`).join('') +
      (p.length || o.length ? '' : '<p>No open trades or pending orders.</p>') + removeBtn;
  }

  async function book() {
    if (pane.style.display !== 'block' || Date.now() < hold2) return;
    if (busy) { again = true; return; }
    busy = true;
    const want = view;
    try {
      let note = '';
      const ok = await ready(h => note = h);
      const data = ok && await call(want === 'hist' ? 'history' : 'book');
      // drop the answer if the person switched tabs or is confirming a button
      if (want === view && Date.now() >= hold2) paint(!ok ? `<div class="tdc">${note}</div>` : want === 'hist' ? historyHtml(data) : openHtml(data));
    } catch (e) { paint(`<div class="tdc"><p class="dn">${esc(e.message)}</p><button class="wide" data-a="retry">Try again</button></div>`); }
    finally { busy = false; if (again) { again = false; book(); } }
  }

  pane.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, id = b.dataset.id;
    try {
      if (a === 'shut') { show(false); return q('#nav [data-t="ch"]').click(); }
      if (a === 'open' || a === 'hist') { view = a; hold2 = 0; paint('<p>Loading…</p>'); }
      else if (a === 'connect') return connectForm();
      else if (a === 'start') { await call('start', {}); srv = 'starting'; }
      else if (a === 'server') {
        if (srv === 'off') { await call('start', {}); srv = 'starting'; }
        else {
          openModal(`<h3>Stop the server?</h3><p>Your trades, stop loss and take profit stay with your broker.</p><button class="go" id="sGo">Stop server</button><button class="wide" data-x>Cancel</button>`);
          q('#sGo', box).onclick = async () => { try { await call('stop', {}); srv = 'off'; closeModal(); book(); } catch (x) { closeModal(); alert(x.message); } };
          return;
        }
      }
      else if (a === 'edit') {
        openModal(`<h3>Change stop and target</h3><label>Stop loss<input id="eS" type="number" step="any" value="${b.dataset.sl}"></label><label>Take profit<input id="eT" type="number" step="any" value="${b.dataset.tp}"></label><div id="eE" class="dn"></div><button class="go" id="eGo">Save</button><button class="wide" data-x>Cancel</button>`);
        q('#eGo', box).onclick = async () => { try { await call('modify', { id, sl: q('#eS', box).value, tp: q('#eT', box).value }); closeModal(); book(); } catch (x) { q('#eE', box).textContent = x.message; } };
        return;
      } else if (a !== 'retry') {
        if (b.dataset.sure !== '1') {
          const label = b.textContent; b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; hold2 = Date.now() + 3000;
          setTimeout(() => { b.dataset.sure = ''; b.textContent = label; }, 3000); return;
        }
        b.disabled = true; hold2 = 0; shown = ''; await call(a, { id });
      }
      book();
    } catch (x) { shown = ''; alert(x.message); book(); }
  };
  setInterval(book, 4000);

  const show = on => { pane.style.display = on ? 'block' : 'none'; if (on) { shown = ''; paint('<p>Loading…</p>'); book(); }
    document.querySelectorAll('#nav button').forEach(b => { if (on) b.classList.toggle('on', b.id === 'nTd'); }); };
  const nav = q('#nav'), nb = el('<button id="nTd"><i class="ph ph-currency-dollar"></i>Trades</button>');
  nav.insertBefore(nb, q('[data-t="ck"]', nav));
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b === nb && true); });
  const fab = el('<button id="tdf">Trades</button>'); document.body.append(fab); fab.onclick = () => show(pane.style.display !== 'block');

  function ticket(d) {
    const buy = d.k === 'long', sym = T.sym;
    openModal(`<h3>${buy ? 'Buy' : 'Sell'} ${esc(sym)}</h3><div id="oB">Getting your broker's price…</div>
      <label>Entry<input id="oE" type="number" step="any" value="${d.a.p}"></label><label>Stop loss<input id="oS" type="number" step="any" value="${d.sl}"></label>
      <label>Take profit<input id="oT" type="number" step="any" value="${d.tp}"></label><label>Risk (% of equity)<input id="oR" type="number" step="0.1" min="0.1" value="${+localStorage.getItem('tdRisk') || 1}"></label>
      <label><input type="checkbox" id="oI"> Instant: enter now at market price</label><div id="oC"></div><div id="oM" class="dn"></div>
      <button class="go" id="oGo" disabled>Place order</button><button data-x>Cancel</button>`);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    let Q = null, o = null, sent = false, loading = false;
    function calc() {
      if (!Q || sent) return;
      const go = q('#oGo', box), { price, spec, info } = Q, instant = q('#oI', box).checked, now = buy ? price.ask : price.bid;
      q('#oE', box).disabled = instant;
      const entry = instant ? now : +q('#oE', box).value, sl = +q('#oS', box).value, tp = +q('#oT', box).value, risk = +q('#oR', box).value;
      const per = (x, tv) => Math.abs(entry - x) / spec.tickSize * tv, one = per(sl, price.lossTickValue), step = spec.volumeStep;
      const vol = +(Math.floor(info.equity * risk / 100 / one / step + 1e-9) * step).toFixed(2);
      let err = '';
      if (!(entry > 0 && sl > 0 && risk > 0)) err = 'Enter entry, stop loss and risk.';
      else if (buy ? sl >= entry || (tp && tp <= entry) : sl <= entry || (tp && tp >= entry)) err = 'Stop loss or take profit is on the wrong side.';
      else if (!(vol >= spec.minVolume)) err = `Risk is too small for the smallest lot (${spec.minVolume}).`;
      const kind = instant ? 'Market' : (buy ? 'Buy ' : 'Sell ') + ((buy ? entry < now : entry > now) ? 'limit' : 'stop');
      q('#oB', box).innerHTML = `<small>${esc(Q.symbol)} at your broker: bid ${price.bid}, ask ${price.ask}</small>`;
      q('#oC', box).innerHTML = err ? '' : `<div class="tdl tdsum"><span>${kind}, lot size</span><b>${vol}</b></div><div class="tdl tdsum"><span>Loss at stop</span><b class="dn">${money(vol * one, info.currency)}</b></div><div class="tdl tdsum"><span>Profit at target</span><b class="up">${tp ? money(vol * per(tp, price.profitTickValue), info.currency) : 'no target'}</b></div>`;
      q('#oM', box).textContent = err; go.disabled = !!err; go.textContent = `Place ${kind.toLowerCase()} order`;
      o = { id, symbol: sym, side: buy ? 'buy' : 'sell', instant, entry, sl, tp, volume: vol };
    }
    async function refresh() {
      if (loading || sent) return; loading = true;
      try { if (await ready(h => q('#oB', box).innerHTML = h)) { Q = await call('quote?symbol=' + encodeURIComponent(sym)); calc(); } else { Q = null; q('#oC', box).innerHTML = ''; q('#oGo', box).disabled = true; } }
      catch (e) { Q = null; q('#oGo', box).disabled = true; q('#oB', box).innerHTML = `<p class="dn">${esc(e.message)}</p>`; }
      loading = false;
    }
    box.oninput = () => { localStorage.setItem('tdRisk', q('#oR', box).value); calc(); };
    q('#oB', box).onclick = e => { const a = e.target.dataset.a; if (a === 'connect') connectForm(); if (a === 'start') call('start', {}).then(refresh, x => alert(x.message)); };
    q('#oGo', box).onclick = async () => {
      calc(); if (!o || q('#oGo', box).disabled) return; sent = true; q('#oGo', box).disabled = true; q('#oM', box).textContent = 'Sending…';
      try { await call('order', o); closeModal(); view = 'open'; show(true); }
      catch (e) { q('#oM', box).textContent = e.message + ' Check Trades before trying again.'; }
    };
    refresh(); timer = setInterval(refresh, 3000);
  }

  // Long press on a long/short drawing opens the ticket.
  // Capture phase: the chart stops the event on drawings, so a normal listener never hears it.
  // the chart starts after sign-in and its library have loaded, so wait for it
  while (!window.TRADE) await new Promise(r => setTimeout(r, 200));
  const T = window.TRADE, cvEl = T.cvEl;
  let hold = 0, x0 = 0, y0 = 0;
  const stop = () => clearTimeout(hold);
  cvEl.addEventListener('pointerdown', e => {
    stop(); if (e.button > 0 || T.tool || e.isPrimary === false) return;
    const p = T.P(e); x0 = e.clientX; y0 = e.clientY;
    const d = [...T.list()].reverse().find(d => (d.k === 'long' || d.k === 'short') && T.near(d, p.x, p.y));
    if (d) hold = setTimeout(() => {
      T.release(d);
      if (navigator.vibrate) navigator.vibrate(12); ticket(d);
    }, 500);
  }, true);
  cvEl.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 12) stop(); }, true);
  addEventListener('pointerup', stop, true); addEventListener('pointercancel', stop, true);
})();
