import { ArrowRight, Lock, User } from "lucide-react";

const Login = ({ username, setUsername, room, setRoom, joinRoom }) => {
  return (
    <div className="glass-panel rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden group">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 opacity-80" />
      
      <form onSubmit={joinRoom} className="space-y-6 relative z-10">
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2 ml-1">
            Display Name
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <User className="h-5 w-5 text-gray-500 group-focus-within:text-blue-400 transition-colors" />
            </div>
            <input
              type="text"
              placeholder="e.g. ShadowHunter99"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="glass-input w-full pl-10 pr-4 py-3 rounded-xl text-white placeholder-gray-500"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2 ml-1">
            Room ID
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-gray-500 group-focus-within:text-purple-400 transition-colors" />
            </div>
            <input
              type="text"
              placeholder="e.g. secret-base"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="glass-input w-full pl-10 pr-4 py-3 rounded-xl text-white placeholder-gray-500"
              required
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 px-4 rounded-xl transition-all duration-300 transform hover:-translate-y-1 hover:shadow-lg hover:shadow-blue-500/25 active:translate-y-0"
        >
          <span>Enter Secure Room</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
};

export default Login;
