// ===================== VDEX DM CALLS + HEADER MENU v1 =====================
// 1) Левая панель: значок трубки (#btn-global-call) скрыт — остаётся только поисковик.
// 2) Глобальный поиск: кнопка «Видеосвязь» убрана полностью; «В чат» скрыта, но её
//    функция привязана к тапу по найденному результату (чтобы поиск не стал тупиком).
// 3) Шапка ЛС: иконка трубки = звонок 1-на-1 тем же методом, что и голосовые каналы
//    (через window.VXVoice, комната CALL_<uid>), плюс приглашение партнёру приглашением.
// 4) Три точки рядом с трубкой: меню «Информация / Пригласить в… / Удалить чат / Заблокировать».
// <script src="vx-dmcall.js" defer></script> ПОСЛЕ vx-voice.js
(function () {
    const LS_DEL = 'vx_dm_deleted', LS_BLK = 'vx_blocked';
    const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const wr = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    const me = () => VXState.user || {};
    const activeCh = () => (VXState.ui.channels || []).find(c => c.id === VXState.ui.activeChannelId) || null;
    const isPrivate = ch => !!ch && (ch.isPrivate || String(ch.id).indexOf('private_') === 0);
    const peerUidOf = ch => {
        if (!ch) return null;
        const m = (VXState.ui.members || []).find(x => x.nickname === ch.name);
        if (m) return m.uid;
        const parts = String(ch.id).replace('private_', '').split('_');
        return parts.find(p => p && p !== me().uid) || parts[0] || null;
    };
    const roomFor = uid => 'CALL_' + [me().uid, uid].sort().join('_');

    const style = document.createElement('style');
    style.textContent = `
#btn-global-call{display:none !important;}
.vxd-hbtn{width:34px;height:34px;margin-left:6px;border-radius:9px;border:1px solid var(--border-color,#333);background:var(--panel-color,#161616);color:var(--vx-primary,#ccc);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;}
.vxd-hbtn:hover{border-color:var(--vx-primary,#00ff41);}
.vxd-hbtn.ring{color:var(--vx-danger,#ff3b3b);border-color:var(--vx-danger,#ff3b3b);animation:vxdPulse 1s infinite;}
@keyframes vxdPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,59,59,.4);}50%{box-shadow:0 0 0 6px rgba(255,59,59,0);}}
.vxd-hbtn svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}
#vxd-menu{position:fixed;z-index:10005;min-width:190px;background:linear-gradient(180deg,var(--panel-color,#141414),var(--bg-color,#0d0d0d));border:1px solid var(--border-color,#2a2a2a);border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.7);overflow:hidden;font-family:var(--font-mono);}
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
    document.head.appendChild(style);

    // ---------- 1) трубка из левой панели ----------
    function killStrip() {
        const b = document.getElementById('btn-global-call');
        if (b) b.style.display = 'none';
    }
    setTimeout(killStrip, 800);
    setInterval(killStrip, 5000);

    // ---------- 2) чистка глобального поиска ----------
    let hiddenChatBtn = null;
    const moSearch = new MutationObserver(() => {
        document.querySelectorAll('.modal, .overlay').forEach(modal => {
            if (!modal.textContent || modal.textContent.indexOf('Глобальный Поиск') === -1) return;
            modal.querySelectorAll('button').forEach(b => {
                const t = (b.innerText || '').trim();
                if (t.indexOf('Видеосвязь') !== -1) b.style.display = 'none';
                if (t === 'В чат') { hiddenChatBtn = b; b.style.display = 'none'; }
            });
        });
    });
    moSearch.observe(document.body, { childList: true, subtree: true });
    // тап по найденному результату = скрытая кнопка «В чат»
    document.addEventListener('click', e => {
        if (!hiddenChatBtn || !hiddenChatBtn.isConnected) return;
        const modal = e.target.closest('.modal, .overlay');
        if (!modal || modal.textContent.indexOf('Глобальный Поиск') === -1) return;
        const row = e.target.closest('.search-result, .member-item, .vxt-item, [data-uid]');
        if (row && !e.target.closest('button')) setTimeout(() => hiddenChatBtn.click(), 30);
    }, true);

    // ---------- 3+4) шапка ЛС: трубка + три точки ----------
    const SVG_PHONE = '<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
    const SVG_DOTS = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>';
    let callState = { room: null, peer: null };

    function injectHeader() {
        const ch = activeCh();
        const header = document.querySelector('.chat-header') || document.getElementById('chat-header');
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
        const b = document.querySelector('.chat-header .vxd-hbtn');
        if (!b) return;
        const inCall = window.VXVoice && VXVoice.state && VXVoice.state() === callState.room && callState.room;
        b.classList.toggle('ring', !!inCall);
        b.title = inCall ? 'Завершить звонок' : 'Позвонить';
    }
    function toggleCall(peer) {
        if (!peer || !window.VXVoice) return VXApp.UI.showToast('Голосовой модуль не подключён', 'error');
        const room = roomFor(peer);
        if (VXVoice.state() === room) { VXVoice.leave(); callState = { room: null, peer: null }; refreshCallBtn(); return; }
        callState = { room: room, peer: peer };
        VXApp.Network.transmit({ type: 'dm_call_invite', targetUid: peer, room: room, nick: me().nickname });
        VXApp.UI.showToast('📞 Звонок… ждём ответа ' + (activeCh() ? activeCh().name : ''), 'info');
        refreshCallBtn();
    }

    // ---------- меню трёх точек ----------
    let menuEl = null, ovEl = null;
    function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function closeOv() { if (ovEl) { ovEl.remove(); ovEl = null; } }
    function openMenu(anchor, ch, peer) {
        closeMenu();
        menuEl = document.createElement('div');
        menuEl.id = 'vxd-menu';
        menuEl.innerHTML = '<div data-a="info">ℹ Информация</div>' +
            '<div data-a="invite">➕ Пригласить в…</div>' +
            '<div data-a="del">🗑 Удалить чат</div>' +
            '<div data-a="blk" class="danger">⛔ Заблокировать</div>';
        document.body.appendChild(menuEl);
        const r = anchor.getBoundingClientRect();
        menuEl.style.top = Math.min(r.bottom + 6, window.innerHeight - 190) + 'px';
        menuEl.style.left = Math.max(8, Math.min(r.left - 160, window.innerWidth - 200)) + 'px';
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
        const m = (VXState.ui.members || []).find(x => x.uid === peer) || {};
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
            VXApp.Network.transmit({ type: 'invite_to_channel', targetUid: peer, channelId: row.dataset.ch, channelName: row.textContent.replace('# ', ''), nick: me().nickname });
            VXApp.UI.showToast('Приглашение отправлено в ' + row.textContent, 'info');
            closeOv();
        });
    }
    function delChat(ch) {
        if (!confirm('Удалить чат с ' + ch.name + '? Он скроется из списка (локально).')) return;
        const del = rd(LS_DEL, []);
        if (del.indexOf(ch.id) === -1) del.push(ch.id);
        wr(LS_DEL, del);
        VXState.ui.channels = (VXState.ui.channels || []).filter(c => c.id !== ch.id);
        if (VXApp.UI && VXApp.UI.renderChannels) VXApp.UI.renderChannels();
        else if (window.VXInterface && VXInterface.prototype.renderChannels) VXInterface.prototype.renderChannels.call(VXApp.UI || {});
        VXApp.UI.showToast('Чат удалён из списка', 'info');
    }
    function blockPeer(ch, peer) {
        if (!confirm('Заблокировать ' + ch.name + '? Его сообщения будут скрываться.')) return;
        const blk = rd(LS_BLK, []);
        if (blk.indexOf(peer) === -1) blk.push(peer);
        wr(LS_BLK, blk);
        hideBlocked();
        VXApp.UI.showToast('⛔ ' + ch.name + ' заблокирован', 'warn');
    }
    function hideBlocked() {
        const blk = rd(LS_BLK, []);
        if (!blk.length) return;
        const nicks = blk.map(uid => ((VXState.ui.members || []).find(m => m.uid === uid) || {}).nickname).filter(Boolean);
        document.querySelectorAll('.msg-wrapper').forEach(w => {
            const t = w.innerText || '';
            nicks.forEach(n => { if (t.indexOf(n) === 0 || t.indexOf(n + '\n') !== -1) w.style.display = 'none'; });
        });
    }

    // ---------- сеть: приглашения к звонку ----------
    function onWs(e) {
        let d; try { d = JSON.parse(e.data); } catch (err) { return; }
        if (!d) return;
        if (d.type === 'dm_call_invite' && d.targetUid === me().uid) {
            const room = d.room;
            VXApp.UI.showToast('📞 Входящий звонок от ' + (d.nick || '?') + '. Тапни, чтобы ответить.', 'info');
            const ask = () => {
                if (!confirm('Входящий звонок от ' + (d.nick || '?') + '. Принять?')) return;
                callState = { room: room, peer: d.from };
                VXApp.Network.transmit({ type: 'dm_call_accept', targetUid: d.from, room: room });
                if (window.VXVoice) VXVoice.join(room, true);
                refreshCallBtn();
            };
            setTimeout(ask, 300);
        }
        if (d.type === 'dm_call_accept' && d.targetUid === me().uid) {
            callState = { room: d.room, peer: d.from };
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
    const origConnect = VXNetwork.prototype.connect;
    VXNetwork.prototype.connect = function (url) {
        const r = origConnect.call(this, url);
        hookSocket();
        return r;
    };

    // ---------- инъекция в шапку + фильтры ----------
    function tick() {
        injectHeader();
        refreshCallBtn();
        hideBlocked();
        const del = rd(LS_DEL, []);
        if (del.length && (VXState.ui.channels || []).some(c => del.indexOf(c.id) !== -1)) {
            VXState.ui.channels = VXState.ui.channels.filter(c => del.indexOf(c.id) === -1);
            if (VXApp.UI && VXApp.UI.renderChannels) VXApp.UI.renderChannels();
        }
    }
    if (VXInterface && VXInterface.prototype && VXInterface.prototype.switchChannel) {
        const os = VXInterface.prototype.switchChannel;
        VXInterface.prototype.switchChannel = function (id) { const r = os.apply(this, arguments); setTimeout(tick, 60); return r; };
    }
    setTimeout(tick, 1200);
    setInterval(tick, 3000);
    window.VXDmCall = { call: toggleCall, menu: openMenu };
})();
