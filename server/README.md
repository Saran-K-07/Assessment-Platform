# Assessment Backend Server

Node.js + Express backend for test management and end-of-test submission storage in SQLite.

## Features

- JWT authentication (register/login/me)
- Test creation and retrieval APIs
- Test code resolver for extension flow
- End-of-test submission endpoint that stores one combined row per test submission in `data.db`
- Replace-on-resubmit behavior for the same user and test
- CORS enabled for extension/frontend requests

## Installation

1. Navigate to the server directory:
   ```bash
   cd server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

## Usage

Start the server:
```bash
npm start
```

For development with auto-restart:
```bash
npm run dev
```

The server reads default network settings from the workspace `config.json` file.

Default values in `config.json`:

- `server.host`: `0.0.0.0`
- `server.port`: `4300`
- `server.ip`: LAN IP used to generate test URLs (for example `192.168.1.15`)
- `server.testPage.port`: frontend test page port (default `5173`)

Optional environment variable overrides:

- `HOST` (overrides `config.json`)
- `PORT` (overrides `config.json`)
- `TEST_PAGE_BASE_URL` (overrides generated test page URL)

## API Endpoints

### POST /api/auth/register
Register a new user.

### POST /api/auth/login
Login and receive JWT.

### GET /api/auth/me
Get current user info (requires JWT).

### POST /api/tests
Create a test (requires JWT).

### GET /api/tests
List tests created by current user (requires JWT).

### GET /api/tests/:id
Get full test details.

### DELETE /api/tests/:id
Delete a test (requires JWT and ownership).

### POST /api/test
Resolve test code to test URL (requires JWT).

### POST /api/tests/:id/submit
Store end-of-test answers into SQLite as a single combined submission row (MCQ + LeetCode).

### GET /api/extension/download
Downloads the latest Chrome extension as a ZIP file.

Request shape:
```json
{
  "answers": {
    "mcqAnswers": {
      "0": [1],
      "1": [2]
    },
    "latestLeetcodeSubmission": {
      "problemName": "Two Sum",
      "status": "accepted"
    }
  },
  "submittedBy": {
    "email": "user@example.com"
  },
  "startedAt": "2026-03-01T10:00:00.000Z",
  "submittedAt": "2026-03-01T10:45:00.000Z"
}
```

### GET /test
Serves test page.

**Response:**
```json
{
  "status": "OK",
  "timestamp": "2023-10-01T12:00:00.000Z"
}
```

## Data Storage

Persistent data is stored in SQLite at `server/data.db`.

## Chrome Extension Configuration

Extension flow uses backend endpoints:

- `POST http://<laptop-ip>:3000/api/test`
- `GET  http://<laptop-ip>:3000/api/tests/:id`
- `POST http://<laptop-ip>:3000/api/tests/:id/submit`
- `GET  http://<laptop-ip>:3000/api/extension/download`

## Development

The server includes CORS middleware to allow requests from frontend and extension.

For production deployment, consider:
- Adding authentication
- Implementing rate limiting
- Setting up proper logging
- Using environment variables for configuration