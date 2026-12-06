// ===================== VDEX VOICE · SUBCHANNELS v5 =====================
// ПОЧИНКА ЗВОНКОВ (сравнено с рабочим оригиналом и v4):
// 1) Glare: раньше оффер на пару могли создать ОБА пира (vc_join с двух сторон) ->
//    оба rollback -> медиа не текло. Теперь на каждую пару офферит только один узел:
//    тот, чей uid лексикографически МЕНЬШЕ (ensureLink), второй только отвечает.
// 2) Порядок входа больше не важен: ensureLink срабатывает на vc_join / vc_state /
//    vc_roster_req и добирает связи ретраями каждые 5 сек (до 8 попыток),
//    при ice failed пир пересоздаётся и дозвон повторяется.
// 3) NAT: добавлены резервные TURN (openrelay + freeturn, udp/tcp/tls) поверх STUN.
// 4) Автоплей/громкость_remote-аудио принудительные + resume по жесту.
// ОСТАЛЬНОЕ КАК В v4: подканал строкой ПОД каналом (активный раскрыт), цвета из темы
// пользователя, док, сцена с 7 контролами, значка наушников в левой полосе нет.
// <script src="vx-voice.js" defer></script>
(function () {
    const ICE = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:freeturn.net:3478', username: 'free', credential: 'free' },
            { urls: 'turn:freeturn.net:5349?transport=tcp', username: 'free', credential: 'free' }
        ],
        iceCandidatePoolSize: 8
    };
    const DEFAULT_ROOMS = ['VOICE_LOUNGE', 'DEV_TALK'];
    const LS_VOL = 'vx_vc_vol', LS_DEAF = 'vx_vc_deaf';
    const VC = {
        room: null, pcs: {}, senders: {}, remote: {}, roster: {}, linked: {}, restarts: {}, tries: {},
        local: null, camStream: null, screenStream: null,
        micOn: true, camOn: false, screenOn: false,
        vol: parseFloat(localStorage.getItem(LS_VOL) || '1'),
        deafened: localStorage.getItem(LS_DEAF) === '1'
    };
    const PRES = {};
    const openSet = new Set();
    let pingIV = null, pruneIV = null, linkIV = null, decoT = null, modal = null;

    const style = document.createElement('style');
    style.textContent = `
.channel-wrapper.vcv-host{display:block !important;width:100% !important;box-sizing:border-box;}
.channel-wrapper.vcv-host > .channel-item{width:100%;box-sizing:border-box;}
.vcv-caret{margin-left:6px;font-size:9px;color:var(--vx-primary,#00ff41);opacity:.55;display:inline-block;transition:transform .18s,opacity .18s;}
.channel-wrapper.vcv-open .vcv-caret{transform:rotate(90deg);opacity:1;}
.vcv-sub{display:none;box-sizing:border-box;margin:2px 6px 8px 30px;padding:7px 9px;border:1px solid var(--vx-primary-dim,#00ff411a);border-left:3px solid var(--vx-primary,#00ff41);border-radius:8px;background:linear-gradient(90deg,var(--vx-primary-dim,#00ff411a),transparent 70%);align-items:center;gap:8px;cursor:pointer;}
.vcv-sub.open{display:flex;}
.vcv-sub:hover{border-color:var(--vx-primary,#00ff41);}
.vcv-sub .ic{font-size:13px;}
.vcv-sub .lb{flex:1;font-family:var(--font-mono);font-size:10px;letter-spacing:1px;color:var(--vx-primary,#00ff41);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.vcv-sub .avs{display:flex;}
.vcv-sub .avs img,.vcv-sub .avs i{width:16px;height:16px;border-radius:50%;border:1px solid var(--bg-color,#0d0d0d);margin-left:-5px;object-fit:cover;background:var(--panel-color,#241608);font-style:normal;font-size:8px;color:var(--vx-primary,#00ff41);display:flex;align-items:center;justify-content:center;}
.vcv-sub .avs .mut{filter:grayscale(1) brightness(.7);}
.vcv-sub .ct{font-family:var(--font-mono);font-size:9px;color:var(--vx-primary,#00ff41);border:1px solid var(--vx-primary-dim,#00ff411a);border-radius:8px;padding:1px 6px;}
.vcv-sub .jn{font-family:var(--font-mono);font-size:9px;letter-spacing:1px;padding:3px 8px;border-radius:6px;border:1px solid var(--vx-primary,#00ff41);background:var(--vx-primary-dim,#00ff411a);color:var(--vx-primary,#00ff41);cursor:pointer;}
.vcv-sub .jn:hover{filter:brightness(1.35);}
.vcv-sub .jn.in{border-color:var(--vx-danger,#ff3b3b);background:transparent;color:var(--vx-danger,#ff3b3b);}
.vcv-sub.live{border-color:var(--vx-primary,#00ff41);box-shadow:0 0 12px var(--vx-primary-dim,#00ff411a);}
#vcv-dock{position:fixed;left:14px;bottom:14px;z-index:9992;display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--vx-primary-dim,#00ff411a);border-radius:12px;background:linear-gradient(160deg,var(--panel-color,#101a12),var(--bg-color,#0b0f0b));box-shadow:0 10px 30px rgba(0,0,0,.6);font-family:var(--font-mono);}
#vcv-dock .st{display:flex;flex-direction:column;gap:2px;max-width:150px;}
#vcv-dock .st b{font-size:10px;letter-spacing:1px;color:var(--vx-primary,#00ff41);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
#vcv-dock .st span{font-size:9px;color:var(--vx-primary,#00ff41);opacity:.55;}
#vcv-dock .avs{display:flex;}
#vcv-dock .avs .a{width:26px;height:26px;border-radius:50%;border:2px solid var(--bg-color,#241608);margin-left:-7px;object-fit:cover;background:var(--panel-color,#241608);color:var(--vx-primary,#00ff41);font-size:11px;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;}
#vcv-dock .avs .a img{width:100%;height:100%;object-fit:cover;}
#vcv-dock .avs .a.mut::after{content:"🔇";position:absolute;right:-2px;bottom:-2px;font-size:9px;}
#vcv-dock button{width:32px;height:32px;border-radius:9px;border:1px solid var(--vx-primary-dim,#00ff411a);background:var(--panel-color,#101a12);color:var(--vx-primary,#00ff41);cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;}
#vcv-dock button:hover{border-color:var(--vx-primary,#00ff41);filter:brightness(1.3);}
#vcv-dock button.off,#vcv-dock button.leave{border-color:var(--vx-danger,#ff3b3b);color:var(--vx-danger,#ff3b3b);}
.vc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;padding:4px 0 10px;}
.vc-tile{position:relative;aspect-ratio:4/3;background:var(--panel-color,#111);border:1px solid var(--border-color,#222);border-radius:10px;overflow:hidden;}
.vc-tile video{width:100%;height:100%;object-fit:cover;}
.vc-nick{position:absolute;bottom:4px;left:6px;font-size:10px;font-family:var(--font-mono);color:#fff;text-shadow:0 0 4px #000;}
.vc-badges{position:absolute;top:4px;right:6px;display:flex;gap:4px;}
.vc-flag{font-size:8px;font-family:var(--font-mono);padding:2px 5px;border-radius:6px;background:rgba(0,0,0,.6);color:var(--vx-danger,#ff3b3b);border:1px solid var(--vx-danger,#ff3b3b);}
.vc-flag.ok{color:var(--vx-primary,#00ff41);border-color:var(--vx-primary,#00ff41);}
.vc-controls{display:flex;gap:10px;justify-content:center;align-items:center;padding:10px 0 4px;flex-wrap:wrap;border-top:1px solid var(--border-color,#1a2418);margin-top:6px;}
.vc-btn{width:46px;height:46px;border-radius:50%;border:1px solid var(--border-color,#333);background:var(--panel-color,#161616);color:var(--vx-primary,#ccc);opacity:.75;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:box-shadow .15s,opacity .15s,border-color .15s;}
.vc-btn:hover{opacity:1;border-color:var(--vx-primary,#00ff41);}
.vc-btn.on{opacity:1;color:var(--vx-primary,#00ff41);border-color:var(--vx-primary,#00ff41);box-shadow:0 0 10px var(--vx-primary-dim,#00ff411a);}
.vc-btn.off,.vc-btn.danger{opacity:1;color:var(--vx-danger,#ff3b3b);border-color:var(--vx-danger,#ff3b3b);}
.vc-btn .icon{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}
.vc-volwrap{display:flex;align-items:center;gap:6px;padding:0 4px;}
.vc-volwrap span{font-family:var(--font-mono);font-size:9px;color:var(--vx-primary,#00ff41);min-width:30px;text-align:right;}
#vc-vol{-webkit-appearance:none;appearance:none;width:90px;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--vx-primary,#00ff41),var(--vx-primary-dim,#00ff411a));outline:none;cursor:pointer;}
#vc-vol::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;border-radius:50%;background:var(--vx-primary,#00ff41);border:2px solid var(--bg-color,#101a12);box-shadow:0 0 8px var(--vx-primary-dim,#00ff411a);cursor:pointer;}
#vc-vol::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--vx-primary,#00ff41);border:2px solid var(--bg-color,#101a12);cursor:pointer;}
.vc-room{display:flex;align-items:center;gap:10px;border:1px solid var(--border-color,#222);border-radius:10px;padding:10px 12px;background:var(--panel-color,#0d0d0d);margin-bottom:8px;}
.vc-room .vc-rname{flex:1;font-family:var(--font-mono);font-size:12px;color:var(--vx-primary,#ccc);}
.vc-room .vc-rcount{font-family:var(--font-mono);font-size:9px;color:var(--vx-primary,#00ff41);border:1px solid var(--vx-primary-dim,#00ff411a);border-radius:8px;padding:2px 7px;}
#vc-body{scrollbar-width:thin;scrollbar-color:var(--vx-primary-dim,#00ff411a) var(--bg-color,#0b0f0b);}
#vc-body::-webkit-scrollbar{width:8px;}
#vc-body::-webkit-scrollbar-track{background:var(--bg-color,#0b0f0b);}
#vc-body::-webkit-scrollbar-thumb{background:var(--vx-primary-dim,#00ff411a);border-radius:4px;}
#vc-body::-webkit-scrollbar-thumb:hover{background:var(--vx-primary,#00ff41);}
`;
    document.head.appendChild(style);

    const myUid = () => VXState.user.uid;
    const avatars = () => (VXState.ui && VXState.ui.avatars) || {};
    const chan = () => VXState.ui.activeChannelId || 'global';
    const bc = (obj, to) => {
        obj.vc = VC.room; obj.from = myUid();
        if (to) { obj.to = to; obj.targetUid = to; }
        VXApp.Network.transmit(obj);
    };
    const roomCount = r => Object.keys(PRES[r] || {}).length;
    const iAmOfferer = uid => myUid() < uid;

    function ensureAudio() {
        document.querySelectorAll('audio[id^="vc-audio-"]').forEach(a => {
            a.volume = VC.vol; a.muted = VC.deafened;
            const p = a.play(); if (p && p.catch) p.catch(() => {});
        });
    }
    document.addEventListener('pointerdown', ensureAudio, true);
    document.addEventListener('keydown', ensureAudio, true);

    // ---------- соединения ----------
    function currentVideoTrack() {
        if (VC.screenOn && VC.screenStream) return VC.screenStream.getVideoTracks()[0];
        if (VC.camOn && VC.camStream) return VC.camStream.getVideoTracks()[0];
        return null;
    }
    function pushVideoTrack() {
        const tr = currentVideoTrack();
        Object.values(VC.senders).forEach(s => { try { s.replaceTrack(tr); } catch (e) {} });
    }
    function peerOk(uid) {
        const pc = VC.pcs[uid];
        return pc && (pc.connectionState === 'connected' || pc.connectionState === 'completed');
    }
    function createPC(uid) {
        if (VC.pcs[uid]) return VC.pcs[uid];
        const pc = new RTCPeerConnection(ICE);
        VC.pcs[uid] = pc;
        if (VC.local) VC.local.getTracks().forEach(t => pc.addTrack(t, VC.local));
        VC.senders[uid] = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
        pc.onicecandidate = ev => { if (ev.candidate) bc({ type: 'vc_ice', candidate: ev.candidate }, uid); };
        pc.ontrack = ev => {
            if (!VC.remote[uid]) {
                VC.remote[uid] = new MediaStream();
                const a = document.createElement('audio');
                a.autoplay = true; a.playsInline = true; a.id = 'vc-audio-' + uid;
                a.srcObject = VC.remote[uid];
                a.volume = VC.vol; a.muted = VC.deafened;
                document.body.appendChild(a);
                const p = a.play(); if (p && p.catch) p.catch(() => {});
            }
            VC.remote[uid].addTrack(ev.track);
            ensureAudio();
            renderTiles();
        };
        pc.onconnectionstatechange = () => {
            const s = pc.connectionState;
            if (VC.roster[uid]) {
                VC.roster[uid].conn = (s === 'connected' || s === 'completed') ? 'ok' : (s === 'failed' ? 'fail' : 'wait');
                if (s === 'connected' || s === 'completed') {
                    if (!VC.linked[uid]) { VC.linked[uid] = true; VXApp.UI.showToast('🔗 Голос связан: ' + (VC.roster[uid].nick || uid), 'info'); }
                    VC.tries[uid] = 0;
                }
                if (s === 'failed') {
                    VC.linked[uid] = false;
                    try { pc.close(); } catch (e) {}
                    delete VC.pcs[uid]; delete VC.senders[uid];
                    if (iAmOfferer(uid)) ensureLink(uid, true);
                }
            }
            renderTiles();
        };
        pc.oniceconnectionstatechange = () => {
            const s = pc.iceConnectionState;
            if (VC.roster[uid]) VC.roster[uid].conn = (s === 'connected' || s === 'completed') ? 'ok' : (s === 'failed' ? 'fail' : VC.roster[uid].conn || 'wait');
            if (s === 'failed' && !VC.restarts[uid]) {
                VC.restarts[uid] = true;
                try { pc.restartIce(); } catch (e) {}
                setTimeout(() => { VC.restarts[uid] = false; }, 5000);
            }
            renderTiles();
        };
        return pc;
    }
    // ЕДИНСТВЕННЫЙ дозвонщик на пару: uid меньше моего -> я офферю, ретраи до 8 раз
    async function ensureLink(uid, force) {
        if (!VC.room || uid === myUid() || !iAmOfferer(uid)) return;
        if (!VC.roster[uid]) return;
        if (peerOk(uid)) return;
        if (!force && VC.pcs[uid] && VC.pcs[uid].connectionState === 'connecting' && (VC.tries[uid] || 0) < 2) return;
        if ((VC.tries[uid] || 0) >= 8) return;
        VC.tries[uid] = (VC.tries[uid] || 0) + 1;
        try {
            const pc = createPC(uid);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            bc({ type: 'vc_offer', sdp: pc.localDescription }, uid);
        } catch (e) {}
    }
    function startLinker() {
        stopLinker();
        linkIV = setInterval(() => {
            if (!VC.room) return;
            Object.keys(VC.roster).forEach(uid => { if (uid !== myUid() && iAmOfferer(uid) && !peerOk(uid)) ensureLink(uid); });
        }, 5000);
    }
    function stopLinker() { clearInterval(linkIV); linkIV = null; }
    function removePeer(uid) {
        if (VC.pcs[uid]) { try { VC.pcs[uid].close(); } catch (e) {} delete VC.pcs[uid]; delete VC.senders[uid]; }
        if (VC.remote[uid]) { delete VC.remote[uid]; const a = document.getElementById('vc-audio-' + uid); if (a) a.remove(); }
        delete VC.roster[uid]; delete VC.linked[uid]; delete VC.tries[uid];
        if (VC.room && PRES[VC.room]) delete PRES[VC.room][uid];
        renderTiles();
    }
    function join(room, openStage) {
        if (!room) return;
        if (VC.room === room) { if (openStage) openVC(); return; }
        if (VC.room) leave(true);
        navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(stream => {
            VC.local = stream; VC.room = room;
            VC.micOn = true; VC.camOn = false; VC.screenOn = false;
            VC.roster = {}; VC.linked = {}; VC.tries = {};
            VC.roster[myUid()] = { nick: VXState.user.nickname, mic: true, cam: false, screen: false };
            if (!PRES[room]) PRES[room] = {};
            PRES[room][myUid()] = { nick: VXState.user.nickname, mic: true, last: Date.now() };
            openSet.add(room);
            renderStageOrList();
            bc({ type: 'vc_join', nick: VXState.user.nickname });
            bc({ type: 'vc_roster_req', nick: VXState.user.nickname });
            bc({ type: 'vc_ping', nick: VXState.user.nickname, mic: true });
            startPing(); startLinker();
            renderDock(); decorate();
            if (openStage) openVC();
            VXApp.UI.showToast('🔊 Голосовой подканал: ' + room, 'info');
            setTimeout(() => {
                if (!VC.room || VC.room !== room) return;
                const stuck = Object.keys(VC.roster).filter(u => u !== myUid() && !peerOk(u));
                if (stuck.length) VXApp.UI.showToast('⚠ P2P до ' + stuck.length + ' узла(ов) не пробился: оба за NAT. Дозвон продолжится сам (TURN-резерв включён).', 'warn');
            }, 12000);
        }).catch(e => VXApp.UI.showToast('Нет доступа к микрофону: ' + e.message, 'error'));
    }
    function leave(silent) {
        if (!VC.room) return;
        const room = VC.room;
        if (!silent) { bc({ type: 'vc_leave' }); bc({ type: 'vc_bye' }); }
        Object.keys(VC.pcs).forEach(uid => removePeer(uid));
        if (VC.local) VC.local.getTracks().forEach(t => t.stop());
        if (VC.camStream) VC.camStream.getTracks().forEach(t => t.stop());
        if (VC.screenStream) VC.screenStream.getTracks().forEach(t => t.stop());
        VC.local = VC.camStream = VC.screenStream = null;
        if (PRES[room]) delete PRES[room][myUid()];
        VC.room = null; VC.roster = {}; VC.linked = {}; VC.tries = {};
        stopPing(); stopLinker();
        renderStageOrList(); renderDock(); decorate();
    }
    function startPing() {
        stopPing();
        pingIV = setInterval(() => { if (VC.room) bc({ type: 'vc_ping', nick: VXState.user.nickname, mic: VC.micOn }); }, 8000);
    }
    function stopPing() { clearInterval(pingIV); pingIV = null; }

    // ---------- сигнализация ----------
    function learnPeer(d) {
        if (!VC.room || d.vc !== VC.room || d.from === myUid()) return;
        if (!VC.roster[d.from]) VC.roster[d.from] = { nick: d.nick || d.from, mic: true, cam: false, screen: false };
        if (d.nick) VC.roster[d.from].nick = d.nick;
        if (!PRES[d.vc]) PRES[d.vc] = {};
        PRES[d.vc][d.from] = { nick: d.nick || d.from, mic: d.mic !== false, last: Date.now() };
        ensureLink(d.from);
        renderTiles(); decorate(); renderDock();
    }
    async function onOffer(d) {
        if (d.to !== myUid() && d.targetUid !== myUid()) return;
        if (!VC.room || d.vc !== VC.room) return;
        let pc = VC.pcs[d.from];
        if (!pc) pc = createPC(d.from);
        if (pc.signalingState !== 'stable') { try { await pc.setLocalDescription({ type: 'rollback' }); } catch (e) {} }
        try {
            await pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            bc({ type: 'vc_answer', sdp: pc.localDescription }, d.from);
        } catch (e) {}
    }
    async function onAnswer(d) {
        if (d.to !== myUid() && d.targetUid !== myUid()) return;
        const pc = VC.pcs[d.from];
        if (!pc || pc.signalingState === 'stable') return;
        try { await pc.setRemoteDescription(new RTCSessionDescription(d.sdp)); } catch (e) {}
    }
    async function onIce(d) {
        if ((d.to !== myUid() && d.targetUid !== myUid()) || !VC.pcs[d.from]) return;
        try { await VC.pcs[d.from].addIceCandidate(new RTCIceCandidate(d.candidate)); } catch (e) {}
    }
    function onState(d) {
        learnPeer(d);
        if (VC.roster[d.from]) { VC.roster[d.from].mic = d.mic; VC.roster[d.from].cam = d.cam; VC.roster[d.from].screen = d.screen; }
        renderTiles(); decorate(); renderDock();
    }
    function onWs(e) {
        let d; try { d = JSON.parse(e.data); } catch (err) { return; }
        if (!d || !d.type || d.type.indexOf('vc_') !== 0) return;
        if (d.from === myUid()) return;
        if (d.type === 'vc_ping' && d.vc) {
            if (!PRES[d.vc]) PRES[d.vc] = {};
            PRES[d.vc][d.from] = { nick: d.nick || d.from, mic: d.mic !== false, last: Date.now() };
            if (VC.room && d.vc === VC.room) learnPeer(d);
            decorate(); renderDock();
            if (modal && modal.classList.contains('active') && !VC.room) renderStageOrList();
            return;
        }
        if (d.type === 'vc_bye' && d.vc) {
            if (PRES[d.vc]) delete PRES[d.vc][d.from];
            if (VC.room && d.vc === VC.room) removePeer(d.from);
            decorate(); renderDock();
            if (modal && modal.classList.contains('active') && !VC.room) renderStageOrList();
            return;
        }
        if (!VC.room || d.vc !== VC.room) return;
        if (d.type === 'vc_join') { learnPeer(d); bc({ type: 'vc_state', nick: VXState.user.nickname, mic: VC.micOn, cam: VC.camOn, screen: VC.screenOn }); }
        else if (d.type === 'vc_offer') onOffer(d);
        else if (d.type === 'vc_answer') onAnswer(d);
        else if (d.type === 'vc_ice') onIce(d);
        else if (d.type === 'vc_leave') { removePeer(d.from); decorate(); renderDock(); }
        else if (d.type === 'vc_state') onState(d);
        else if (d.type === 'vc_roster_req') { bc({ type: 'vc_state', nick: VXState.user.nickname, mic: VC.micOn, cam: VC.camOn, screen: VC.screenOn }); learnPeer(d); }
    }
  
