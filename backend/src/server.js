const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "*";

const app = express();
app.use(cors({ origin: FRONTEND_ORIGIN === "*" ? true : FRONTEND_ORIGIN }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: FRONTEND_ORIGIN,
    methods: ["GET", "POST"],
  },
});

const rooms = new Map();

const randomDigit = () => Math.floor(Math.random() * 10);
const generateRoomCode = () => {
  let code = "";
  for (let i = 0; i < 6; i += 1) code += randomDigit();
  return code;
};

const getUniqueRoomCode = () => {
  let code = generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }
  return code;
};

const cleanupRoomIfEmpty = (roomCode) => {
  const peers = rooms.get(roomCode);
  if (!peers || peers.size === 0) {
    rooms.delete(roomCode);
  }
};

io.on("connection", (socket) => {
  socket.on("create-room", (callback) => {
    const roomCode = getUniqueRoomCode();
    rooms.set(roomCode, new Set([socket.id]));
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    callback?.({ ok: true, roomCode });
  });

  socket.on("join-room", ({ roomCode }, callback) => {
    const normalizedCode = String(roomCode ?? "").trim();
    if (!/^\d{6}$/.test(normalizedCode) || !rooms.has(normalizedCode)) {
      callback?.({ ok: false, error: "Room not found" });
      return;
    }

    const peers = rooms.get(normalizedCode);
    if (peers.size >= 2) {
      callback?.({ ok: false, error: "Room full" });
      return;
    }

    peers.add(socket.id);
    socket.join(normalizedCode);
    socket.data.roomCode = normalizedCode;

    const peerIds = Array.from(peers).filter((id) => id !== socket.id);
    callback?.({ ok: true, roomCode: normalizedCode, peerId: peerIds[0] });

    socket.to(normalizedCode).emit("peer-joined", { peerId: socket.id });
  });

  socket.on("offer", ({ roomCode, offer }) => {
    socket.to(roomCode).emit("offer", { offer, from: socket.id });
  });

  socket.on("answer", ({ roomCode, answer }) => {
    socket.to(roomCode).emit("answer", { answer, from: socket.id });
  });

  socket.on("ice-candidate", ({ roomCode, candidate }) => {
    socket.to(roomCode).emit("ice-candidate", { candidate, from: socket.id });
  });

  socket.on("leave-room", ({ roomCode }) => {
    const normalizedCode = String(roomCode ?? "").trim();
    if (!normalizedCode || !rooms.has(normalizedCode)) return;
    const peers = rooms.get(normalizedCode);
    if (!peers.has(socket.id)) return;

    peers.delete(socket.id);
    socket.leave(normalizedCode);
    socket.data.roomCode = undefined;
    socket.to(normalizedCode).emit("peer-left", { peerId: socket.id });
    cleanupRoomIfEmpty(normalizedCode);
  });

  socket.on("disconnect", () => {
    const { roomCode } = socket.data;
    if (!roomCode || !rooms.has(roomCode)) return;

    const peers = rooms.get(roomCode);
    peers.delete(socket.id);
    socket.to(roomCode).emit("peer-left", { peerId: socket.id });
    cleanupRoomIfEmpty(roomCode);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Signaling server running on port ${PORT}`);
});
