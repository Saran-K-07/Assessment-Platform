# LeetCode Submission Tracker

This project consists of a Chrome extension and a Node.js backend server for tracking LeetCode submissions.

## Project Structure

```
IAmNeo/
├── chrome-extension/     # Chrome extension files
│   ├── manifest.json
│   ├── background.js
│   ├── content.js
│   ├── options.html
│   ├── options.js
│   └── README.md
└── server/              # Backend server
    ├── server.js
    ├── package.json
    ├── test-server.js
    └── README.md
```

## Quick Start

### 1. Start the Backend Server

```bash
cd server
npm install
npm start
```

The server will run on `http://localhost:3000`.

### 2. Load the Chrome Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `chrome-extension` folder
4. The extension will use `http://localhost:3000/api/submissions` as the default server URL

### 3. Test the System

1. Visit a LeetCode problem page
2. Submit a solution
3. Check the server logs and `/api/submissions` endpoint for received data

## Components

### Chrome Extension
- Automatically detects successful LeetCode submissions
- Extracts data using LeetCode's GraphQL API
- Sends data to the configured server endpoint
- Tracks solved problems locally

### Backend Server
- Receives and stores submission data
- Provides REST API for data retrieval
- Includes statistics and filtering endpoints
- Persists data to JSON file

## API Endpoints

- `POST /api/submissions` - Receive submission data
- `GET /api/submissions` - Get all submissions
- `GET /api/submissions/:problem` - Get submissions for specific problem
- `GET /api/stats` - Get statistics
- `GET /health` - Health check

## Development

See individual README files in `chrome-extension/` and `server/` for detailed setup and usage instructions.