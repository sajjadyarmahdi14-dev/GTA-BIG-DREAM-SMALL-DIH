// Tiny zero-dependency WebSocket room relay for Jelly City Co-op (LAN / Wi-Fi / VPS).
// Run: node server/coop-relay.mjs [port]
// Connect in-game via Pause Menu -> Play with Friends (ws://<HOST_IP>:8787)

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.argv[2] || process.env.PORT || 8787);
const rooms = new Map(); // room -> Map<peerId, { socket, state }>
let nextId = 1;

function encodeTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendJson(socket, obj) {
  if (socket.destroyed) return;
  try {
    socket.write(encodeTextFrame(JSON.stringify(obj)));
  } catch {
    // Ignore dead sockets
  }
}

function broadcast(roomName, senderId, obj) {
  const room = rooms.get(roomName);
  if (!room) return;
  const frame = encodeTextFrame(JSON.stringify(obj));
  for (const [id, peer] of room.entries()) {
    if (id === senderId || peer.socket.destroyed) continue;
    try {
      peer.socket.write(frame);
    } catch {
      // Ignore dead sockets
    }
  }
}

const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      ok: true,
      service: 'jelly-city-coop-relay',
      rooms: rooms.size,
    }),
  );
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'),
  );

  const peerId = `p${nextId++}`;
  let currentRoom = null;
  let buffer = Buffer.alloc(0);

  const cleanup = () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (room) {
      room.delete(peerId);
      broadcast(currentRoom, peerId, { type: 'peer_leave', peerId });
      if (room.size === 0) rooms.delete(currentRoom);
    }
    currentRoom = null;
  };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f;
      if (opcode === 0x08) {
        cleanup();
        socket.end();
        return;
      }
      const masked = (buffer[1] & 0x80) !== 0;
      let payloadLen = buffer[1] & 0x7f;
      let offset = 2;
      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskOffset = offset;
      if (masked) offset += 4;
      if (buffer.length < offset + payloadLen) return;

      const payload = buffer.subarray(offset, offset + payloadLen);
      if (masked) {
        const mask = buffer.subarray(maskOffset, maskOffset + 4);
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= mask[i % 4];
        }
      }
      buffer = buffer.subarray(offset + payloadLen);

      if (opcode !== 0x01) continue;
      let msg;
      try {
        msg = JSON.parse(payload.toString('utf8'));
      } catch {
        continue;
      }

      if (msg.type === 'join') {
        cleanup();
        currentRoom = String(msg.room || 'jelly-1').slice(0, 32);
        if (!rooms.has(currentRoom)) rooms.set(currentRoom, new Map());
        const room = rooms.get(currentRoom);
        const existingPeers = [];
        for (const peer of room.values()) {
          if (peer.state) existingPeers.push(peer.state);
        }
        const initialState = {
          id: peerId,
          name: String(msg.name || 'Player').slice(0, 24),
          color: Number(msg.color) || 0x45d2ff,
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          anim: 'IDLE',
          hp: 100,
          inVehicle: false,
        };
        room.set(peerId, { socket, state: initialState });
        sendJson(socket, {
          type: 'welcome',
          peerId,
          room: currentRoom,
          peers: existingPeers,
        });
      } else if (msg.type === 'state' && currentRoom) {
        const room = rooms.get(currentRoom);
        const peer = room?.get(peerId);
        if (peer && msg.state) {
          peer.state = { ...msg.state, id: peerId };
          broadcast(currentRoom, peerId, {
            type: 'state',
            room: currentRoom,
            state: peer.state,
          });
        }
      } else if (msg.type === 'spell_cast' && currentRoom) {
        broadcast(currentRoom, peerId, {
          ...msg,
          peerId,
          room: currentRoom,
        });
      } else if (msg.type === 'chat' && currentRoom) {
        broadcast(currentRoom, peerId, {
          ...msg,
          peerId,
          room: currentRoom,
          ts: Date.now(),
        });
      }
    }
  });

  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Jelly City Co-op Relay listening on ws://0.0.0.0:${PORT}`);
});
