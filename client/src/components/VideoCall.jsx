import { useEffect, useRef, useState } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff } from "lucide-react";

export default function VideoCall({ socket, room, username, isInitiator, incomingOffer, incomingCaller, onEndCall }) {
  const [stream, setStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);

  useEffect(() => {
    // 1. Get user media
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then((currentStream) => {
        setStream(currentStream);
        if (localVideoRef.current) localVideoRef.current.srcObject = currentStream;

        // 2. Setup RTCPeerConnection
        peerRef.current = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });

        // 3. Add local tracks to peer
        currentStream.getTracks().forEach((track) => {
          peerRef.current.addTrack(track, currentStream);
        });

        // 4. Handle incoming remote tracks
        peerRef.current.ontrack = (event) => {
          setRemoteStream(event.streams[0]);
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = event.streams[0];
        };

        // 5. Handle ICE candidates (send to signaling server)
        peerRef.current.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit("ice_candidate", {
              room,
              candidate: event.candidate,
            });
          }
        };

        // 6. Handle signaling
        if (isInitiator) {
          // I am the caller -> create offer
          peerRef.current.createOffer().then((offer) => {
            peerRef.current.setLocalDescription(offer);
            socket.emit("call_user", { room, offer, from: username });
          });
        }

        // Listener: Receive answer (if I am initiator)
        const handleAnswer = (data) => {
          if (isInitiator && data.answer) {
            peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
          }
        };

        // If I am NOT initiator, I process the incoming offer immediately
        if (!isInitiator && incomingOffer) {
          peerRef.current
            .setRemoteDescription(new RTCSessionDescription(incomingOffer))
            .then(() => peerRef.current.createAnswer())
            .then((answer) => {
              peerRef.current.setLocalDescription(answer);
              socket.emit("answer_call", { room, answer, to: incomingCaller });
            });
        }

        // Listener: Receive ICE candidates
        const handleIce = (data) => {
          if (data.candidate && peerRef.current) {
            peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(console.error);
          }
        };

        const handleEnd = () => stopAll();

        socket.on("answer_call", handleAnswer);
        socket.on("ice_candidate", handleIce);
        socket.on("end_call", handleEnd);

        // Cleanup
        return () => {
          socket.off("answer_call", handleAnswer);
          socket.off("ice_candidate", handleIce);
          socket.off("end_call", handleEnd);
          stopAll();
        };
      })
      .catch((err) => {
        console.error("Error accessing media devices.", err);
        stopAll();
      });

    // Cleanup strictly locally on dismount
    return () => stopAll();
  }, [socket, room, username, isInitiator]);

  const stopAll = () => {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    if (peerRef.current) peerRef.current.close();
    onEndCall();
  };

  const terminateCall = () => {
    socket.emit("end_call", { room });
    stopAll();
  };

  const toggleMute = () => {
    if (stream) {
      stream.getAudioTracks()[0].enabled = isMuted;
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    if (stream) {
      stream.getVideoTracks()[0].enabled = isVideoOff;
      setIsVideoOff(!isVideoOff);
    }
  };

  return (
    <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center p-4">
      {/* Remote Video (Main) */}
      <div className="relative w-full max-w-3xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10 ring-1 ring-white/5">
        {remoteStream ? (
          <video
            playsInline
            ref={remoteVideoRef}
            autoPlay
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center">
            <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-gray-400 font-medium">{isInitiator ? "Calling peer..." : "Connecting..."}</p>
          </div>
        )}

        {/* Local Video (PiP) */}
        <div className="absolute bottom-4 right-4 w-32 aspect-video bg-gray-900 rounded-xl overflow-hidden shadow-2xl border-2 border-white/20 z-10">
          <video
            playsInline
            muted
            ref={localVideoRef}
            autoPlay
            className="w-full h-full object-cover mirror-x"
            style={{ transform: "scaleX(-1)" }} // mirror
          />
        </div>
      </div>

      {/* Constraints & Controls */}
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
