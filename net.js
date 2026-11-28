/* net.js — اتصال لاعب بلاعب عن طريق PeerJS (مجاني، من غير تسجيل) */
const Net = (function () {
  'use strict';
  let peer = null, conn = null;

  function mkCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function cleanup() {
    try { if (conn) conn.close(); } catch (e) {}
    try { if (peer) peer.destroy(); } catch (e) {}
    conn = null; peer = null;
  }

  function host(code, cb) {
    cleanup();
    try { peer = new Peer('ludo-lolo-' + code); } catch (e) { cb.onError(e); return; }
    peer.on('open', function () { cb.onOpen(code); });
    peer.on('connection', function (c) {
      conn = c;
      c.on('open', function () { cb.onConnect(); });
      c.on('data', cb.onData);
      c.on('close', function () { cb.onClose(); });
      c.on('error', function (e) { cb.onError(e); });
    });
    peer.on('error', function (e) { cb.onError(e); });
  }

  function join(code, cb) {
    cleanup();
    try { peer = new Peer(); } catch (e) { cb.onError(e); return; }
    peer.on('open', function () {
      conn = peer.connect('ludo-lolo-' + code, { reliable: true });
      conn.on('open', function () { cb.onOpen(); });
      conn.on('data', cb.onData);
      conn.on('close', function () { cb.onClose(); });
      conn.on('error', function (e) { cb.onError(e); });
    });
    peer.on('error', function (e) { cb.onError(e); });
  }

  function send(obj) {
    if (conn && conn.open) { try { conn.send(obj); } catch (e) {} }
  }

  return { mkCode, host, join, send, destroy: cleanup };
})();
