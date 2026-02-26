const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Middleware
app.use(cors()); // Allow cross-origin requests from extension
app.use(bodyParser.json());

// Authentication middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
}

// Auth endpoints
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, department, batch, group_name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Check if user already exists
    db.get('SELECT id FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (row) {
        return res.status(400).json({ error: 'User already exists' });
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Insert user
      db.run('INSERT INTO users (email, password, department, batch, group_name) VALUES (?, ?, ?, ?, ?)',
        [email, hashedPassword, department, batch, group_name], function(err) {
          if (err) {
            return res.status(500).json({ error: 'Error creating user' });
          }

          res.status(201).json({ message: 'User created successfully', userId: this.lastID });
        });
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '24h' }
      );

      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          department: user.department,
          batch: user.batch,
          group_name: user.group_name,
          role: user.role
        }
      });
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  db.get('SELECT id, email, department, batch, group_name, role FROM users WHERE id = ?', [req.user.id], (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user });
  });
});

// In-memory storage for users and submissions
let users = [];
let submissions = [];

// File paths for data storage
const usersFile = path.join(__dirname, 'users.json');
const submissionsFile = path.join(__dirname, 'submissions.json');

// Load existing submissions from file
function loadSubmissions() {
  try {
    if (fs.existsSync(submissionsFile)) {
      const data = fs.readFileSync(submissionsFile, 'utf8');
      submissions = JSON.parse(data);
      console.log(`📁 Loaded ${submissions.length} existing submissions from file`);
    }
  } catch (error) {
    console.error('❌ Error loading submissions:', error);
    submissions = [];
  }
}

// Save submissions to file
function saveSubmissions() {
  try {
    fs.writeFileSync(submissionsFile, JSON.stringify(submissions, null, 2));
  } catch (error) {
    console.error('❌ Error saving submissions:', error);
  }
}

// Load submissions on startup
loadSubmissions();

// POST endpoint to receive submission data
app.post('/api/submissions', authenticateToken, (req, res) => {
  try {
    const submissionData = req.body;

    // Log the incoming request
    console.log(`[${new Date().toISOString()}] POST /api/submissions`);
    console.log(`User: ${req.user.email} (ID: ${req.user.id})`);
    console.log(`Problem: ${submissionData.problemName || 'Unknown'}`);
    console.log(`Status: ${submissionData.status || 'Unknown'}`);
    console.log(`Language: ${submissionData.language || 'Unknown'}`);
    console.log(`Runtime: ${submissionData.runtime || 'N/A'}`);
    console.log(`Memory: ${submissionData.memory || 'N/A'}`);
    console.log(`Test Cases: ${submissionData.testCases ? `${submissionData.testCases.passed}/${submissionData.testCases.total}` : 'N/A'}`);
    console.log('---');

    // Validate required fields
    if (!submissionData.problemName || !submissionData.code) {
      console.log('❌ Validation failed: Missing required fields');
      return res.status(400).json({ error: 'Missing required fields: problemName and code' });
    }

    // Add user ID from token
    submissionData.userId = req.user.id;

    // Add timestamp if not present
    if (!submissionData.timestamp) {
      submissionData.timestamp = new Date().toISOString();
    }

    // Add server received timestamp
    submissionData.receivedAt = new Date().toISOString();

    // Store the submission
    submissions.push(submissionData);

    // Save to file
    saveSubmissions();

    console.log(`✅ Submission stored successfully. Total submissions: ${submissions.length}`);

    res.status(200).json({
      success: true,
      message: 'Submission data received successfully',
      id: submissions.length - 1
    });
  } catch (error) {
    console.error('❌ Error processing submission:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET endpoint to retrieve all submissions
app.get('/api/submissions', (req, res) => {
  res.json({
    total: submissions.length,
    submissions: submissions
  });
});

// GET endpoint to retrieve submissions for a specific problem
app.get('/api/submissions/:problemName', (req, res) => {
  const problemName = req.params.problemName;
  const problemSubmissions = submissions.filter(sub =>
    sub.problemName.toLowerCase().includes(problemName.toLowerCase())
  );

  res.json({
    problem: problemName,
    total: problemSubmissions.length,
    submissions: problemSubmissions
  });
});

// GET endpoint to get statistics
app.get('/api/stats', (req, res) => {
  const stats = {
    totalSubmissions: submissions.length,
    uniqueProblems: [...new Set(submissions.map(s => s.problemName))].length,
    languages: {},
    difficulties: {} // If we had difficulty data
  };

  // Count languages
  submissions.forEach(sub => {
    const lang = sub.language || 'Unknown';
    stats.languages[lang] = (stats.languages[lang] || 0) + 1;
  });

  res.json(stats);
});

// Test code endpoint
app.post('/api/test', authenticateToken, (req, res) => {
  try {
    const { testCode } = req.body;

    if (!testCode) {
      return res.status(400).json({ error: 'Test code is required' });
    }

    // Log the test code request
    console.log(`[${new Date().toISOString()}] POST /api/test`);
    console.log(`User: ${req.user.email} (ID: ${req.user.id})`);
    console.log(`Test Code: ${testCode}`);
    console.log('---');

    // Query the database for the test URL
    db.get('SELECT test_url FROM test_codes WHERE test_code = ?', [testCode], (err, row) => {
      if (err) {
        console.error('Database error:', err);
        return res.status(500).json({ error: 'Database error' });
      }

      if (!row) {
        return res.status(404).json({ error: 'Test code not found' });
      }

      res.json({
        success: true,
        testCode: testCode,
        testUrl: row.test_url,
        message: 'Test URL retrieved successfully'
      });
    });
  } catch (error) {
    console.error('❌ Error processing test code:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Serve test page
app.get('/test', (req, res) => {
  res.sendFile(path.join(__dirname, '../chrome-extension/test.html'));
});

// Start server
const server = app.listen(PORT, () => {
  console.log(`🚀 Submission Collection Server running on port ${PORT}`);
  console.log(`📡 Server URL: http://localhost:${PORT}`);
  console.log(`📋 API endpoints:`);
  console.log(`  POST /api/auth/register - Register new user`);
  console.log(`  POST /api/auth/login - Login user`);
  console.log(`  GET  /api/auth/me - Get current user info`);
  console.log(`  POST /api/test - Submit test code (requires auth)`);
  console.log(`  POST /api/submissions - Submit data (requires auth)`);
  console.log(`  GET  /api/submissions - Get all submissions`);
  console.log(`  GET  /api/submissions/:problemName - Get submissions for problem`);
  console.log(`  GET  /api/stats - Get statistics`);
  console.log(`  GET  /test - Test page`);
  console.log(`📁 Data stored in: ${submissionsFile}`);
  console.log('---');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use.`);
    console.error(`💡 Try one of these solutions:`);
    console.error(`   1. Kill the process: lsof -ti:${PORT} | xargs kill -9`);
    console.error(`   2. Use a different port: PORT=3001 npm run dev`);
    console.error(`   3. Find what's using the port: lsof -i :${PORT}`);
  } else {
    console.error('❌ Server error:', err);
  }
  process.exit(1);
});