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

io.on("connection", (socket) => {
  console.log(`User Connected: ${socket.id}`);

  socket.on("join_room", (data) => {
    socket.join(data);
    console.log(`User with ID: ${socket.id} joined room: ${data}`);
  });

  socket.on("send_message", (data) => {
    socket.to(data.room).emit("receive_message", data);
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
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
