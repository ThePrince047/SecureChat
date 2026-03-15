import { useState, useEffect, useRef } from "react";
import { formatTime, cn } from "../utils";
import { Send, Shield, Zap, Smile, Image as ImageIcon, Video, PhoneIncoming, Phone, Users } from "lucide-react";
import EmojiPicker from "emoji-picker-react";
import GiphyPicker from "./GiphyPicker";
import VideoCall from "./VideoCall";

const TYPING_TIMEOUT_MS = 2000;

const Chat = ({ socket, username, room }) => {
  const [currentMessage, setCurrentMessage] = useState("");
  const [messageList, setMessageList] = useState([]);
  const [showPicker, setShowPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);

  // Video Call State
  const [inCall, setInCall] = useState(false);
  const [incomingCallData, setIncomingCallData] = useState(null);
  const [isInitiator, setIsInitiator] = useState(false);

  // Typing indicator
  const [peerTyping, setPeerTyping] = useState(false);
  const typingTimerRef = useRef(null);
  const isTypingRef = useRef(false);

  // Presence
  const [peerOnline, setPeerOnline] = useState(false);

  const bottomRef = useRef(null);

  const onEmojiClick = (emojiObject) => {
    setCurrentMessage((prev) => prev + emojiObject.emoji);
  };

  const onGifClick = async (gif, e) => {
    e.preventDefault();
    const messageData = {
      room: room,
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
      // Stop typing signal when message is sent
      if (isTypingRef.current) {
        socket.emit("typing_stop", { room, username });
        isTypingRef.current = false;
      }
      clearTimeout(typingTimerRef.current);

      const messageData = {
        room: room,
        author: username,
        message: currentMessage,
        time: new Date().toISOString(),
      };
      await socket.emit("send_message", messageData);
      setMessageList((list) => [...list, messageData]);
      setCurrentMessage("");
    }
  };

  const handleInputChange = (e) => {
    setCurrentMessage(e.target.value);

    // Emit typing_start once per typing burst
    if (!isTypingRef.current) {
      socket.emit("typing_start", { room, username });
      isTypingRef.current = true;
    }

    // Reset the debounce timer
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit("typing_stop", { room, username });
      isTypingRef.current = false;
    }, TYPING_TIMEOUT_MS);
  };

  useEffect(() => {
    // Join room with username so server tracks presence properly
    socket.emit("join_room", { room, username });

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

    const handleReconnect = () => {
      socket.emit("join_room", { room, username });
    };

    const handleCallUser = (data) => {
      if (data.from !== username) {
        setIncomingCallData(data);
      }
    };

    const handleEndCall = () => {
      setIncomingCallData(null);
      setInCall(false);
    };

    // Presence: count > 1 means there's at least one other person in the room
    const handlePresence = ({ count }) => {
      setPeerOnline(count > 1);
    };

    // Typing
    const handleUserTyping = () => setPeerTyping(true);
    const handleUserStoppedTyping = () => setPeerTyping(false);

    socket.on("receive_message", receiveMessage);
    socket.on("connect", handleReconnect);
    socket.on("call_user", handleCallUser);
    socket.on("end_call", handleEndCall);
    socket.on("room_presence", handlePresence);
    socket.on("user_typing", handleUserTyping);
    socket.on("user_stopped_typing", handleUserStoppedTyping);

    return () => {
      socket.off("receive_message", receiveMessage);
      socket.off("connect", handleReconnect);
      socket.off("call_user", handleCallUser);
      socket.off("end_call", handleEndCall);
      socket.off("room_presence", handlePresence);
      socket.off("user_typing", handleUserTyping);
      socket.off("user_stopped_typing", handleUserStoppedTyping);

      // Clean up typing timer & let server know we left
      clearTimeout(typingTimerRef.current);
      socket.emit("leave_room", room);
    };
  }, [socket, room, username]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messageList, peerTyping]);

  return (
    <div className="glass-panel w-full h-full rounded-2xl flex flex-col shadow-2xl border border-white/5 overflow-hidden">
      {/* Header */}
      <div className="h-16 px-6 bg-chat-surface/80 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-purple-500 to-blue-500 flex items-center justify-center shadow-lg">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-white font-semibold flex items-center gap-2">
              Room: {room}
            </h2>
            <div className="flex items-center text-xs text-green-400">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 animate-pulse" />
              Encrypted Session
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Peer presence badge */}
          <div
            className={cn(
              "flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-colors duration-500",
              peerOnline
                ? "bg-green-500/15 text-green-400"
                : "bg-white/5 text-gray-500"
            )}
          >
            <div
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                peerOnline ? "bg-green-400 animate-pulse" : "bg-gray-600"
              )}
            />
            <Users className="w-3 h-3" />
            <span>{peerOnline ? "Peer online" : "Waiting for peer..."}</span>
          </div>

          <div className="hidden sm:flex flex-row items-center space-x-2 text-xs text-gray-400 bg-black/20 px-3 py-1.5 rounded-full">
            <Zap className="w-3 h-3 text-yellow-400" />
            <span>Ephemeral</span>
          </div>

          {!inCall && (
            <button
              onClick={() => {
                setInCall(true);
                setIsInitiator(true);
              }}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-full text-white text-sm font-medium flex items-center gap-2 shadow-lg shadow-blue-500/20 transition-transform transform active:scale-95"
            >
              <Video className="w-4 h-4" />
              <span className="hidden sm:inline">Call</span>
            </button>
          )}
        </div>
      </div>

      {inCall && (
        <VideoCall
          socket={socket}
          room={room}
          username={username}
          isInitiator={isInitiator}
          incomingOffer={incomingCallData?.offer}
          incomingCaller={incomingCallData?.from}
          onEndCall={() => {
            setInCall(false);
            setIncomingCallData(null);
          }}
        />
      )}

      {/* Incoming Call Banner */}
      {!inCall && incomingCallData && (
        <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-40 bg-gray-900 border border-white/20 shadow-2xl rounded-2xl p-4 flex items-center gap-6 animate-slide-up">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-blue-600/20 text-blue-500 flex items-center justify-center animate-pulse">
              <PhoneIncoming className="w-6 h-6" />
            </div>
            <div>
              <p className="text-white font-medium">Incoming Video Call</p>
              <p className="text-gray-400 text-sm">from {incomingCallData.from}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                socket.emit("end_call", { room });
                setIncomingCallData(null);
              }}
              className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-500 font-medium transition-colors"
            >
              Decline
            </button>
            <button
              onClick={() => {
                setInCall(true);
                setIsInitiator(false);
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/30 font-medium transition-colors flex items-center gap-2"
            >
              <Phone className="w-4 h-4" /> Accept
            </button>
          </div>
        </div>
      )}

      {/* Chat Body */}
      <div className="flex-1 overflow-y-auto px-4 py-6 custom-scrollbar space-y-6">
        {messageList.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center space-y-4 animate-fade-in opacity-50">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-2">
              <Shield className="w-8 h-8 text-gray-400" />
            </div>
            <div>
              <p className="text-lg font-medium text-gray-200">It's quiet here...</p>
              <p className="text-sm text-gray-500 max-w-[200px]">Send a message to start the secure conversation.</p>
            </div>
          </div>
        ) : (
          messageList.map((msg, index) => {
            const isMe = username === msg.author;
            return (
              <div
                key={index}
                className={cn(
                  "flex animate-slide-up",
                  isMe ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[75%] rounded-2xl px-5 py-3 shadow-md relative group",
                    isMe
                      ? "bg-gradient-to-tr from-blue-600 to-blue-500 text-white rounded-br-sm"
                      : "bg-chat-receiver text-gray-100 border border-white/5 rounded-bl-sm"
                  )}
                >
                  {!isMe && (
                    <span className="text-xs font-medium text-purple-300 mb-1 block">
                      {msg.author}
                    </span>
                  )}
                  <div className="whitespace-pre-wrap word-break-words text-sm leading-relaxed">
                    {msg.type === "gif" || msg.message.includes("giphy.com") || msg.message.includes("tenor.com") ? (
                      <img src={msg.message} alt="GIF" className="rounded-xl max-w-[200px] mt-1 shadow-sm object-contain bg-black/20" />
                    ) : (
                      <p>{msg.message}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-end mt-1.5 gap-1.5">
                    <span
                      className={cn(
                        "text-[10px]",
                        isMe ? "text-blue-100/70" : "text-gray-400"
                      )}
                    >
                      {formatTime(msg.time)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Typing indicator bubble */}
        {peerTyping && (
          <div className="flex justify-start animate-slide-up">
            <div className="bg-chat-receiver border border-white/5 rounded-2xl rounded-bl-sm px-4 py-3 shadow-md flex items-center gap-1.5">
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:0ms]" />
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:300ms]" />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Message Input */}
      <div className="p-4 bg-chat-surface/50 border-t border-white/5 backdrop-blur-lg relative">
        {showPicker && (
          <div className="absolute bottom-20 left-4 z-50">
            <EmojiPicker
              onEmojiClick={onEmojiClick}
              theme="dark"
              height={350}
              width={300}
            />
          </div>
        )}
        {showGifPicker && (
          <div className="absolute bottom-20 left-16 z-50 rounded-xl overflow-hidden shadow-2xl">
            <GiphyPicker onGifClick={onGifClick} />
          </div>
        )}
        <form
          onSubmit={sendMessage}
          className="relative flex items-center bg-chat-bg/60 rounded-full border border-white/10 p-1 focus-within:border-blue-500/50 focus-within:ring-1 focus-within:ring-blue-500/50 transition-all shadow-inner"
        >
          <button
            type="button"
            onClick={() => {
              setShowPicker(!showPicker);
              setShowGifPicker(false);
            }}
            className="w-10 h-10 ml-1 rounded-full text-gray-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-all"
          >
            <Smile className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowGifPicker(!showGifPicker);
              setShowPicker(false);
            }}
            title="Send Tenor GIF"
            className="w-10 h-10 rounded-full text-gray-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-all"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={currentMessage}
            placeholder="Type a secure message..."
            onChange={handleInputChange}
            className="flex-1 bg-transparent border-none outline-none text-white px-3 py-3 placeholder-gray-500 text-sm"
          />
          <button
            type="submit"
            disabled={!currentMessage.trim()}
            className="w-10 h-10 mr-1 rounded-full bg-blue-600 hover:bg-blue-500 flex items-center justify-center text-white transition-all transform active:scale-95 disabled:opacity-50 disabled:hover:bg-blue-600 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4 translate-x-[1px] translate-y-[1px]" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default Chat;
