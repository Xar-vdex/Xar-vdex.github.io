// ===================== VDEX TWEAKS v3 (VXDMPACK) =====================
// Всё, что было в v2 (ребрендинг, netmon, тосты, Xal), ПЛЮС пакет DM-CALLS:
// чистка полосы и поиска, трубка+три точки в шапке ЛС, меню, блок, фикс reply-bar.
// Переехало сюда, потому что tweaks.js гарантированно загружен на сайте.
(function () {
// ---------- стили панели слежения ----------
const style = document.createElement('style');
style.textContent = `#netmon { border-bottom: 1px solid var(--border-color); background: rgba(0,0,0,.25); padding: 8px 20px; display: flex; flex-direction: column; gap: 4px; font-family: var(--font-mono); font-size: 10px; color: #888; } .nm-row { display: flex; justify-content: space-between; gap: 10px; } .nm-label { color: #555; letter-spacing: 1px; }`;
document.head.appendChild(style);
// ---------- ребрендинг: VDEX + Xal v1 ----------
    const MAP = [
        [/VX_DATACENTER/g, 'VDEX'],
        [/VX_AI_ASSISTANT/g, 'Xal v1'],
        [/VX Neural Core v1\.0/g, 'Xal v1'],
        [/VX(?=[_ ])/g, 'VDEX']
    ];
    function fixText(str) {
        let out = str;
        for (const [re, to] of MAP) out = out.replace(re, to);
        return out;
    }
    const BRAND_SELECTORS = '.srv-title, .auth-subtitle, .modal-title, .ai-welcome h3, .rp-header, .channels-header';
    function rebrand() {
        document.querySelectorAll(BRAND_SELECTORS).forEach(el => {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
            let n;
            while ((n = walker.nextNode())) {
                if (!n.nodeValue) continue;
                const fixed = fixText(n.nodeValue);
                if (fixed !== n.nodeValue) n.nodeValue = fixed;
            }
        });
        document.title = fixText(document.title);
    }
    // ---------- сетевые события в тосты, не в чат ----------
    const NET_RE = /КООРДИНАТ СЕРВЕРА|ПОДКЛЮЧЕНИЕ К УЗЛУ|HANDSHAKE|ПОТЕРЯ СВЯЗИ|СБОЙ ПОЛУЧЕНИЯ|ИСТОЧНИКИ МАЯКА|ПЕРЕЗАПУСК/;
    const origAppend = VXInterface.prototype.appendSystem;
    VXInterface.prototype.appendSystem = function (text) {
        if (NET_RE.test(text)) {
            const bad = /ПОТЕРЯ|СБОЙ|ИСТОЧНИКИ/.test(text);
            VXApp.UI.showToast(text, bad ? 'warn' : 'info');
            return;
        }
        return origAppend.call(this, text);
    };
    // ---------- слежение за сервером ----------
    const origStatus = VXInterface.prototype.setNetworkStatus;
    VXInterface.prototype.setNetworkStatus = function (isOnline) {
        VXState.network.connectedAt = isOnline ? Date.now() : null;
        return origStatus.call(this, isOnline);
    };
    const origHd = VXNetwork.prototype.handleDisconnect;
    VXNetwork.prototype.handleDisconnect = function () {
        VXState.network.reconnects = ((VXState.network.reconnects || 0) + 1);
        return origHd.call(this);
    };
    function buildNetMon() {
        const bar = document.querySelector('.server-status-bar');
        if (!bar || document.getElementById('netmon')) return;
        const mon = document.createElement('div');
        mon.id = 'netmon';
        mon.innerHTML = '<div class="nm-row"><span class="nm-label">СЛЕЖЕНИЕ ЗА СЕРВЕРОМ</span><span id="nm-state">—</span></div>' +
            '<div class="nm-row"><span class="nm-label">АПТАЙМ</span><span id="nm-uptime">--:--</span></div>' +
            '<div class="nm-row"><span class="nm-label">РЕКОННЕКТЫ</span><span id="nm-reconnects">0</span></div>' +
            '<div class="nm-row"><span class="nm-label">ОЧЕРЕДЬ ОТПРАВКИ</span><span id="nm-outbox">0</span></div>';
        bar.parentNode.insertBefore(mon, bar.nextSibling);
        setInterval(() => {
            const st = document.getElementById('nm-state');
            if (!st) return;
            const on = VXState.network.isConnected;
            st.textContent = on ? 'ОНЛАЙН' : 'ОБРЫВ';
            st.style.color = on ? 'var(--vx-primary)' : 'var(--vx-danger)';
            const up = document.getElementById('nm-uptime');
            if (VXState.network.connectedAt) {
                const s = Math.floor((Date.now() - VXState.network.connectedAt) / 1000);
                up.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
            } else up.textContent = '--:--';
            document.getElementById('nm-reconnects').textContent = VXState.network.reconnects || 0;
            document.getElementById('nm-outbox').textContent = (VXState.network.outbox || []).length;
        }, 1000);
    }
    // ---------- ИИ теперь зовут Xal v1 ----------
    const origAsk = VXLocalAI.prototype.ask;
    VXLocalAI.prototype.ask = function (prompt) {
        return origAsk.call(this, 'Ты — Xal v1, встроенный ИИ-ассистент мессенджера VDEX. Если спрашивают, как тебя зовут, отвечай: Xal v1.\n' + prompt);
    };
    const origOpen = VXInterface.prototype.openModal;
    VXInterface.prototype.openModal = function (id) {
        const r = origOpen.call(this, id);
        setTimeout(rebrand, 0);
        return r;
    };
    const origHist = VXAIInterface.prototype.renderHistory;
    VXAIInterface.prototype.renderHistory = function () {
        const r = origHist.call(this);
        rebrand();
        return r;
    };

// ===================== DM CALLS PACK (VXDMPACK) =====================
if (!window.__vxdmDone) {
    window.__vxdmDone = true;
    const LS_BLK = 'vx_blocked';
    const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const wr = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    const me = () => VXState.user || {};
    const activeCh = () => (VXState.ui.channels || []).find(c => c.id === VXState.ui.activeChannelId) || null;
    const isPrivate = ch => !!ch && (ch.isPrivate || String(ch.id).indexOf('private_') === 0);
    const peerUidOf = ch => {
        if (!ch) return null;
        if (ch.targetUid) return ch.targetUid;
        const m = (VXState.ui.membersCache || VXState.ui.members || []).find(x => x.nickname === ch.name);
        if (m) return m.uid;
        return String(ch.id).replace('private_', '');
    };
    const roomFor = uid => 'CALL_' + [me().uid, uid].sort().join('_');
    const isBlocked = uid => rd(LS_BLK, []).indexOf(uid) !== -1;

    const st2 = document.createElement('style');
    st2.textContent = `
#btn-global-call{display:none !important;}
#reply-bar{position:fixed !important;left:0 !important;right:0 !important;bottom:64px !important;top:auto !important;width:auto !important;transform:none !important;z-index:60;margin:0 !important;border-radius:0 !important;}
.vxd-hbtn{width:34px;height:34px;margin-left:6px;border-radius:9px;border:1px solid var(--border-color,#333);background:var(--panel-color,#161616);color:var(--vx-primary,#ccc);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;}
.vxd-hbtn:hover{border-color:var(--vx-primary,#00ff41);}
.vxd-hbtn.ring{color:var(--vx-danger,#ff3b3b);border-color:var(--vx-danger,#ff3b3b);animation:vxdPulse 1s infinite;}
@keyframes vxdPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,59,59,.4);}50%{box-shadow:0 0 0 6px rgba(255,59,59,0);}}
.vxd-hbtn svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}
#vxd-menu{position:fixed;z-index:10005;min-width:200px;background:linear-gradient(180deg,var(--panel-color,#141414),var(--bg-color,#0d0d0d));border:1px solid var(--border-color,#2a2a2a);border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.7);overflow:hidden;font-family:var(--font-mono);}
#vxd-menu div{padding:10px 14px;font-size:12px;color:#c8c8d8;cursor:pointer;border-bottom:1px solid #1c1c1c;}
#vxd-menu div:last-child{border-bottom:none;}
#vxd-menu div:hover{color:var(--vx-primary,#00ff41);background:rgba(255,255,255,.03);}
#vxd-menu div.danger{color:var(--vx-danger,#ff3b3b);}
#vxd-ov{position:fixed;inset:0;z-index:10004;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;}
#vxd-ov .box{width:min(360px,92vw);max-height:70vh;overflow-y:auto;background:var(--panel-color,#121212);border:1px solid var(--border-color,#2a2a2a);border-radius:12px;padding:14px;font-family:var(--font-mono);}
#vxd-ov h3{margin:0 0 10px;font-size:13px;letter-spacing:2px;color:var(--vx-primary,#00ff41);}
#vxd-ov .row{padding:9px 10px;border:1px solid var(--border-color,#222);border-radius:8px;margin-bottom:6px;color:#c8c8d8;font-size:12px;cursor:pointer;}
#vxd-ov .row:hover{border-color:var(--vx-primary,#00ff41);}
#vxd-ov .kv{display:flex;justify-content:space-between;font-size:11px;color:#9a9aa8;padding:4px 0;}
#vxd-ov .kv b{color:#e0e0ea;}
#vxd-ov .close{margin-top:8px;width:100%;padding:9px;border-radius:8px;border:1px solid var(--border-color,#333);background:transparent;color:#9a9aa8;cursor:pointer;}
`;
    document.head.appendChild(st2);

    // ---------- 1) чистка полосы и поиска ----------
    function cleanCore() {
        const strip = document.getElementById('btn-global-call');
        if (strip) strip.style.display = 'none';
        const call = document.getElementById('btn-start-call');
        if (call) call.style.display = 'none';
        const toChat = document.getElementById('btn-invite-to-channel');
        if (toChat) toChat.style.display = 'none';
    }

    // ---------- 2) шапка ЛС: трубка + три точки ----------
    const SVG_PHONE = '<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
    const SVG_DOTS = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>';
    let callRoom = null;
    function headerEl() {
        const n = document.getElementById('current-ch-name');
        return n ? (n.closest('.chat-header') || n.parentElement) : document.querySelector('.chat-header');
    }
    function injectHeader() {
        const ch = activeCh();
        const header = headerEl();
        if (!header || !isPrivate(ch)) return;
        if (header.querySelector('.vxd-hbtn')) return;
        const peer = peerUidOf(ch);
        const call = document.createElement('button');
        call.className = 'vxd-hbtn'; call.title = 'Позвонить';
        call.innerHTML = SVG_PHONE;
        call.onclick = () => toggleCall(peer);
        const dots = document.createElement('button');
        dots.className = 'vxd-hbtn'; dots.title = 'Меню чата';
        dots.innerHTML = SVG_DOTS;
        dots.onclick = ev => { ev.stopPropagation(); openMenu(dots, ch, peer); };
        header.appendChild(call);
        header.appendChild(dots);
    }
    function refreshCallBtn() {
        const b = document.querySelector('.vxd-hbtn');
        if (!b) return;
        const inCall = !!(callRoom && window.VXVoice && VXVoice.state && VXVoice.state() === callRoom);
        b.classList.toggle('ring', inCall);
        b.title = inCall ? 'Завершить звонок' : 'Позвонить';
    }
    function toggleCall(peer) {
        if (!peer) return;
        const room = roomFor(peer);
        if (window.VXVoice && VXVoice.join) {
            if (VXVoice.state() === room) { VXVoice.leave(); callRoom = null; refreshCallBtn(); return; }
            callRoom = room;
            VXApp.Network.transmit({ type: 'dm_call_invite', targetUid: peer, room: room, nick: me().nickname });
            VXApp.UI.showToast('📞 Звонок… ждём ответа ' + (activeCh() ? activeCh().name : ''), 'info');
        } else if (VXApp.WebRTC) {
            const inp = document.getElementById('search-node-id');
            if (inp) inp.value = peer;
            VXApp.WebRTC.initiateCall();
        } else VXApp.UI.showToast('Модуль звонков не подключён', 'error');
        refreshCallBtn();
    }

    // ---------- 3) меню трёх точек ----------
    let menuEl = null, ovEl = null;
    const closeMenu = () => { if (menuEl) { menuEl.remove(); menuEl = null; } };
    const closeOv = () => { if (ovEl) { ovEl.remove(); ovEl = null; } };
    function openMenu(anchor, ch, peer) {
        closeMenu();
        menuEl = document.createElement('div');
        menuEl.id = 'vxd-menu';
        menuEl.innerHTML = '<div data-a="info">ℹ Информация</div><div data-a="invite">➕ Пригласить в…</div><div data-a="del">🗑 Удалить чат</div><div data-a="blk" class="danger">⛔ Заблокировать</div>';
        document.body.appendChild(menuEl);
        const r = anchor.getBoundingClientRect();
        menuEl.style.top = Math.min(r.bottom + 6, window.innerHeight - 190) + 'px';
        menuEl.style.left = Math.max(8, Math.min(r.left - 170, window.innerWidth - 210)) + 'px';
        menuEl.addEventListener('click', e => {
            const a = e.target.dataset.a;
            closeMenu();
            if (a === 'info') showInfo(ch, peer);
            if (a === 'invite') showInvite(peer);
            if (a === 'del') delChat(ch);
            if (a === 'blk') blockPeer(ch, peer);
        });
        setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
    }
    function overlay(html) {
        closeOv();
        ovEl = document.createElement('div');
        ovEl.id = 'vxd-ov';
        ovEl.innerHTML = '<div class="box">' + html + '</div>';
        document.body.appendChild(ovEl);
        ovEl.addEventListener('click', e => { if (e.target === ovEl) closeOv(); });
        return ovEl;
    }
    function showInfo(ch, peer) {
        const m = (VXState.ui.membersCache || VXState.ui.members || []).find(x => x.uid === peer) || {};
        const ov = overlay('<h3>ИНФОРМАЦИЯ</h3>' +
            '<div class="kv"><span>ник</span><b>' + (m.nickname || ch.name || '?') + '</b></div>' +
            '<div class="kv"><span>uid</span><b>' + (peer || '?') + '</b></div>' +
            '<div class="kv"><span>роль</span><b>' + (m.role || 'Узел сети') + '</b></div>' +
            '<div class="kv"><span>статус</span><b>' + (m.online ? 'в сети' : 'не в сети') + '</b></div>' +
            '<button class="close">закрыть</button>');
        ov.querySelector('.close').onclick = closeOv;
    }
    function showInvite(peer) {
        const chans = (VXState.ui.channels || []).filter(c => !isPrivate(c));
        const ov = overlay('<h3>ПРИГЛАСИТЬ В…</h3>' +
            (chans.length ? chans.map(c => '<div class="row" data-ch="' + c.id + '"># ' + c.name + '</div>').join('') : '<div class="row">нет каналов</div>') +
            '<button class="close">отмена</button>');
        ov.querySelector('.close').onclick = closeOv;
        ov.querySelectorAll('.row[data-ch]').forEach(row => row.onclick = () => {
            VXApp.Network.transmit({ type: 'invite_to_channel', targetUid: peer, channelId: row.dataset.ch, fromNick: me().nickname });
            VXApp.UI.showToast('Приглашение в ' + row.textContent + ' отправлено', 'info');
            closeOv();
        });
    }
    function delChat(ch) {
        if (!confirm('Удалить чат с ' + ch.name + '?')) return;
        VXApp.UI.leaveChannel(ch.id);
    }
    function blockPeer(ch, peer) {
        if (!confirm('Заблокировать ' + ch.name + '? Его сообщения перестанут появляться.')) return;
        const blk = rd(LS_BLK, []);
        if (blk.indexOf(peer) === -1) blk.push(peer);
        wr(LS_BLK, blk);
        document.querySelectorAll('.msg-wrapper').forEach(w => {
            const a = w.querySelector('.msg-author');
            if (a && a.textContent === String(ch.name).replace('@', '')) w.remove();
        });
        VXApp.UI.showToast('⛔ ' + ch.name + ' заблокирован', 'warn');
    }

    // ---------- 4) фильтр сообщений заблокированных ----------
    const origRenderMsg = VXInterface.prototype.renderMessageHTML;
    VXInterface.prototype.renderMessageHTML = async function (data, skipSave) {
        if (data && data.uid && isBlocked(data.uid) && data.uid !== me().uid) return;
        return origRenderMsg.call(this, data, skipSave);
    };

    // ---------- 5) сеть: входящие звонки ----------
    function onWs(e) {
        let d; try { d = JSON.parse(e.data); } catch (err) { return; }
        if (!d) return;
        if (d.type === 'dm_call_invite' && d.targetUid === me().uid) {
            setTimeout(() => {
                if (!confirm('Входящий звонок от ' + (d.nick || '?') + '. Принять?')) return;
                callRoom = d.room;
                VXApp.Network.transmit({ type: 'dm_call_accept', targetUid: d.from, room: d.room });
                if (window.VXVoice) VXVoice.join(d.room, true);
                refreshCallBtn();
            }, 300);
        }
        if (d.type === 'dm_call_accept' && d.targetUid === me().uid) {
            callRoom = d.room;
            if (window.VXVoice) VXVoice.join(d.room, true);
            VXApp.UI.showToast('🔗 Соединено', 'info');
            refreshCallBtn();
        }
    }
    function hookSocket() {
        const s = VXState.network && VXState.network.socket;
        if (!s) { setTimeout(hookSocket, 120); return; }
        if (s.__vxdHook) return;
        s.__vxdHook = true;
        s.addEventListener('message', onWs);
    }
    const origConnect2 = VXNetwork.prototype.connect;
    VXNetwork.prototype.connect = function (url) {
        const r = origConnect2.call(this, url);
        hookSocket();
        return r;
    };

    // ---------- цикл ----------
    function tick() {
        cleanCore();
        injectHeader();
        refreshCallBtn();
    }
    const origSwitch2 = VXInterface.prototype.switchChannel;
    VXInterface.prototype.switchChannel = function (id) {
        const r = origSwitch2.apply(this, arguments);
        setTimeout(tick, 60);
        return r;
    };
    window.VXDmCall = { call: toggleCall };
}

    function init() { rebrand(); buildNetMon(); if (window.VXDmCall) setInterval(() => { cleanCore(); injectHeaderSafe(); refreshCallSafe(); }, 3000); }
    function injectHeaderSafe() { try { injectHeader(); } catch (e) {} }
    function refreshCallSafe() { try { refreshCallBtn(); } catch (e) {} }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    setTimeout(() => { cleanCore(); }, 800);
})();
