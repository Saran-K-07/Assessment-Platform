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
const SERVER_BASE_URL = process.env.SERVER_BASE_URL || `http://localhost:${PORT}`;
const TEST_PAGE_BASE_URL = process.env.TEST_PAGE_BASE_URL || 'http://localhost:5173';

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

function syncTestCodesTable() {
  const updateQuery = `
    UPDATE test_codes
    SET test_url = (
      SELECT ? || '/test/' || id
      FROM tests
      WHERE tests.test_code = test_codes.test_code
    )
    WHERE EXISTS (
      SELECT 1
      FROM tests
      WHERE tests.test_code = test_codes.test_code
    )
  `;

  const insertMissingQuery = `
    INSERT INTO test_codes (test_code, test_url)
    SELECT tests.test_code, ? || '/test/' || tests.id
    FROM tests
    WHERE tests.test_code IS NOT NULL
      AND TRIM(tests.test_code) <> ''
      AND NOT EXISTS (
        SELECT 1
        FROM test_codes
        WHERE test_codes.test_code = tests.test_code
      )
  `;

  db.run(updateQuery, [TEST_PAGE_BASE_URL], (updateErr) => {
    if (updateErr) {
      console.error('❌ Error syncing existing test URLs:', updateErr.message);
      return;
    }

    db.run(insertMissingQuery, [TEST_PAGE_BASE_URL], (insertErr) => {
      if (insertErr) {
        console.error('❌ Error inserting missing test codes:', insertErr.message);
      }
    });
  });
}

app.post('/api/tests', authenticateToken, (req, res) => {
  try {
    const {
      title,
      testCode,
      duration,
      configuration,
      mcq,
      leetcode
    } = req.body;

    if (!title || !testCode || !duration) {
      return res.status(400).json({
        error: 'Test title, test code and test duration are required'
      });
    }

    const parsedDuration = Number(duration);
    if (Number.isNaN(parsedDuration) || parsedDuration <= 0) {
      return res.status(400).json({ error: 'Test duration must be a positive number' });
    }

    const mcqEnabled = Boolean(mcq?.enabled);
    const leetcodeEnabled = Boolean(leetcode?.enabled);

    let testType = 'manual';
    if (mcqEnabled && leetcodeEnabled) {
      testType = 'both';
    } else if (mcqEnabled) {
      testType = 'mcq';
    } else if (leetcodeEnabled) {
      testType = 'coding';
    }

    const mcqQuestions = mcqEnabled ? (mcq?.questions || []) : [];
    const leetcodeQuestions = leetcodeEnabled ? (leetcode?.questions || []) : [];

    db.get('SELECT id FROM tests WHERE test_code = ?', [testCode], (checkErr, existingTest) => {
      if (checkErr) {
        return res.status(500).json({ error: 'Database error while checking test code' });
      }

      if (existingTest) {
        return res.status(400).json({ error: 'Test code already exists' });
      }

      const query = `
        INSERT INTO tests (
          name,
          type,
          duration,
          extension_config,
          created_by,
          mcq_questions,
          leetcode_questions,
          test_code,
          scoring_config
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        title,
        testType,
        parsedDuration,
        JSON.stringify(configuration || {}),
        req.user.id,
        JSON.stringify(mcqQuestions),
        JSON.stringify(leetcodeQuestions),
        testCode,
        JSON.stringify({
          mcqGeneral: mcq?.generalScoring || { rightMarks: 1, negativeMarks: 0 }
        })
      ];

      db.run(query, values, function(insertErr) {
        if (insertErr) {
          return res.status(500).json({ error: 'Error creating test' });
        }

        const testId = this.lastID;
        const testUrl = `${TEST_PAGE_BASE_URL}/test/${testId}`;

        db.run(
          `
            INSERT INTO test_codes (test_code, test_url)
            VALUES (?, ?)
            ON CONFLICT(test_code) DO UPDATE SET
              test_url = excluded.test_url
          `,
          [testCode, testUrl],
          (syncErr) => {
            if (syncErr) {
              return res.status(500).json({ error: 'Test created but failed to sync test code mapping' });
            }

            res.status(201).json({
              message: 'Test created successfully',
              testId,
              testUrl
            });
          }
        );
      });
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/tests', authenticateToken, (req, res) => {
  db.all(
    `
      SELECT
        id,
        name,
        type,
        duration,
        test_code,
        created_at,
        created_by
      FROM tests
      WHERE created_by = ?
      ORDER BY id DESC
    `,
    [req.user.id],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      const tests = (rows || []).map((row) => ({
        id: row.id,
        title: row.name,
        type: row.type,
        duration: row.duration,
        testCode: row.test_code,
        createdAt: row.created_at,
        createdBy: row.created_by,
        testUrl: `${TEST_PAGE_BASE_URL}/test/${row.id}`
      }));

      res.json({ tests });
    }
  );
});

app.delete('/api/tests/:id', authenticateToken, (req, res) => {
  const testId = Number(req.params.id);

  if (Number.isNaN(testId) || testId <= 0) {
    return res.status(400).json({ error: 'Invalid test id' });
  }

  db.get(
    'SELECT id, test_code, created_by FROM tests WHERE id = ?',
    [testId],
    (selectErr, existingTest) => {
      if (selectErr) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (!existingTest) {
        return res.status(404).json({ error: 'Test not found' });
      }

      if (existingTest.created_by !== req.user.id) {
        return res.status(403).json({ error: 'You are not allowed to delete this test' });
      }

      db.run('DELETE FROM tests WHERE id = ?', [testId], function(deleteErr) {
        if (deleteErr) {
          return res.status(500).json({ error: 'Failed to delete test' });
        }

        db.run('DELETE FROM test_codes WHERE test_code = ?', [existingTest.test_code], (deleteCodeErr) => {
          if (deleteCodeErr) {
            return res.status(500).json({ error: 'Test deleted but failed to delete test code mapping' });
          }

          return res.json({
            message: 'Test deleted successfully',
            deletedTestId: testId
          });
        });
      });
    }
  );
});

app.get('/api/tests/:id', (req, res) => {
  const testId = Number(req.params.id);

  if (Number.isNaN(testId) || testId <= 0) {
    return res.status(400).json({ error: 'Invalid test id' });
  }

  db.get(
    `
      SELECT
        id,
        name,
        type,
        duration,
        extension_config,
        mcq_questions,
        leetcode_questions,
        test_code,
        scoring_config,
        created_at
      FROM tests
      WHERE id = ?
    `,
    [testId],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (!row) {
        return res.status(404).json({ error: 'Test not found' });
      }

      const safeParse = (value, fallback) => {
        if (!value) {
          return fallback;
        }

        try {
          return JSON.parse(value);
        } catch {
          return fallback;
        }
      };

      res.json({
        test: {
          id: row.id,
          title: row.name,
          type: row.type,
          duration: row.duration,
          testCode: row.test_code,
          createdAt: row.created_at,
          configuration: safeParse(row.extension_config, {}),
          mcqQuestions: safeParse(row.mcq_questions, []),
          leetcodeQuestions: safeParse(row.leetcode_questions, []),
          scoringConfig: safeParse(row.scoring_config, {})
        }
      });
    }
  );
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
syncTestCodesTable();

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
  console.log(`  POST /api/tests - Create test (requires auth)`);
  console.log(`  GET  /api/tests - Get created tests (requires auth)`);
  console.log(`  DELETE /api/tests/:id - Delete a test (requires auth)`);
  console.log(`  GET  /api/tests/:id - Get a test by id`);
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