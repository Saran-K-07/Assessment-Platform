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

Server runs on `http://<laptop-ip>:3000` (also available on `http://localhost:3000` locally)

### Frontend

```bash
cd client
npm install
npm run dev
```

Frontend runs on `http://<laptop-ip>:5173` (proxies to backend)

## Login

Default user:
- Email: 24149052@drngpit.ac.in
- Password: 24149052

## API Endpoints

- POST /api/login - User login
- POST /api/register - User registration
- GET /api/profile - Get user profile (protected)
- POST /api/test - Resolve test code to test URL (protected)
- POST /api/tests/:id/submit - Submit end-of-test answers to SQLite
- GET /api/tests/:id - Get test details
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

The server will run on `http://<laptop-ip>:3000` (LAN) and `http://localhost:3000` (local).

### 2. Load the Chrome Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `chrome-extension` folder
4. Use the extension popup to enter a test code and start a test session

### 3. Test the System

1. Visit a LeetCode problem page
2. Complete questions and click **End** in the overlay
3. Verify submission rows in `server/data.db` (`submissions` table)

## Components

### Chrome Extension
- Automatically detects successful LeetCode submissions
- Extracts data using LeetCode's GraphQL API
- Stores latest coding submission in local test session
- Tracks solved problems locally

### Backend Server
- Stores each end-of-test submission as a single combined row (MCQ + LeetCode) in SQLite (`data.db`)
- Provides test management and submission APIs
- Replaces previous submission rows when the same user re-submits a test

## API Endpoints

- `POST /api/auth/register` - Register
- `POST /api/auth/login` - Login
- `GET /api/auth/me` - Current user
- `POST /api/tests` - Create test
- `GET /api/tests` - List tests
- `GET /api/tests/:id` - Test details
- `POST /api/tests/:id/submit` - Submit test answers
- `POST /api/test` - Resolve test code
- `GET /test` - Serve test page

## Development

See individual README files in `chrome-extension/` and `server/` for detailed setup and usage instructions.