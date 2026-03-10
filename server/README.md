# Assessment Backend Server

Node.js + Express backend for test management and end-of-test submission storage in SQLite.

## Features

- JWT authentication (register/login/me)
- IAM authorization based on `role` and `group_name`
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
- `ENTERPRISE_EXTENSION_APP_ID` (required for enterprise update XML)
- `PUBLIC_BASE_URL` (recommended for enterprise update XML behind proxy/load balancer)

## API Endpoints

## IAM Access Rules

- `group_name = sudoer` can access admin + teacher protected routes
- `role = admin` can manage users and all tests
- `role = teacher` can create/update/delete/list their own tests and view submissions for their own tests
- `role = student` can use authenticated participant flows but cannot access user-management or test-management APIs

### POST /api/auth/register
Register a new user.

### POST /api/auth/login
Login and receive JWT.

### GET /api/auth/me
Get current user info (requires JWT).

### POST /api/tests
Create a test (requires JWT + `teacher/admin` role or `sudoer` group).

### GET /api/tests
List tests (requires JWT + `teacher/admin` role or `sudoer` group).

- Teachers: only their own tests
- Admin/Sudoer: all tests

### GET /api/tests/:id
Get full test details.

### DELETE /api/tests/:id
Delete a test (requires JWT + `teacher/admin` role or `sudoer` group, plus ownership for teacher).

### POST /api/test
Resolve test code to test URL (requires JWT).

### POST /api/tests/:id/submit
Store end-of-test answers into SQLite as a single combined submission row (MCQ + LeetCode).

### GET /download
Downloads the existing `chrome-extension.crx` from workspace root.

Alias: `GET /api/extension/download`

### GET /enterprise/extension-updates.xml
Returns Chrome enterprise update manifest XML (`gupdate`) that points to `/download`.

Alias: `GET /api/extension/enterprise-updates.xml`

Requirements:

- `ENTERPRISE_EXTENSION_APP_ID` must be set to your extension ID
- `chrome-extension.crx` must exist in workspace root
- Production should use HTTPS URLs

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
- `GET  http://<laptop-ip>:3000/download`
- `GET  http://<laptop-ip>:3000/enterprise/extension-updates.xml` (enterprise policy update feed)

## Development

The server includes CORS middleware to allow requests from frontend and extension.

For production deployment, consider:
- Adding authentication
- Implementing rate limiting
- Setting up proper logging
- Using environment variables for configuration