# IAmNeo Assessment Platform

This project is a full-stack assessment platform similar to NeoColab and Algotutor, with React frontend and Node.js backend using SQLite database.

## Features

- User authentication with JWT
- Assessment platform with LeetCode and Aptitude questions
- Test management
- Submission tracking
- Chrome extension for LeetCode tracking

## Project Structure

```
IAmNeo/
├── client/               # React frontend
│   ├── src/
│   │   ├── App.jsx       # Main login/dashboard component
│   │   └── ...
├── server/               # Node.js backend
│   ├── server.js         # Main server file
│   ├── db.js             # Database setup
│   ├── data.db           # SQLite database
│   └── ...
├── chrome-extension/     # Chrome extension for LeetCode
├── leetcode-tracker/     # Additional tracking scripts
└── README.md
```

## Database Tables

- **users**: email, password, department, batch, group
- **leetcode_questions**: title, description, difficulty, etc.
- **aptitude_questions**: question, options, answer, etc.
- **tests**: name, description, questions, duration
- **submissions**: user answers to questions
- **test_attempts**: user test attempts

## Setup

### Backend

```bash
cd server
npm install
npm start
```

Server runs on http://localhost:3000

### Frontend

```bash
cd client
npm install
npm run dev
```

Frontend runs on http://localhost:5173 (proxies to backend)

## Login

Default user:
- Email: 24149052@drngpit.ac.in
- Password: 24149052

## API Endpoints

- POST /api/login - User login
- POST /api/register - User registration
- GET /api/profile - Get user profile (protected)
- POST /api/submissions - Submit LeetCode data
- GET /api/submissions - Get all submissions
- GET /api/stats - Get statistics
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