const origConnect = VXNetwork.prototype.connect;
VXNetwork.prototype.connect = function (url) {
    const r = origConnect.call(this, url);
    const hook = () => {
        const s = VXState.network && VXState.network.socket;
        if (!s) { setTimeout(hook, 100); return; }
        if (s.dataset.vcHook5) return;
        s.dataset.vcHook5 = '1';
        s.addEventListener('message', onWs);
        s.addEventListener('open', () => {
            if (VC.room) setTimeout(() => {
                bc({ type: 'vc_join', nick: VXState.user.nickname });
                bc({ type: 'vc_roster_req', nick: VXState.user.nickname });
                bc({ type: 'vc_ping', nick: VXState.user.nickname, mic: VC.micOn });
            }, 2200);
        });
    };
    hook();
    return r;
};
    window.addEventListener('beforeunload', () => { if (VC.room) bc({ type: 'vc_bye' }); });

    // ---------- управление ----------
    function setMic(on) {
        VC.micOn = on;
        if (VC.local) VC.local.getAudioTracks().forEach(t => t.enabled = on);
        if (VC.room) {
            bc({ type: 'vc_state', nick: VXState.user.nickname, mic: on, cam: VC.camOn, screen: VC.screenOn });
            if (PRES[VC.room] && PRES[VC.room][myUid()]) PRES[VC.room][myUid()].mic = on;
        }
        renderTiles(); syncControls(); renderDock(); decorate();
    }
    async function setCam(on) {
        if (on && !VC.camStream) {
            try { VC.camStream = await navigator.mediaDevices.getUserMedia({ video: true }); } catch (e) { VXApp.UI.showToast('Нет доступа к камере', 'error'); return; }
        }
        if (VC.camStream) VC.camStream.getVideoTracks().forEach(t => t.enabled = on);
        VC.camOn = on;
        pushVideoTrack();
        bc({ type: 'vc_state', nick: VXState.user.nickname, mic: VC.micOn, cam: on, screen: VC.screenOn });
        renderTiles(); syncControls();
    }
    async function setScreen(on) {
        if (on) {
            try {
                VC.screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
                VC.screenStream.getVideoTracks()[0].onended = () => setScreen(false);
            } catch (e) { return; }
            VC.screenOn = true;
        } else {
            if (VC.screenStream) VC.screenStream.getTracks().forEach(t => t.stop());
            VC.screenStream = null; VC.screenOn = false;
        }
        pushVideoTrack();
        bc({ type: 'vc_state', nick: VXState.user.nickname, mic: VC.micOn, cam: VC.camOn, screen: VC.screenOn });
        renderTiles(); syncControls();
    }
    function setDeafened(v) {
        VC.deafened = v;
        localStorage.setItem(LS_DEAF, v ? '1' : '0');
        ensureAudio(); syncControls(); renderDock();
    }
    function setVol(v) {
        VC.vol = Math.max(0, Math.min(1, v));
        localStorage.setItem(LS_VOL, String(VC.vol));
        ensureAudio(); syncControls();
    }

    // ---------- подканал: строка ПОСЛЕ строки канала ----------
    function decorate() {
        const chans = VXState.ui.channels || [];
        const byName = {};
        chans.forEach(c => { byName[c.name] = c; });
        const active = VXState.ui.activeChannelId;
        document.querySelectorAll('.channel-wrapper').forEach(w => {
            const nm = w.querySelector('.ch-name');
            if (!nm) return;
            const ch = byName[nm.textContent];
            if (!ch || ch.isPrivate || String(ch.id).indexOf('private_') === 0) { w.classList.remove('vcv-host', 'vcv-open'); return; }
            w.classList.add('vcv-host');
            w.style.display = 'block';
            w.style.width = '100%';
            if (ch.id === active) openSet.add(ch.id);
            if (!nm.querySelector('.vcv-caret')) {
                const c = document.createElement('span');
                c.className = 'vcv-caret'; c.textContent = '▸';
                nm.appendChild(c);
            }
            let sub = document.querySelector('.vcv-sub[data-ch="' + ch.id + '"]');
            if (!sub) {
                sub = document.createElement('div');
                sub.className = 'vcv-sub';
                sub.dataset.ch = ch.id;
                sub.innerHTML = '<span class="ic">🔊</span><span class="lb">голосовой</span><span class="avs"></span><span class="ct">0</span><button class="jn">войти</button>';
                sub.addEventListener('click', e => {
                    e.stopPropagation(); e.preventDefault();
                    if (VC.room === ch.id) { if (e.target.classList.contains('jn')) leave(false); else openVC(); return; }
                    join(ch.id, true);
                });
            }
            if (sub.previousElementSibling !== w && w.parentNode) w.parentNode.insertBefore(sub, w.nextSibling);
            const room = PRES[ch.id] || {};
            const uids = Object.keys(room);
            sub.classList.toggle('live', uids.length > 0);
            sub.classList.toggle('open', openSet.has(ch.id));
            sub.querySelector('.ct').textContent = uids.length;
            sub.querySelector('.avs').innerHTML = uids.slice(0, 5).map(uid => {
                const av = avatars()[uid];
                const mut = room[uid].mic === false ? 'mut' : '';
                return av ? '<img class="' + mut + '" src="' + av + '" title="' + (room[uid].nick || '') + '">' : '<i class="' + mut + '">' + (room[uid].nick || '?').charAt(0).toUpperCase() + '</i>';
            }).join('');
            const btn = sub.querySelector('.jn');
            const inHere = VC.room === ch.id;
            btn.textContent = inHere ? 'выйти' : 'войти';
            btn.classList.toggle('in', inHere);
            w.classList.toggle('vcv-open', openSet.has(ch.id));
        });
    }
    function scheduleDecorate() { clearTimeout(decoT); decoT = setTimeout(decorate, 40); }
    if (VXInterface && VXInterface.prototype) {
        if (VXInterface.prototype.renderChannels) {
            const origRender = VXInterface.prototype.renderChannels;
            VXInterface.prototype.renderChannels = function () { const r = origRender.call(this); scheduleDecorate(); return r; };
        }
        if (VXInterface.prototype.switchChannel) {
            const origSwitch = VXInterface.prototype.switchChannel;
            VXInterface.prototype.switchChannel = function (id) { const r = origSwitch.apply(this, arguments); openSet.add(id); scheduleDecorate(); return r; };
        }
    }
    document.addEventListener('click', e => {
        const item = e.target.closest('.channel-item');
        if (!item) return;
        const w = item.closest('.channel-wrapper');
        const nm = w && w.querySelector('.ch-name');
        if (!nm) return;
        const ch = (VXState.ui.channels || []).find(c => c.name === nm.textContent);
        if (!ch || ch.isPrivate) return;
        if (openSet.has(ch.id) && ch.id !== VXState.ui.activeChannelId) openSet.delete(ch.id); else openSet.add(ch.id);
        scheduleDecorate();
    }, true);
    const mo = new MutationObserver(scheduleDecorate);
    const watch = () => {
        const c = document.getElementById('channel-list-container');
        if (c) { mo.observe(c, { childList: true, subtree: true }); return true; }
        return false;
    };
    if (!watch()) setTimeout(watch, 1000);
    setInterval(decorate, 4000);
    pruneIV = setInterval(() => {
        let changed = false;
        Object.keys(PRES).forEach(r => {
            Object.keys(PRES[r]).forEach(uid => {
                if (uid !== myUid() && Date.now() - PRES[r][uid].last > 25000) { delete PRES[r][uid]; changed = true; }
            });
        });
        if (changed) { decorate(); renderDock(); if (modal && modal.classList.contains('active') && !VC.room) renderStageOrList(); }
    }, 8000);

    // ---------- док ----------
    function renderDock() {
        let d = document.getElementById('vcv-dock');
        if (!VC.room) { if (d) d.remove(); return; }
        if (!d) { d = document.createElement('div'); d.id = 'vcv-dock'; document.body.appendChild(d); }
        const room = PRES[VC.room] || {};
        const uids = Object.keys(room);
        d.innerHTML = '<div class="st"><b>🔊 ' + VC.room + '</b><span>' + uids.length + ' в голосе · ' + (VC.micOn ? 'микрофон вкл' : 'микрофон выкл') + '</span></div>' +
            '<div class="avs">' + uids.map(uid => {
                const av = avatars()[uid];
                return '<span class="a' + (room[uid].mic === false ? ' mut' : '') + '" title="' + (room[uid].nick || '') + '">' + (av ? '<img src="' + av + '">' : (room[uid].nick || '?').charAt(0).toUpperCase()) + '</span>';
            }).join('') + '</div>' +
            '<button id="vcv-d-mic" class="' + (VC.micOn ? '' : 'off') + '" title="микрофон">' + (VC.micOn ? '🎙' : '🔇') + '</button>' +
            '<button id="vcv-d-deaf" class="' + (VC.deafened ? 'off' : '') + '" title="звук">' + (VC.deafened ? '🔕' : '🔊') + '</button>' +
            '<button id="vcv-d-stage" title="открыть сцену">🖥</button>' +
            '<button id="vcv-d-leave" class="leave" title="выйти">⏻</button>';
        d.querySelector('#vcv-d-mic').onclick = () => setMic(!VC.micOn);
        d.querySelector('#vcv-d-deaf').onclick = () => setDeafened(!VC.deafened);
        d.querySelector('#vcv-d-stage').onclick = openVC;
        d.querySelector('#vcv-d-leave').onclick = () => leave(false);
    }

    // ---------- сцена / список комнат ----------
    function build() {
        modal = document.createElement('div');
        modal.className = 'overlay'; modal.id = 'vc-modal';
        modal.innerHTML = '<div class="modal" style="max-width:520px;height:80vh;">' +
            '<header class="modal-header"><h2 class="modal-title" id="vc-title">ГОЛОСОВЫЕ КАНАЛЫ</h2><button class="btn-close" id="vc-close">✕</button></header>' +
            '<div class="modal-body" id="vc-body"></div></div>';
        document.body.appendChild(modal);
        document.getElementById('vc-close').onclick = () => modal.classList.remove('active');
    }
    function renderStageOrList() {
        if (!modal) return;
        const body = document.getElementById('vc-body');
        const title = document.getElementById('vc-title');
        if (!VC.room) {
            title.innerText = 'ГОЛОСОВЫЕ КАНАЛЫ';
            body.innerHTML = '<div style="font-size:11px;color:var(--vx-primary,#00ff41);opacity:.6;padding:6px 2px 10px;font-family:var(--font-mono);">Голос живёт подканалами: под каждым каналом слева строка «🔊 голосовой». Здесь — живые комнаты сети и запасные лаунжи.</div>';
            const rooms = {};
            DEFAULT_ROOMS.forEach(r => { rooms[r] = true; });
            Object.keys(PRES).forEach(r => { if (roomCount(r) > 0) rooms[r] = true; });
            Object.keys(rooms).forEach(r => {
                const row = document.createElement('div');
                row.className = 'vc-room';
                row.innerHTML = '<div class="vc-rname">🔊 ' + r + '</div><span class="vc-rcount">' + roomCount(r) + ' в голосе</span>';
                const b = document.createElement('button');
                b.className = 'btn-modal btn-submit'; b.innerText = 'Войти';
                b.onclick = () => join(r, true);
                row.appendChild(b);
                body.appendChild(row);
            });
            return;
        }
        title.innerText = 'ГОЛОС: ' + VC.room;
        body.innerHTML = '<div class="vc-grid" id="vc-grid"></div>' +
            '<div class="vc-controls">' +
            '<button class="vc-btn on" id="vc-mic" title="Микрофон"><svg class="icon" viewBox="0 0 24 24"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg></button>' +
            '<button class="vc-btn" id="vc-cam" title="Камера (по умолчанию выкл)"><svg class="icon" viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg></button>' +
            '<button class="vc-btn" id="vc-screen" title="Демонстрация экрана"><svg class="icon" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg></button>' +
            '<button class="vc-btn" id="vc-deaf" title="Заглушить всех"><svg class="icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg></button>' +
            '<div class="vc-volwrap"><input type="range" id="vc-vol" min="0" max="1" step="0.05" title="Громкость собеседников"><span id="vc-volv">100%</span></div>' +
            '<button class="vc-btn" id="vc-min" title="Свернуть в док (голос остаётся)"><svg class="icon" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></button>' +
            '<button class="vc-btn danger" id="vc-leave" title="Выйти из голоса"><svg class="icon" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button>' +
            '</div>';
        document.getElementById('vc-mic').onclick = () => setMic(!VC.micOn);
        document.getElementById('vc-cam').onclick = () => setCam(!VC.camOn);
        document.getElementById('vc-screen').onclick = () => setScreen(!VC.screenOn);
        document.getElementById('vc-deaf').onclick = () => setDeafened(!VC.deafened);
        document.getElementById('vc-vol').oninput = e => setVol(parseFloat(e.target.value));
        document.getElementById('vc-min').onclick = () => modal.classList.remove('active');
        document.getElementById('vc-leave').onclick = () => leave(false);
        renderTiles(); syncControls();
    }
    function syncControls() {
        const m = document.getElementById('vc-mic'), c = document.getElementById('vc-cam'), s = document.getElementById('vc-screen'), d = document.getElementById('vc-deaf'), v = document.getElementById('vc-vol'), vv = document.getElementById('vc-volv');
        if (!m) return;
        m.classList.toggle('on', VC.micOn);
        m.classList.toggle('off', !VC.micOn);
        c.classList.toggle('on', VC.camOn);
        s.classList.toggle('on', VC.screenOn);
        d.classList.toggle('off', VC.deafened);
        d.classList.toggle('on', !VC.deafened);
        if (v) v.value = VC.vol;
        if (vv) vv.textContent = Math.round(VC.vol * 100) + '%';
    }
    function renderTiles() {
        const grid = document.getElementById('vc-grid');
        if (!grid) return;
        grid.innerHTML = '';
        Object.keys(VC.roster).forEach(uid => {
            const r = VC.roster[uid];
            const tile = document.createElement('div');
            tile.className = 'vc-tile';
            const showVideo = uid === myUid() ? (VC.camOn || VC.screenOn) : (r.cam || r.screen);
            if (showVideo) {
                let vid = document.getElementById('vc-vid-' + uid);
                if (!vid) { vid = document.createElement('video'); vid.id = 'vc-vid-' + uid; vid.autoplay = true; vid.playsInline = true; vid.muted = (uid === myUid()); }
                if (uid === myUid()) vid.srcObject = (VC.screenOn && VC.screenStream) ? VC.screenStream : VC.camStream;
                else if (VC.remote[uid]) vid.srcObject = VC.remote[uid];
                tile.appendChild(vid);
                const p = vid.play(); if (p && p.catch) p.catch(() => {});
            } else {
                const ph = document.createElement('div');
                ph.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:26px;color:var(--vx-primary,#555);opacity:.5;';
                ph.textContent = (r.nick || '?').charAt(0).toUpperCase();
                tile.appendChild(ph);
            }
            const badges = document.createElement('div'); badges.className = 'vc-badges';
            if (!r.mic) badges.innerHTML += '<span class="vc-flag">MIC OFF</span>';
            if (r.screen) badges.innerHTML += '<span class="vc-flag ok">SCREEN</span>';
            if (uid !== myUid() && r.conn === 'wait') badges.innerHTML += '<span class="vc-flag">LINK...</span>';
            if (uid !== myUid() && r.conn === 'fail') badges.innerHTML += '<span class="vc-flag">NO LINK</span>';
            if (uid !== myUid() && r.conn === 'ok') badges.innerHTML += '<span class="vc-flag ok">LIVE</span>';
            const nick = document.createElement('div'); nick.className = 'vc-nick';
            nick.textContent = r.nick + (uid === myUid() ? ' (ты)' : '');
            tile.appendChild(badges); tile.appendChild(nick);
            grid.appendChild(tile);
        });
    }
    function openVC() {
        if (!modal) build();
        modal.classList.add('active');
        renderStageOrList();
    }

    const legacy = document.getElementById('btn-voice-channels');
    if (legacy) legacy.remove();

    setTimeout(decorate, 1200);
    window.VXVoice = {
        join: r => join(r || chan(), true),
        leave: () => leave(false),
        open: openVC,
        setMuted: v => setMic(!v),
        setDeafened: setDeafened,
        state: () => VC.room
    };
    (window.VXCmd ? window.VXCmd.register : (window.__vxPendingCmds = window.__vxPendingCmds || []).push.bind(window.__vxPendingCmds))({
        name: 'voice', args: '[join|leave|mute]', group: 'ГОЛОС', desc: 'Войти/выйти из голосового подканала текущего канала или переключить микрофон',
        run: a => {
            const q = (a || '').trim().toLowerCase();
            if (q === 'leave') leave(false);
            else if (q === 'mute') setMic(!VC.micOn);
            else join(chan(), true);
        }
    });
})();
