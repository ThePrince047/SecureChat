import { useState } from "react";
import io from "socket.io-client";
import Login from "./components/Login";
import Chat from "./components/Chat";
import { ShieldAlert } from "lucide-react";

// Connect to backend server (uses VITE_SERVER_URL in production, localhost in dev)
const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";
const socket = io.connect(SERVER_URL, {
  transports: ["websocket", "polling"],
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
});

function App() {
  const [username, setUsername] = useState("");
  const [room, setRoom] = useState("");
  const [showChat, setShowChat] = useState(false);

  // Request Notification permission when app loads
  useState(() => {
    if ("Notification" in window) {
      Notification.requestPermission();
    }
  }, []);

  const joinRoom = (e) => {
    e?.preventDefault();
    if (username !== "" && room !== "") {
      // join_room is now emitted by Chat.jsx with { room, username }
      // so server-side presence tracking works correctly.
      setShowChat(true);
    }
  };

  return (
    <div className="fixed inset-0 bg-chat-bg text-white font-sans overflow-hidden">
      {/* Dynamic Background Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/20 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-600/20 rounded-full blur-[120px] pointer-events-none" />

      {/* Absolutely centered main container */}
      <main className="absolute inset-0 flex items-center justify-center p-4 sm:p-8">
        {!showChat ? (
          <div className="w-full max-w-md animate-fade-in flex flex-col justify-center">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-500 to-purple-500 p-[2px] mb-6 shadow-lg shadow-blue-500/30">
                <div className="w-full h-full bg-chat-surface rounded-xl flex items-center justify-center">
                  <ShieldAlert className="w-8 h-8 text-white" />
                </div>
              </div>
              <h1 className="text-4xl font-bold mb-3 tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-400">
                SecureChat
              </h1>
              <p className="text-gray-400 text-sm max-w-[280px] mx-auto">
                Real-time, ephemeral messaging. Messages vanish when you leave.
              </p>
            </div>
            <Login
              username={username}
              setUsername={setUsername}
              room={room}
              setRoom={setRoom}
              joinRoom={joinRoom}
            />
          </div>
        ) : (
          <div className="w-full max-w-4xl h-[90dvh] max-h-[800px] animate-slide-up shadow-2xl rounded-2xl overflow-hidden ring-1 ring-white/10">
            <Chat socket={socket} username={username} room={room} />
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
