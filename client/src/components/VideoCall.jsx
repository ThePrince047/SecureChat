import { useEffect, useRef, useState } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff } from "lucide-react";

// Multiple STUN servers for reliable NAT traversal in production
const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
  ],
};

export default function VideoCall({ socket, room, username, isInitiator, incomingOffer, incomingCaller, onEndCall }) {
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  // Buffer ICE candidates that arrive before remoteDescription is set
  const iceCandidateBuffer = useRef([]);
  const remoteDescSet = useRef(false);

  const flushIceCandidates = async () => {
    for (const candidate of iceCandidateBuffer.current) {
      try {
        await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.error("ICE candidate flush error:", e);
      }
    }
    iceCandidateBuffer.current = [];
  };

  const stopAll = () => {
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
    let cleanupFns = [];

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then(async (currentStream) => {
        localStreamRef.current = currentStream;
        if (localVideoRef.current) localVideoRef.current.srcObject = currentStream;

        // Create peer connection
        const peer = new RTCPeerConnection(ICE_SERVERS);
        peerRef.current = peer;

        // Add local tracks
        currentStream.getTracks().forEach((track) => peer.addTrack(track, currentStream));

        // Remote track handler
        peer.ontrack = (event) => {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = event.streams[0];
          }
          setRemoteConnected(true);
        };

        // ICE candidate handler — emit to signaling server
        peer.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit("ice_candidate", { room, candidate: event.candidate });
          }
        };

        // ── Signaling ──────────────────────────────────────────────

        if (isInitiator) {
          // Caller: create and send offer
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
          socket.emit("call_user", { room, offer, from: username });
        } else if (incomingOffer) {
          // Receiver: process the offer that came in
          await peer.setRemoteDescription(new RTCSessionDescription(incomingOffer));
          remoteDescSet.current = true;
          await flushIceCandidates();

          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          socket.emit("answer_call", { room, answer, to: incomingCaller });
        }

        // Listen for answer (initiator side)
        const handleAnswer = async (data) => {
          if (isInitiator && data.answer && peerRef.current) {
            await peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
            remoteDescSet.current = true;
            await flushIceCandidates();
          }
        };

        // Listen for ICE candidates — buffer if remoteDesc not set yet
        const handleIce = async (data) => {
          if (!data.candidate) return;
          if (remoteDescSet.current && peerRef.current) {
            try {
              await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
              console.error("ICE error:", e);
            }
          } else {
            // Buffer it — will be flushed after setRemoteDescription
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
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = isMuted; // isMuted=true means currently muted, so re-enable
        setIsMuted(!isMuted);
      }
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = isVideoOff;
        setIsVideoOff(!isVideoOff);
      }
    }
  };

  return (
    <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center p-4">
      {/* Remote Video (Main) */}
      <div className="relative w-full max-w-3xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10 ring-1 ring-white/5">
        <video
          playsInline
          ref={remoteVideoRef}
          autoPlay
          className={`w-full h-full object-cover transition-opacity duration-500 ${remoteConnected ? "opacity-100" : "opacity-0"}`}
        />

        {!remoteConnected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-gray-400 font-medium">
              {isInitiator ? "Calling peer..." : "Connecting..."}
            </p>
          </div>
        )}

        {/* Local Video (PiP) */}
        <div className="absolute bottom-4 right-4 w-32 aspect-video bg-gray-900 rounded-xl overflow-hidden shadow-2xl border-2 border-white/20 z-10">
          <video
            playsInline
            muted
            ref={localVideoRef}
            autoPlay
            className="w-full h-full object-cover"
            style={{ transform: "scaleX(-1)" }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-8 flex items-center space-x-6">
        <button
          onClick={toggleMute}
          className={`p-4 rounded-full transition-all ${
            isMuted ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "bg-chat-surface text-white hover:bg-white/10"
          }`}
        >
          {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button
          onClick={terminateCall}
          className="p-5 bg-red-600 hover:bg-red-500 rounded-full text-white shadow-lg shadow-red-500/30 transform transition-transform hover:scale-105"
        >
          <PhoneOff className="w-8 h-8" />
        </button>

        <button
          onClick={toggleVideo}
          className={`p-4 rounded-full transition-all ${
            isVideoOff ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "bg-chat-surface text-white hover:bg-white/10"
          }`}
        >
          {isVideoOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>
      </div>
    </div>
  );
}
