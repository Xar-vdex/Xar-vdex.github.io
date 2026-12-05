// ===================== VDEX ACHIEVEMENTS v1 =====================
(function () {
    const DEFS = [
        { id: 'first', icon: '🎯', name: 'Первый курок', desc: 'Сыграть 1 матч рулетки', p: s => [s.games, 1] },
        { id: 'lucky', icon: '🍀', name: 'Везунчик', desc: 'Пережить 5 щелчков', p: s => [s.clicks, 5] },
        { id: 'nerves', icon: '🧊', name: 'Стальные нервы', desc: 'Пережить 15 щелчков', p: s => [s.clicks, 15] },
        { id: 'winner', icon: '👑', name: 'Последний герой', desc: 'Выиграть 1 матч', p: s => [s.wins, 1] },
        { id: 'champ', icon: '🏆', name: 'Чемпион арены', desc: 'Выиграть 5 матчей', p: s => [s.wins, 5] },
        { id: 'marked', icon: '💀', name: 'Метка смерти', desc: 'Выбыть 3 раза', p: s => [s.deaths, 3] },
        { id: 'talisman', icon: '🧿', name: 'Ходячий талисман', desc: 'Победить в матче из 4+ узлов', p: s => [s.bigwin, 1] },
        { id: 'duelist', icon: '⚔️', name: 'Один на один', desc: 'Победить в дуэли 1v1', p: s => [s.duel, 1] },
        { id: 'night', icon: '🌙', name: 'Ночной игрок', desc: 'Сыграть матч с 00:00 до 05:00', p: s => [s.night, 1] },
        { id: 'serial', icon: '🎰', name: 'Серийный игрок', desc: 'Сыграть 10 матчей', p: s => [s.games, 10] },
        { id: 'host', icon: '🥁', name: 'Барабанщик', desc: 'Запустить 3 ивента', p: s => [s.hosts, 3] },
        { id: 'collector', icon: '🏅', name: 'Коллекционер', desc: 'Открыть 6 достижений', p: (s, r) => [r.unlocked.length, 6] }
    ];
    let cache = {}, panel = null;
    const me = () => (VXState.user || {}).uid;
    const myRec = () => cache[me()] || { stats: { games: 0, wins: 0, clicks: 0, deaths: 0, hosts: 0, night: 0, bigwin: 0, duel: 0 }, unlocked: [] };

    const style = document.createElement('style');
    style.textContent = `
#vxa-scrim{position:fixed;inset:0;background:rgba(2,2,6,.88);backdrop-filter:blur(3px);z-index:9996;display:flex;align-items:center;justify-content:center;}
#vxa-box{width:min(520px,94vw);max-height:86vh;display:flex;flex-direction:column;background:linear-gradient(180deg,#0b0b12,#07070c);border:1px solid rgba(0,229,255,.4);border-radius:16px;box-shadow:0 0 34px rgba(0,229,255,.2);overflow:hidden;font-family:var(--font-mono,monospace);}
.vxa-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(0,229,255,.25);}
.vxa-head b{flex:1;color:#00e5ff;letter-spacing:3px;font-size:14px;text-shadow:0 0 12px rgba(0,229,255,.6);}
.vxa-head button{background:#101018;border:1px solid #2a2a3a;color:#9adfff;border-radius:8px;padding:5px 10px;cursor:pointer;}
.vxa-grid{padding:14px;overflow-y:auto;display:grid;grid-template-columns:1fr 1fr;gap:10px;scrollbar-width:thin;scrollbar-color:#00e5ff #101018;}
.vxa-grid::-webkit-scrollbar{width:8px;}
.vxa-grid::-webkit-scrollbar-track{background:#101018;}
.vxa-grid::-webkit-scrollbar-thumb{background:linear-gradient(#00e5ff,#0a5a66);border-radius:4px;}
.vxa-card{border:1px solid #1c1c26;border-radius:12px;padding:10px;background:#0a0a10;position:relative;overflow:hidden;}
.vxa-card.on{border-color:#ffd75e88;box-shadow:0 0 16px rgba(255,215,94,.25);background:linear-gradient(160deg,#16140a,#0a0a10);}
.vxa-card .ic{font-size:26px;filter:grayscale(1) opacity(.4);}
.vxa-card.on .ic{filter:none;drop-shadow:0 0 10px #ffd75e;}
.vxa-card h4{margin:6px 0 2px;font-size:12px;color:#c8c8d8;letter-spacing:1px;}
.vxa-card.on h4{color:#ffd75e;}
.vxa-card p{margin:0;font-size:10px;color:#666680;line-height:1.4;}
.vxa-bar{height:4px;background:#16161e;border-radius:2px;margin-top:8px;overflow:hidden;}
.vxa-bar i{display:block;height:100%;background:linear-gradient(90deg,#00e5ff,#7ec850);}
.vxa-card.on .vxa-bar i{background:linear-gradient(90deg,#ffd75e,#ff7a3c);}
.vxa-prog{font-size:9px;color:#555568;margin-top:4px;}
.vxa-toast{position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:10002;background:linear-gradient(90deg,#16140a,#0b0b12);border:1px solid #ffd75e;border-radius:12px;padding:10px 18px;color:#ffd75e;font-family:var(--font-mono,monospace);font-size:13px;letter-spacing:1px;box-shadow:0 0 26px rgba(255,215,94,.5);animation:vxaIn .4s;}
@keyframes vxaIn{from{transform:translate(-50%,-30px);opacity:0;}to{transform:translate(-50%,0);opacity:1;}}
.vxa-badges{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;}
.vxa-badges span{font-size:14px;filter:drop-shadow(0 0 6px rgba(255,215,94,.6));}
`;
    document.head.appendChild(style);

    function cardHtml(d, rec) {
        const on = rec.unlocked.indexOf(d.id) !== -1;
        const pr = d.p(rec.stats, rec);
        const pct = Math.min(100, Math.round(pr[0] / pr[1] * 100));
        return '<div class="vxa-card' + (on ? ' on' : '') + '"><span class="ic">' + d.icon + '</span><h4>' + d.name + '</h4><p>' + d.desc + '</p>' +
            '<div class="vxa-bar"><i style="width:' + (on ? 100 : pct) + '%"></i></div>' +
            '<div class="vxa-prog">' + (on ? 'ОТКРЫТО' : Math.min(pr[0], pr[1]) + ' / ' + pr[1]) + '</div></div>';
    }
    function render() {
        if (!panel) return;
        const rec = myRec();
        panel.querySelector('#vxa-grid').innerHTML = DEFS.map(d => cardHtml(d, rec)).join('');
        panel.querySelector('#vxa-count').textContent = rec.unlocked.length + ' / ' + DEFS.length;
    }
    function open() {
        if (panel) { panel.remove(); panel = null; return; }
        panel = document.createElement('div');
        panel.id = 'vxa-scrim';
        panel.innerHTML = '<div id="vxa-box"><div class="vxa-head"><b>🏅 ДОСТИЖЕНИЯ</b><span id="vxa-count" style="color:#ffd75e;font-size:12px;"></span><button id="vxa-close">✕</button></div><div class="vxa-grid" id="vxa-grid"></div></div>';
        document.body.appendChild(panel);
        panel.querySelector('#vxa-close').onclick = () => { panel.remove(); panel = null; };
        panel.addEventListener('click', e => { if (e.target === panel) { panel.remove(); panel = null; } });
        VXApp.Network.transmit({ type: 'ach_req' });
        render();
    }
    function toast(ids) {
        ids.forEach((id, i) => {
            const d = DEFS.find(x => x.id === id);
            if (!d) return;
            setTimeout(() => {
                const t = document.createElement('div');
                t.className = 'vxa-toast';
                t.textContent = d.icon + ' ДОСТИЖЕНИЕ: ' + d.name;
                document.body.appendChild(t);
                setTimeout(() => t.remove(), 3600);
            }, i * 700);
        });
    }
    function injectBadges() {
        const rec = cache[me()];
        if (!rec) return;
        const hosts = document.querySelectorAll('.vx-card-badges, #vx-card-badges, .profile-card .badges');
        hosts.forEach(h => {
            if (h.dataset.vxa) return;
            h.dataset.vxa = '1';
            const row = document.createElement('div');
            row.className = 'vxa-badges';
            row.innerHTML = rec.unlocked.map(id => { const d = DEFS.find(x => x.id === id); return d ? '<span title="' + d.name + '">' + d.icon + '</span>' : ''; }).join('');
            h.appendChild(row);
        });
    }
    function onWs(ev) {
        let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
        if (!d) return;
        if (d.type === 'ach_list' && d.uid && d.record) { cache[d.uid] = d.record; render(); injectBadges(); }
        else if (d.type === 'ach_grant' && d.uid === me()) { cache[d.uid] = d.record; toast(d.ids || []); render(); injectBadges(); }
    }
    const origConnect = VXNetwork.prototype.connect;
    VXNetwork.prototype.connect = function (url) {
        const r = origConnect.call(this, url);
        const s = VXState.network.socket;
        if (s) {
            s.addEventListener('message', onWs);
            s.addEventListener('open', () => setTimeout(() => VXApp.Network.transmit({ type: 'ach_req' }), 2400));
        }
        return r;
    };
    setInterval(injectBadges, 5000);
    window.VXAch = { open: open, myStats: () => myRec().stats, defs: DEFS };
})();0
