// Two players over the internet: a direct browser-to-browser channel (WebRTC, through the PeerJS library
// and its public pairing server). The page itself stays static; no game data is stored anywhere.
const PEER_SCRIPT = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const PREFIX = 'battle-of-castles-';
const ID_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

let loading = null;
function loadPeer() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PEER_SCRIPT;
    script.onload = () => resolve(window.Peer);
    script.onerror = () => { loading = null; reject(new Error('library')); };
    document.head.append(script);
  });
  return loading;
}

export function newRoomId() {
  const values = crypto.getRandomValues(new Uint8Array(10));
  return [...values].map((value) => ID_LETTERS[value % ID_LETTERS.length]).join('');
}

function openPeer(Peer, id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(PREFIX + id) : new Peer();
    peer.once('open', () => resolve(peer));
    peer.once('error', reject);
  });
}

function wire(room, conn, handlers) {
  conn.on('open', () => { room.open = true; handlers.onOpen(); });
  conn.on('data', (message) => handlers.onData(message));
  conn.on('close', () => {
    if (room.conn !== conn) return;
    room.open = false;
    handlers.onClose();
  });
}

function makeRoom(peer, id) {
  return {
    id,
    open: false,
    conn: null,
    send(message) { if (this.conn?.open) this.conn.send(message); },
    close() { peer.destroy(); },
  };
}

/** Opens a room others can join by its id. The newest guest replaces the previous one. */
export async function hostRoom(id, handlers) {
  const peer = await openPeer(await loadPeer(), id);
  const room = makeRoom(peer, id);
  peer.on('connection', (conn) => {
    const previous = room.conn;
    room.conn = conn;
    previous?.close();
    wire(room, conn, handlers);
  });
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  return room;
}

/** Joins a room by its id. `handlers.onError` is called when the room cannot be reached. */
export async function joinRoom(id, handlers) {
  const peer = await openPeer(await loadPeer());
  const room = makeRoom(peer, id);
  peer.on('error', (error) => handlers.onError(error.type));
  room.conn = peer.connect(PREFIX + id, { reliable: true, serialization: 'json' });
  wire(room, room.conn, handlers);
  return room;
}
