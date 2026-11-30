
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"]
});

app.get("/", (req, res) => {
  res.send("Minecraft Dünyam Online sunucusu çalışıyor!");
});

app.get("/health", (req, res) => {
  res.json({ online: true, service: "Minecraft Dünyam Online" });
});

const rooms = new Map();

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function safeName(value) {
  return String(value || "Oyuncu").trim().slice(0, 16) || "Oyuncu";
}

io.on("connection", (socket) => {
  let currentRoom = null;
  let playerName = "Oyuncu";

  function leaveCurrentRoom() {
    if (!currentRoom) return;

    const room = currentRoom;
    const players = rooms.get(room);

    if (players) {
      players.delete(socket.id);

      if (players.size === 0) {
        rooms.delete(room);
      }
    }

    socket.to(room).emit("playerLeft", {
      id: socket.id
    });

    socket.leave(room);
    currentRoom = null;
  }

  socket.on("joinRoom", (data = {}) => {
    const room = String(
      data.room || data.roomCode || ""
    )
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 20);

    if (!room) {
      socket.emit("roomError", {
        message: "Oda kodu geçersiz."
      });
      return;
    }

    leaveCurrentRoom();

    playerName = safeName(data.name || data.playerName);

    currentRoom = room;
    socket.join(room);

    if (!rooms.has(room)) {
      rooms.set(room, new Map());
    }

    const players = rooms.get(room);

    const player = {
      id: socket.id,
      name: playerName,
      x: safeNumber(data.x),
      z: safeNumber(data.z, safeNumber(data.y))
    };

    players.set(socket.id, player);

    const otherPlayers = Array.from(players.values())
      .filter(p => p.id !== socket.id);

    socket.emit("joined", {
      room: room,
      id: socket.id,
      players: otherPlayers
    });

    socket.to(room).emit("playerJoined", {
      id: socket.id,
      name: playerName,
      x: player.x,
      z: player.z
    });
  });

  socket.on("playerMove", (data = {}) => {
    if (!currentRoom) return;

    const players = rooms.get(currentRoom);
    if (!players) return;

    const player = players.get(socket.id);
    if (!player) return;

    player.x = safeNumber(data.x, player.x);
    player.z = safeNumber(data.z, safeNumber(data.y, player.z));

    socket.to(currentRoom).emit("playerMoved", {
      id: socket.id,
      name: player.name,
      x: player.x,
      z: player.z
    });
  });

  socket.on("leaveRoom", () => {
    leaveCurrentRoom();
  });

  socket.on("disconnect", () => {
    leaveCurrentRoom();
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Minecraft Dünyam Online sunucusu çalışıyor: " + PORT);
});
    
