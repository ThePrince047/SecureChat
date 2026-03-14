import { useEffect, useRef, useState } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff, Phone } from "lucide-react";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    {
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:443",
        "turns:openrelay.metered.ca:443",
      ],
      username: "openrelayproject",
      credential: "openrelayproject",
    },
  ],
};

export default function VideoCall({
  socket,
  room,
  username,
  isInitiator,
  incomingOffer,
  incomingCaller,
  onEndCall,
  audioOnly = false, // NEW: voice-call mode
}) {
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callDuration, setCallDuration] = useState(0);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const iceCandidateBuffer = useRef([]);
  const remoteDescSet = useRef(false);
  const timerRef = useRef(null);

  // Timer — starts when remote stream arrives
  useEffect(() => {
    if (remoteStream) {
      timerRef.current = setInterval(() => setCallDuration((s) => s + 1), 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [remoteStream]);

  const formatDuration = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  // Attach remote stream safely after render
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const flushIceCandidates = async () => {
    for (const candidate of iceCandidateBuffer.current) {
      try {
        await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.error("ICE flush error:", e);
      }
    }
    iceCandidateBuffer.current = [];
  };

  const stopAll = () => {
    clearInterval(timerRef.current);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }
    onEndCall();
  };

  useEffect(() => {
    const cleanupFns = [];
    const mediaConstraints = audioOnly
      ? { video: false, audio: true }
      : { video: true, audio: true };

    navigator.mediaDevices
      .getUserMedia(mediaConstraints)
      .then(async (currentStream) => {
        localStreamRef.current = currentStream;
        if (!audioOnly && localVideoRef.current) {
          localVideoRef.current.srcObject = currentStream;
        }

        const peer = new RTCPeerConnection(ICE_SERVERS);
        peerRef.current = peer;

        currentStream.getTracks().forEach((track) => peer.addTrack(track, currentStream));

        peer.ontrack = (event) => {
          console.log("ontrack fired", event.streams);
          setRemoteStream(event.streams[0]);
        };

        peer.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit("ice_candidate", { room, candidate: event.candidate });
          }
        };

        peer.onconnectionstatechange = () => {
          console.log("Connection state:", peer.connectionState);
        };

        if (isInitiator) {
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
          socket.emit("call_user", { room, offer, from: username, audioOnly });
        } else if (incomingOffer) {
          await peer.setRemoteDescription(new RTCSessionDescription(incomingOffer));
          remoteDescSet.current = true;
          await flushIceCandidates();
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          socket.emit("answer_call", { room, answer, to: incomingCaller });
        }

        const handleAnswer = async (data) => {
          if (isInitiator && data.answer && peerRef.current) {
            await peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
            remoteDescSet.current = true;
            await flushIceCandidates();
          }
        };

        const handleIce = async (data) => {
          if (!data.candidate) return;
          if (remoteDescSet.current && peerRef.current) {
            try {
              await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
              console.error("ICE error:", e);
            }
          } else {
            iceCandidateBuffer.current.push(data.candidate);
          }
        };

        const handleEnd = () => stopAll();

        socket.on("answer_call", handleAnswer);
        socket.on("ice_candidate", handleIce);
        socket.on("end_call", handleEnd);
        cleanupFns.push(() => {
          socket.off("answer_call", handleAnswer);
          socket.off("ice_candidate", handleIce);
          socket.off("end_call", handleEnd);
        });
      })
      .catch((err) => {
        console.error("getUserMedia error:", err);
        onEndCall();
      });

    return () => {
      cleanupFns.forEach((fn) => fn());
      stopAll();
    };
  }, []);

  const terminateCall = () => {
    socket.emit("end_call", { room });
    stopAll();
  };

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) { track.enabled = isMuted; setIsMuted(!isMuted); }
  };

  const toggleVideo = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) { track.enabled = isVideoOff; setIsVideoOff(!isVideoOff); }
  };

  // ── Audio-only UI ──────────────────────────────────────────────────────────
  if (audioOnly) {
    return (
      <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center gap-8 p-6">
        {/* Avatar */}
        <div className="relative flex flex-col items-center gap-4">
          <div className={`w-28 h-28 rounded-full bg-gradient-to-tr from-purple-500 to-blue-500 flex items-center justify-center shadow-2xl shadow-blue-500/30 ${remoteStream ? "ring-4 ring-green-400/60 ring-offset-4 ring-offset-chat-bg animate-pulse-slow" : ""}`}>
            <Phone className="w-12 h-12 text-white" />
          </div>
          <div className="text-center">
            <p className="text-white font-semibold text-lg">
              {remoteStream ? (incomingCaller || "Peer") : (isInitiator ? "Calling…" : "Connecting…")}
            </p>
            {remoteStream && (
              <p className="text-green-400 text-sm font-mono mt-1">{formatDuration(callDuration)}</p>
            )}
            {!remoteStream && (
              <p className="text-gray-400 text-sm mt-1 animate-pulse">Voice call</p>
            )}
          </div>
        </div>

        {/* Sound wave bars when connected */}
        {remoteStream && (
          <div className="flex items-end gap-1 h-10">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="w-1.5 bg-blue-400 rounded-full animate-pulse"
                style={{
                  height: `${20 + Math.sin(i * 1.2) * 16}px`,
                  animationDelay: `${i * 0.1}s`,
                  animationDuration: `${0.8 + i * 0.1}s`,
                }}
              />
            ))}
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center gap-6">
          <button
            onClick={toggleMute}
            className={`p-4 rounded-full transition-all ${isMuted ? "bg-red-500/20 text-red-500" : "bg-chat-surface text-white hover:bg-white/10"}`}
          >
            {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          </button>
          <button
            onClick={terminateCall}
            className="p-5 bg-red-600 hover:bg-red-500 rounded-full text-white shadow-lg shadow-red-500/30 transition-transform hover:scale-105"
          >
            <PhoneOff className="w-8 h-8" />
          </button>
        </div>
      </div>
    );
  }

  // ── Video UI ───────────────────────────────────────────────────────────────
  return (
    <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center p-2 sm:p-4">
      <div className="relative w-full max-w-3xl aspect-video bg-black rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl border border-white/10">
        <video
          playsInline
          ref={remoteVideoRef}
          autoPlay
          className={`w-full h-full object-cover transition-opacity duration-500 ${remoteStream ? "opacity-100" : "opacity-0"}`}
        />

        {!remoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="w-14 h-14 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-gray-400 font-medium">{isInitiator ? "Calling peer…" : "Connecting…"}</p>
          </div>
        )}

        {/* Call timer */}
        {remoteStream && (
          <div className="absolute top-3 left-3 bg-black/40 backdrop-blur-sm px-3 py-1 rounded-full text-green-400 text-xs font-mono">
            {formatDuration(callDuration)}
          </div>
        )}

        {/* Local PiP */}
        <div className="absolute bottom-3 right-3 w-24 sm:w-32 aspect-video bg-gray-900 rounded-xl overflow-hidden border-2 border-white/20 z-10 shadow-xl">
          <video
            playsInline muted ref={localVideoRef} autoPlay
            className="w-full h-full object-cover"
            style={{ transform: "scaleX(-1)" }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-5 sm:mt-8 flex items-center gap-4 sm:gap-6">
        <button onClick={toggleMute} className={`p-3 sm:p-4 rounded-full transition-all ${isMuted ? "bg-red-500/20 text-red-500" : "bg-chat-surface text-white hover:bg-white/10"}`}>
          {isMuted ? <MicOff className="w-5 h-5 sm:w-6 sm:h-6" /> : <Mic className="w-5 h-5 sm:w-6 sm:h-6" />}
        </button>
        <button onClick={terminateCall} className="p-4 sm:p-5 bg-red-600 hover:bg-red-500 rounded-full text-white shadow-lg shadow-red-500/30 transition-transform hover:scale-105">
          <PhoneOff className="w-6 h-6 sm:w-8 sm:h-8" />
        </button>
        <button onClick={toggleVideo} className={`p-3 sm:p-4 rounded-full transition-all ${isVideoOff ? "bg-red-500/20 text-red-500" : "bg-chat-surface text-white hover:bg-white/10"}`}>
          {isVideoOff ? <VideoOff className="w-5 h-5 sm:w-6 sm:h-6" /> : <Video className="w-5 h-5 sm:w-6 sm:h-6" />}
        </button>
      </div>
    </div>
  );
}
