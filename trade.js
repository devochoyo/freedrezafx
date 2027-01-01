// Live trading layer for trade.html. Uses the chart's own globals (S, L_, near, P, cvEl).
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
  #tdp,#tdm{user-select:text;overflow-wrap:anywhere;position:fixed;inset:0;z-index:60;display:none;background:var(--bg,#131722);color:var(--tx,#d1d4dc);overflow:auto}
  body.light #tdp,body.light #tdm .box{background:#fff;color:#131722}
  #tdp{bottom:calc(56px + env(safe-area-inset-bottom));padding:calc(12px + env(safe-area-inset-top)) 14px 20px}
  #tdm{z-index:70;background:#0008;align-items:flex-end;justify-content:center}
  #tdm .box{background:var(--bg,#131722);width:100%;max-width:420px;max-height:92%;overflow:auto;padding:16px;border-radius:14px 14px 0 0}
  .td input:not([type=checkbox]){width:100%;box-sizing:border-box;height:42px;padding:0 10px;margin:4px 0 10px;font-size:16px;background:transparent;color:inherit;border:1px solid var(--bd,#2a2e39);border-radius:8px}
  .td button{min-height:38px;padding:0 14px;border:1px solid var(--bd,#2a2e39);border-radius:8px}
  .td .go{width:100%;background:#2962ff;color:#fff;border:0;height:46px;margin-top:8px}.td .go:disabled{opacity:.4}
  .td .row{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--bd,#2a2e39)}
  .td .up{color:#26a69a}.td .dn{color:#f6465d}
  #tdf{position:fixed;right:16px;bottom:16px;z-index:55;background:#2962ff;color:#fff;border-radius:22px;padding:10px 18px}
  @media(max-width:900px){#tdf{display:none}}</style>`));
  const pane = el('<section id="tdp" class="td"></section>'), modal = el('<div id="tdm" class="td"><div class="box"></div></div>'), box = modal.firstChild;
  document.body.append(pane, modal);
  let timer = 0;
  const closeModal = () => { modal.style.display = 'none'; clearInterval(timer); };
  const openModal = html => { closeModal(); box.innerHTML = html; modal.style.display = 'flex'; };
  modal.onclick = e => { if (e.target === modal || e.target.dataset.x !== undefined) closeModal(); };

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
    if (s.state !== 'DEPLOYED' || s.connection !== 'CONNECTED') {
      if (s.state === 'UNDEPLOYED') await call('start', {});
      say(`<p>Starting your account (${esc(s.state)}, ${esc(s.connection)}). Please wait.</p><button data-a="remove">Remove account</button>`); return false;
    }
    return true;
  }

  let view = 'open', busy = false, editing = false;
  async function book() {
    if (pane.style.display !== 'block' || busy || editing) return; busy = true;
    const head = `<div class="row"><b>Trades</b><span><button data-a="open">Current</button> <button data-a="hist">History</button></span></div>`;
    try {
      if (!await ready(h => pane.innerHTML = head + h)) return;
      if (view === 'hist') {
        const d = (await call('history')).filter(x => x.symbol).reverse();
        pane.innerHTML = head + (d.map(x => { const net = (x.profit || 0) + (x.swap || 0) + (x.commission || 0);
          return `<div class="row"><span>${esc(x.symbol)} ${esc((x.type || '').replace('DEAL_TYPE_', '').toLowerCase())} ${x.volume}<br><small>${new Date(x.time).toLocaleString()} at ${x.price}</small></span><b class="${tone(net)}">${net.toFixed(2)}</b></div>`; }).join('') || '<p>No trades in the last 30 days.</p>');
      } else {
        const { info: i, positions: p, orders: o } = await call('book'), fl = i.equity - i.balance;
        pane.innerHTML = head + `<div class="row"><span>Balance ${money(i.balance, i.currency)}<br>Equity ${money(i.equity, i.currency)}</span><b class="${tone(fl)}">${money(fl, i.currency)}</b></div>` +
          p.map(x => `<div class="row"><span>${esc(x.symbol)} ${x.type.endsWith('BUY') ? 'buy' : 'sell'} ${x.volume}<br><small>${x.openPrice} now ${x.currentPrice}<br>SL ${x.stopLoss || 'none'} TP ${x.takeProfit || 'none'}</small></span><span><b class="${tone(x.profit)}">${x.profit.toFixed(2)}</b><br><button data-a="edit" data-id="${esc(x.id)}" data-sl="${x.stopLoss || ''}" data-tp="${x.takeProfit || ''}">Edit</button> <button data-a="close" data-id="${esc(x.id)}">Close</button></span></div>`).join('') +
          o.map(x => `<div class="row"><span>${esc(x.symbol)} ${esc(x.type.replace('ORDER_TYPE_', '').replace(/_/g, ' ').toLowerCase())} ${x.currentVolume}<br><small>at ${x.openPrice}</small></span><button data-a="cancel" data-id="${esc(x.id)}">Cancel</button></div>`).join('') +
          (p.length || o.length ? '' : '<p>No open trades or pending orders.</p>') + '<button data-a="remove">Remove account</button>';
      }
    } catch (e) { pane.innerHTML = head + `<p class="dn">${esc(e.message)}</p><button data-a="connect">Connect account</button>`; }
    finally { busy = false; }
  }
  pane.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, id = b.dataset.id;
    try {
      if (a === 'open' || a === 'hist') view = a;
      else if (a === 'connect') return connectForm();
      else if (a === 'edit') {
        editing = true;
        openModal(`<h3>Change stop and target</h3><label>Stop loss<input id="eS" type="number" step="any" value="${b.dataset.sl}"></label><label>Take profit<input id="eT" type="number" step="any" value="${b.dataset.tp}"></label><div id="eE" class="dn"></div><button class="go" id="eGo">Save</button><button data-x>Cancel</button>`);
        q('#eGo', box).onclick = async () => { try { await call('modify', { id, sl: q('#eS', box).value, tp: q('#eT', box).value }); closeModal(); editing = false; book(); } catch (x) { q('#eE', box).textContent = x.message; } };
        editing = false; return;
      } else {
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again'; editing = true; setTimeout(() => editing = false, 3000); return; }
        b.disabled = true; editing = false; await call(a, { id });
      }
      book();
    } catch (x) { alert(x.message); }
  };
  setInterval(book, 4000);

  const show = on => { pane.style.display = on ? 'block' : 'none'; if (on) { pane.innerHTML = 'Loading…'; book(); }
    document.querySelectorAll('#nav button').forEach(b => { if (on) b.classList.toggle('on', b.id === 'nTd'); }); };
  const nav = q('#nav'), nb = el('<button id="nTd"><i class="ph ph-currency-dollar"></i>Trades</button>');
  nav.insertBefore(nb, q('[data-t="ck"]', nav));
  nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b === nb && true); });
  const fab = el('<button id="tdf">Trades</button>'); document.body.append(fab); fab.onclick = () => show(pane.style.display !== 'block');

  function ticket(d) {
    const buy = d.k === 'long', sym = S.sym;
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
      q('#oC', box).innerHTML = err ? '' : `<div class="row"><span>${kind}, lot size</span><b>${vol}</b></div><div class="row"><span>Loss at stop</span><b class="dn">${money(vol * one, info.currency)}</b></div><div class="row"><span>Profit at target</span><b class="up">${tp ? money(vol * per(tp, price.profitTickValue), info.currency) : 'no target'}</b></div>`;
      q('#oM', box).textContent = err; go.disabled = !!err; go.textContent = `Place ${kind.toLowerCase()} order`;
      o = { id, symbol: sym, side: buy ? 'buy' : 'sell', instant, entry, sl, tp, volume: vol };
    }
    async function refresh() {
      if (loading || sent) return; loading = true;
      try { if (await ready(h => q('#oB', box).innerHTML = h)) { Q = await call('quote?symbol=' + encodeURIComponent(sym)); calc(); } }
      catch (e) { Q = null; q('#oGo', box).disabled = true; q('#oB', box).innerHTML = `<p class="dn">${esc(e.message)}</p>`; }
      loading = false;
    }
    box.oninput = () => { localStorage.setItem('tdRisk', q('#oR', box).value); calc(); };
    q('#oB', box).onclick = e => { if (e.target.dataset.a === 'connect') connectForm(); };
    q('#oGo', box).onclick = async () => {
      calc(); if (!o || q('#oGo', box).disabled) return; sent = true; q('#oGo', box).disabled = true; q('#oM', box).textContent = 'Sending…';
      try { await call('order', o); closeModal(); view = 'open'; show(true); }
      catch (e) { q('#oM', box).textContent = e.message + ' Check Trades before trying again.'; }
    };
    refresh(); timer = setInterval(refresh, 3000);
  }

  // Long press on a long/short drawing opens the ticket
  let hold = 0, x0 = 0, y0 = 0;
  const stop = () => clearTimeout(hold);
  cvEl.addEventListener('pointerdown', e => {
    stop(); if (e.button > 0 || tool) return; const p = P(e); x0 = e.clientX; y0 = e.clientY;
    const d = [...L_()].reverse().find(d => (d.k === 'long' || d.k === 'short') && near(d, p.x, p.y));
    if (d) hold = setTimeout(() => { drag = null; if (navigator.vibrate) navigator.vibrate(12); ticket(d); }, 550);
  });
  addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) stop(); });
  addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
})();
