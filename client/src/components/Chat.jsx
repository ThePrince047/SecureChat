import { useState, useEffect, useRef } from "react";
import { formatTime, cn } from "../utils";
import { Send, Shield, Zap, Smile, Image as ImageIcon, Video, PhoneIncoming, Phone, PhoneOff } from "lucide-react";
import EmojiPicker from "emoji-picker-react";
import GiphyPicker from "./GiphyPicker";
import VideoCall from "./VideoCall";

const Chat = ({ socket, username, room }) => {
  const [currentMessage, setCurrentMessage] = useState("");
  const [messageList, setMessageList] = useState([]);
  const [showPicker, setShowPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);

  // Call state — 'video' | 'audio' | null
  const [callMode, setCallMode] = useState(null);
  const [isCallInitiator, setIsCallInitiator] = useState(false);
  const [incomingCallData, setIncomingCallData] = useState(null);

  const bottomRef = useRef(null);

  const onEmojiClick = (emojiObject) => {
    setCurrentMessage((prev) => prev + emojiObject.emoji);
  };

  const onGifClick = async (gif, e) => {
    e.preventDefault();
    const messageData = {
      room,
      author: username,
      message: gif.images.fixed_height.url,
      type: "gif",
      time: new Date().toISOString(),
    };
    await socket.emit("send_message", messageData);
    setMessageList((list) => [...list, messageData]);
    setShowGifPicker(false);
  };

  const sendMessage = async (e) => {
    e?.preventDefault();
    if (currentMessage !== "") {
      const messageData = {
        room,
        author: username,
        message: currentMessage,
        time: new Date().toISOString(),
      };
      await socket.emit("send_message", messageData);
      setMessageList((list) => [...list, messageData]);
      setCurrentMessage("");
    }
  };

  useEffect(() => {
    const receiveMessage = (data) => {
      setMessageList((list) => [...list, data]);
      if (document.visibilityState === "hidden" && data.author !== username) {
        if ("Notification" in window && Notification.permission === "granted") {
          const bodyText = data.type === "gif" ? "Sent a GIF" : data.message;
          new Notification(`SecureChat: ${room}`, {
            body: `${data.author}: ${bodyText}`,
            icon: "/vite.svg",
          });
        }
      }
    };

    const handleReconnect = () => socket.emit("join_room", room);

    const handleCallUser = (data) => {
      if (data.from !== username) setIncomingCallData(data);
    };

    const handleEndCall = () => {
      setIncomingCallData(null);
      setCallMode(null);
    };

    socket.on("receive_message", receiveMessage);
    socket.on("connect", handleReconnect);
    socket.on("call_user", handleCallUser);
    socket.on("end_call", handleEndCall);

    return () => {
      socket.off("receive_message", receiveMessage);
      socket.off("connect", handleReconnect);
      socket.off("call_user", handleCallUser);
      socket.off("end_call", handleEndCall);
    };
  }, [socket, room, username]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messageList]);

  const isInCall = callMode !== null;

  return (
    <div className="glass-panel w-full h-full rounded-2xl flex flex-col shadow-2xl border border-white/5 overflow-hidden" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      {/* Header */}
      <div className="min-h-[3.5rem] sm:min-h-[4rem] px-3 sm:px-6 bg-chat-surface/80 border-b border-white/5 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-full bg-gradient-to-tr from-purple-500 to-blue-500 flex items-center justify-center shadow-lg">
            <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-white font-semibold text-sm sm:text-base truncate">
              Room: {room}
            </h2>
            <div className="flex items-center text-xs text-green-400">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 animate-pulse shrink-0" />
              <span className="truncate">Encrypted</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex flex-row items-center space-x-2 text-xs text-gray-400 bg-black/20 px-3 py-1.5 rounded-full">
            <Zap className="w-3 h-3 text-yellow-400" />
            <span>Ephemeral</span>
          </div>

          {/* Voice call button */}
          {!isInCall && (
            <button
              onClick={() => { setIsCallInitiator(true); setCallMode("audio"); }}
              title="Voice call"
              className="p-2 sm:px-3 sm:py-1.5 bg-green-600 hover:bg-green-500 rounded-full text-white text-sm font-medium flex items-center gap-1.5 shadow-lg shadow-green-500/20 transition-transform active:scale-95"
            >
              <Phone className="w-4 h-4" />
              <span className="hidden sm:inline">Voice</span>
            </button>
          )}

          {/* Video call button */}
          {!isInCall && (
            <button
              onClick={() => { setIsCallInitiator(true); setCallMode("video"); }}
              title="Video call"
              className="p-2 sm:px-3 sm:py-1.5 bg-blue-600 hover:bg-blue-500 rounded-full text-white text-sm font-medium flex items-center gap-1.5 shadow-lg shadow-blue-500/20 transition-transform active:scale-95"
            >
              <Video className="w-4 h-4" />
              <span className="hidden sm:inline">Video</span>
            </button>
          )}
        </div>
      </div>

      {/* Active call overlay — fixed so it covers the full viewport above the overflow-hidden chat container */}
      {isInCall && (
        <div className="fixed inset-0 z-50">
          <VideoCall
            socket={socket}
            room={room}
            username={username}
            isInitiator={isCallInitiator}
            incomingOffer={incomingCallData?.offer}
            incomingCaller={incomingCallData?.from}
            audioOnly={callMode === "audio"}
            onEndCall={() => {
              setCallMode(null);
              setIncomingCallData(null);
            }}
          />
        </div>
      )}

      {/* Incoming Call Banner — fixed so it's visible on all screen sizes */}
      {!isInCall && incomingCallData && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm bg-gray-900 border border-white/20 shadow-2xl rounded-2xl p-4 flex items-center gap-4 animate-slide-up">
          <div className="w-10 h-10 shrink-0 rounded-full bg-blue-600/20 text-blue-500 flex items-center justify-center animate-pulse">
            <PhoneIncoming className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-medium text-sm">
              {incomingCallData.audioOnly ? "Incoming Voice Call" : "Incoming Video Call"}
            </p>
            <p className="text-gray-400 text-xs truncate">from {incomingCallData.from}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                socket.emit("end_call", { room });
                setIncomingCallData(null);
              }}
              className="p-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-500 transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
            <button
              onClick={() => { setIsCallInitiator(false); setCallMode(incomingCallData.audioOnly ? "audio" : "video"); }}
              className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/30 transition-colors"
            >
              <Phone className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Chat Body */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 sm:py-6 custom-scrollbar space-y-4 sm:space-y-6">
        {messageList.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center space-y-4 animate-fade-in opacity-50">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/5 flex items-center justify-center mb-2">
              <Shield className="w-7 h-7 sm:w-8 sm:h-8 text-gray-400" />
            </div>
            <div>
              <p className="text-base sm:text-lg font-medium text-gray-200">It's quiet here...</p>
              <p className="text-xs sm:text-sm text-gray-500 max-w-[200px]">Send a message to start the secure conversation.</p>
            </div>
          </div>
        ) : (
          messageList.map((msg, index) => {
            const isMe = username === msg.author;
            return (
              <div key={index} className={cn("flex animate-slide-up", isMe ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[80%] sm:max-w-[75%] rounded-2xl px-4 sm:px-5 py-2.5 sm:py-3 shadow-md relative group",
                    isMe
                      ? "bg-gradient-to-tr from-blue-600 to-blue-500 text-white rounded-br-sm"
                      : "bg-chat-receiver text-gray-100 border border-white/5 rounded-bl-sm"
                  )}
                >
                  {!isMe && (
                    <span className="text-xs font-medium text-purple-300 mb-1 block">{msg.author}</span>
                  )}
                  <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {msg.type === "gif" || msg.message.includes("giphy.com") || msg.message.includes("tenor.com") ? (
                      <img src={msg.message} alt="GIF" className="rounded-xl max-w-[180px] sm:max-w-[200px] mt-1 shadow-sm object-contain bg-black/20" />
                    ) : (
                      <p>{msg.message}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-end mt-1 gap-1.5">
                    <span className={cn("text-[10px]", isMe ? "text-blue-100/70" : "text-gray-400")}>
                      {formatTime(msg.time)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Message Input */}
      <div className="p-2 sm:p-4 bg-chat-surface/50 border-t border-white/5 backdrop-blur-lg relative shrink-0" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))' }}>
        {showPicker && (
          <div className="absolute bottom-16 sm:bottom-20 left-2 sm:left-4 z-50">
            <EmojiPicker onEmojiClick={onEmojiClick} theme="dark" height={300} width={280} />
          </div>
        )}
        {showGifPicker && (
          <div className="absolute bottom-16 sm:bottom-20 left-12 sm:left-16 z-50 rounded-xl overflow-hidden shadow-2xl">
            <GiphyPicker onGifClick={onGifClick} />
          </div>
        )}
        <form
          onSubmit={sendMessage}
          className="relative flex items-center bg-chat-bg/60 rounded-full border border-white/10 p-1 focus-within:border-blue-500/50 focus-within:ring-1 focus-within:ring-blue-500/50 transition-all shadow-inner"
        >
          <button
            type="button"
            onClick={() => { setShowPicker(!showPicker); setShowGifPicker(false); }}
            className="w-9 h-9 sm:w-10 sm:h-10 ml-1 rounded-full text-gray-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-all"
          >
            <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => { setShowGifPicker(!showGifPicker); setShowPicker(false); }}
            title="Send Tenor GIF"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full text-gray-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-all"
          >
            <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <input
            type="text"
            value={currentMessage}
            placeholder="Type a secure message..."
            onChange={(e) => setCurrentMessage(e.target.value)}
            className="flex-1 bg-transparent border-none outline-none text-white px-2 sm:px-3 py-3 placeholder-gray-500 text-sm min-w-0"
          />
          <button
            type="submit"
            disabled={!currentMessage.trim()}
            className="w-9 h-9 sm:w-10 sm:h-10 mr-1 rounded-full bg-blue-600 hover:bg-blue-500 flex items-center justify-center text-white transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <Send className="w-4 h-4 translate-x-[1px] translate-y-[1px]" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default Chat;
