
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.get("/", (req, res) => {
  res.send("Minecraft Dünyam Online sunucusu çalışıyor!");
});

const rooms = new Map();

io.on("connection", (socket) => {
  let currentRoom = null;
  let playerName = "Oyuncu";

  socket.on("joinRoom", (data = {}) => {
    const room = String(data.room || data.roomCode || "genel");
    playerName = String(data.name || data.playerName || "Oyuncu");

    if (currentRoom) {
      socket.leave(currentRoom);
    }

    currentRoom = room;
    socket.join(room);

    if (!rooms.has(room)) {
      rooms.set(room, new Map());
    }

    const players = rooms.get(room);

    players.set(socket.id, {
      id: socket.id,
      name: playerName,
      x: data.x || 0,
      y: data.y || 0
    });

    socket.emit("joined", {
      room,
      id: socket.id,
      players: Array.from(players.values())
    });

    socket.to(room).emit("playerJoined", {
      id: socket.id,
      name: playerName,
      x: data.x || 0,
      y: data.y || 0
    });
  });

  socket.on("playerMove", (data = {}) => {
    if (!currentRoom || !rooms.has(currentRoom)) return;

    const players = rooms.get(currentRoom);
    const player = players.get(socket.id);

    if (!player) return;

    player.x = Number(data.x) || 0;
    player.y = Number(data.y) || 0;

    socket.to(currentRoom).emit("playerMoved", {
      id: socket.id,
      x: player.x,
      y: player.y
    });
  });

  socket.on("leaveRoom", () => {
    leaveCurrentRoom();
  });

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

  socket.on("disconnect", () => {
    leaveCurrentRoom();
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Sunucu çalışıyor: " + PORT);
});
