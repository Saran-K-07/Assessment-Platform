# LeetCode Submission Server

A Node.js Express server that receives and stores LeetCode submission data from the Chrome extension.

## Features

- Receives submission data via POST requests
- Stores submissions in memory and persists to JSON file
- Provides REST API endpoints to retrieve data
- CORS enabled for Chrome extension requests
- **Detailed logging** of all POST requests in the terminal
- Basic statistics and filtering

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

The server will run on `http://localhost:3000` by default.

## API Endpoints

### POST /api/submissions
Receives submission data from the Chrome extension.

**Request Body:**
```json
{
  "status": "accepted",
  "runtime": "12 ms",
  "memory": "13.2 MB",
  "testCases": {
    "passed": 12,
    "total": 12
  },
  "problemName": "Two Sum",
  "code": "class Solution { ... }",
  "language": "Python3",
  "timestamp": "2023-10-01T12:00:00.000Z"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Submission data received successfully",
  "id": 0
}
```

### GET /api/submissions
Retrieves all stored submissions.

**Response:**
```json
{
  "total": 1,
  "submissions": [...]
}
```

### GET /api/submissions/:problemName
Retrieves submissions for a specific problem (case-insensitive partial match).

**Response:**
```json
{
  "problem": "Two Sum",
  "total": 1,
  "submissions": [...]
}
```

### GET /api/stats
Retrieves statistics about stored submissions.

**Response:**
```json
{
  "totalSubmissions": 1,
  "uniqueProblems": 1,
  "languages": {
    "Python3": 1
  },
  "difficulties": {}
}
```

### GET /health
Health check endpoint.

**Response:**
```json
{
  "status": "OK",
  "timestamp": "2023-10-01T12:00:00.000Z"
}
```

## Data Storage

Submissions are stored in `submissions.json` in the server directory. The data persists between server restarts.

## Chrome Extension Configuration

In the Chrome extension options, set the server URL to:
```
http://localhost:3000/api/submissions
```

## Logging

The server provides detailed logging for all POST requests to the terminal:

```
[2026-02-22T17:45:09.363Z] POST /api/submissions
Problem: Two Sum
Status: accepted
Language: Java
Runtime: 12 ms
Memory: 13.2 MB
Test Cases: 12/12
---
💾 Saved 1 submissions to submissions.json
✅ Submission stored successfully. Total submissions: 1
```

This helps monitor incoming submissions and troubleshoot any issues.

## Development

The server includes CORS middleware to allow requests from the Chrome extension. In production, you may want to restrict the allowed origins.

For production deployment, consider:
- Using a proper database (MongoDB, PostgreSQL)
- Adding authentication
- Implementing rate limiting
- Setting up proper logging
- Using environment variables for configuration