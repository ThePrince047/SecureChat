const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// Track users per room: room -> Set of { socketId, username }
const roomUsers = new Map();

function broadcastPresence(room) {
  const users = roomUsers.get(room);
  const count = users ? users.size : 0;
  io.to(room).emit("room_presence", { count });
}

function removeUserFromAllRooms(socketId) {
  for (const [room, users] of roomUsers.entries()) {
    for (const user of users) {
      if (user.socketId === socketId) {
        users.delete(user);
        broadcastPresence(room);
        if (users.size === 0) roomUsers.delete(room);
        break;
      }
    }
  }
}

io.on("connection", (socket) => {
  console.log(`User Connected: ${socket.id}`);

  socket.on("join_room", (data) => {
    // data can be a string (room) or { room, username }
    const room = typeof data === "string" ? data : data.room;
    const username = typeof data === "string" ? socket.id : data.username;

    socket.join(room);
    socket._currentRoom = room;
    socket._username = username;

    if (!roomUsers.has(room)) roomUsers.set(room, new Set());
    roomUsers.get(room).add({ socketId: socket.id, username });

    broadcastPresence(room);
    console.log(`User with ID: ${socket.id} (${username}) joined room: ${room}`);
  });

  socket.on("leave_room", (room) => {
    socket.leave(room);
    removeUserFromAllRooms(socket.id);
  });

  socket.on("send_message", (data) => {
    socket.to(data.room).emit("receive_message", data);
  });

  // Typing indicators
  socket.on("typing_start", (data) => {
    socket.to(data.room).emit("user_typing", { username: data.username });
  });

  socket.on("typing_stop", (data) => {
    socket.to(data.room).emit("user_stopped_typing", { username: data.username });
  });

  // WebRTC Signaling
  socket.on("call_user", (data) => {
    socket.to(data.room).emit("call_user", data);
  });

  socket.on("answer_call", (data) => {
    socket.to(data.room).emit("answer_call", data);
  });

  socket.on("ice_candidate", (data) => {
    socket.to(data.room).emit("ice_candidate", data);
  });

  socket.on("end_call", (data) => {
    socket.to(data.room).emit("end_call", data);
  });

  socket.on("disconnect", () => {
    console.log("User Disconnected", socket.id);
    removeUserFromAllRooms(socket.id);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
