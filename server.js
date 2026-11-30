
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

app.use(express.static(__dirname));

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.get("/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "minecraft-dunyam-online-server"
  });
});

const rooms = new Map();

function getNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

io.on("connection", (socket) => {
  let currentRoom = null;
  let playerName = "Oyuncu";

  socket.on("joinRoom", (data = {}) => {
    const room = String(
      data.room || data.roomCode || "genel"
    ).trim().slice(0, 32);

    if (!room) return;

    playerName = String(
      data.name || data.playerName || "Oyuncu"
    ).trim().slice(0, 20) || "Oyuncu";

    if (currentRoom) leaveCurrentRoom();

    currentRoom = room;
    socket.join(room);

    if (!rooms.has(room)) {
      rooms.set(room, new Map());
    }

    const players = rooms.get(room);

    const player = {
      id: socket.id,
      name: playerName,
      x: getNumber(data.x),
      y: getNumber(data.y),
      z: getNumber(data.z),
      yaw: getNumber(data.yaw),
      pitch: getNumber(data.pitch)
    };

    players.set(socket.id, player);

    socket.emit("joined", {
      room,
      id: socket.id,
      players: Array.from(players.values())
    });

    socket.to(room).emit("playerJoined", player);
  });

  socket.on("playerMove", (data = {}) => {
    if (!currentRoom || !rooms.has(currentRoom)) return;

    const players = rooms.get(currentRoom);
    const player = players.get(socket.id);

    if (!player) return;

    player.x = getNumber(data.x, player.x);
    player.y = getNumber(data.y, player.y);
    player.z = getNumber(data.z, player.z);
    player.yaw = getNumber(data.yaw, player.yaw);
    player.pitch = getNumber(data.pitch, player.pitch);

    socket.to(currentRoom).emit("playerMoved", {
      ...player
    });
  });

  socket.on("leaveRoom", leaveCurrentRoom);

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

  socket.on("disconnect", leaveCurrentRoom);
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Sunucu çalışıyor: " + PORT);
});
            
