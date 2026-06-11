# SecureChat

SecureChat is a real-time web-based chat application that allows users to communicate seamlessly. It features real-time messaging, room-based presence tracking, typing indicators, rich media support (GIFs and Emojis), and WebRTC signaling for audio/video calls.

## ✨ Features

- **Real-Time Messaging**: Instant message delivery using WebSocket technology via Socket.io.
- **Room-Based Architecture**: Join specific chat rooms to communicate with specific groups.
- **Presence Tracking**: Live updates on the number of users in a room.
- **Typing Indicators**: See when others are actively typing a message.
- **WebRTC Audio/Video Calls**: Built-in signaling for establishing peer-to-peer audio and video calls.
- **Rich Media**: Integrated Giphy search and Emoji picker for expressive conversations.
- **Modern UI**: A responsive, beautiful interface built with React, Vite, and Tailwind CSS.

## 🛠️ Tech Stack

**Frontend (Client)**
- **Framework**: [React 19](https://react.dev/) + [Vite](https://vitejs.dev/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Real-time**: [Socket.io Client](https://socket.io/)
- **Media Add-ons**: `@giphy/react-components`, `emoji-picker-react`

**Backend (Server)**
- **Runtime**: [Node.js](https://nodejs.org/)
- **Framework**: [Express.js](https://expressjs.com/)
- **Real-time Engine**: [Socket.io](https://socket.io/)

## 📂 Project Structure

This project is set up as a monorepo containing both the client and server applications.

```
SecureChat/
├── client/          # Frontend React application
│   ├── public/      # Static assets
│   ├── src/         # React components, pages, and hooks
│   ├── package.json # Frontend dependencies
│   └── vite.config.js
└── server/          # Backend Express application
    ├── index.js     # Main server file with Socket.io logic
    └── package.json # Backend dependencies
```

## 🚀 Getting Started

### Prerequisites

Ensure you have the following installed:
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- [npm](https://www.npmjs.com/) (usually comes with Node.js)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/ThePrince047/SecureChat.git
   cd SecureChat
   ```

2. **Setup the Server:**
   ```bash
   cd server
   npm install
   ```

3. **Setup the Client:**
   ```bash
   cd ../client
   npm install
   ```

### Running the Application

You will need two terminal windows to run both the client and the server simultaneously.

**Terminal 1: Start the Server**
```bash
cd server
npm start
# or if no start script, run: node index.js
```
The server will start on port `3001` by default (or the `PORT` specified in your environment variables).

**Terminal 2: Start the Client**
```bash
cd client
npm run dev
```
The client development server will start (usually on port `5173`). Open your browser and navigate to the provided local URL.

## ⚙️ Environment Variables

If your client needs to connect to the server at a specific URL or if you use API keys (like Giphy API keys), you may need to set environment variables. 

In the `client` directory, you can create a `.env` file based on the `.env.example` file:
```bash
cp .env.example .env
```

Make sure to fill in the required variables such as the backend socket URL or Giphy API keys if applicable.

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the project.
2. Create your feature branch (`git checkout -b feature/AmazingFeature`).
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the branch (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

## 📝 License

This project is licensed under the ISC License.
