const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'your-secret-key'; // In production, use environment variable

// Middleware
app.use(cors()); // Allow cross-origin requests from extension
app.use(bodyParser.json());

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
  const token = req.header('Authorization')?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied' });
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
};

// Login route
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }
  db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    if (!user) {
      // Create new user if doesn't exist
      const hashedPassword = await bcrypt.hash(password, 10);
      db.run(
        'INSERT INTO users (email, password, department, batch, group_name, role) VALUES (?, ?, ?, ?, ?, ?)',
        [email, hashedPassword, 'Engineering', '2024', 'Group A', 'user'],
        function(err) {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }
          const newUser = { id: this.lastID, email, department: 'Engineering', batch: '2024', group_name: 'Group A', role: 'user' };
          const token = jwt.sign({ id: newUser.id, email: newUser.email }, JWT_SECRET);
          res.json({ token, user: newUser });
        }
      );
    } else {
      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET);
      res.json({ token, user: { id: user.id, email: user.email, department: user.department, batch: user.batch, group_name: user.group_name, role: user.role } });
    }
  });
});

// Register route (for admin or initial setup)
app.post('/api/register', async (req, res) => {
  const { email, password, department, batch, group_name } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  db.run('INSERT INTO users (email, password, department, batch, group_name) VALUES (?, ?, ?, ?, ?)',
    [email, hashedPassword, department, batch, group_name], function(err) {
    if (err) {
      return res.status(500).json({ error: 'Error creating user' });
    }
    res.status(201).json({ message: 'User created', id: this.lastID });
  });
});

// Protected route example
app.get('/api/profile', authenticateToken, (req, res) => {
  db.get('SELECT id, email, department, batch, group_name, role FROM users WHERE id = ?', [req.user.id], (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(user);
  });
});

// Initialize default user
(async () => {
  const hashedPassword = await bcrypt.hash('24149052', 10);
  db.run(`INSERT OR IGNORE INTO users (email, password, department, batch, group_name, role) VALUES (?, ?, ?, ?, ?, ?)`,
    ['24149052@drngpit.ac.in', hashedPassword, 'CSE', '2024', 'A', 'admin'], (err) => {
    if (err) console.error('Error inserting default user:', err);
    else console.log('Default user added or already exists');
  });
})();

// In-memory storage for submissions (in production, use a database)
let submissions = [];

// Load existing submissions from file if exists
const submissionsFile = path.join(__dirname, 'submissions.json');
if (fs.existsSync(submissionsFile)) {
  try {
    const data = fs.readFileSync(submissionsFile, 'utf8');
    submissions = JSON.parse(data);
    console.log(`📁 Loaded ${submissions.length} existing submissions from submissions.json`);
  } catch (error) {
    console.error('❌ Error loading submissions:', error);
    submissions = [];
  }
} else {
  // Create empty submissions file
  try {
    fs.writeFileSync(submissionsFile, JSON.stringify([], null, 2));
    console.log('📄 Created new submissions.json file');
  } catch (error) {
    console.error('❌ Error creating submissions.json:', error);
  }
}

// Function to save submissions to file
function saveSubmissions() {
  try {
    fs.writeFileSync(submissionsFile, JSON.stringify(submissions, null, 2));
    console.log(`💾 Saved ${submissions.length} submissions to submissions.json`);
  } catch (error) {
    console.error('❌ Error saving submissions:', error);
  }
}

// POST endpoint to receive submission data
app.post('/api/submissions', (req, res) => {
  try {
    const submissionData = req.body;

    // Log the incoming request
    console.log(`[${new Date().toISOString()}] POST /api/submissions`);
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

// GET endpoint to get current user info
app.get('/api/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

// POST endpoint to create a test
app.post('/api/tests', authenticateToken, (req, res) => {
  const { name, description, type, questions, duration, scheduled_time, extension_config } = req.body;
  
  if (!name || !type || !questions || !duration) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const questionsJson = JSON.stringify(questions);
  const extensionConfigJson = extension_config ? JSON.stringify(extension_config) : null;
  // Convert empty string to null so SQLite doesn't store an invalid datetime
  const scheduledTime = scheduled_time || null;

  db.run(
    `INSERT INTO tests (name, description, type, questions, duration, scheduled_time, extension_config, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description, type, questionsJson, duration, scheduledTime, extensionConfigJson, req.user.id],
    function(err) {
      if (err) {
        console.error('Error creating test:', err.message);
        return res.status(500).json({ error: 'Database error: ' + err.message });
      }
      res.json({ id: this.lastID, message: 'Test created successfully' });
    }
  );
});

// GET endpoint to get all tests
app.get('/api/tests', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM tests ORDER BY created_at DESC`, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(rows);
  });
});

// GET endpoint to get a specific test
app.get('/api/tests/:id', authenticateToken, (req, res) => {
  const testId = req.params.id;
  db.get(`SELECT * FROM tests WHERE id = ?`, [testId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    if (!row) {
      return res.status(404).json({ error: 'Test not found' });
    }
    res.json(row);
  });
});

// GET endpoint to get questions for a specific test
app.get('/api/tests/:id/questions', authenticateToken, (req, res) => {
  const testId = req.params.id;
  db.get(`SELECT * FROM tests WHERE id = ?`, [testId], (err, test) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const questionIds = JSON.parse(test.questions);
    const mcqIds = questionIds.filter(id => id <= 5); // Assuming MCQ ids 1-5
    const codingIds = questionIds.filter(id => id > 5); // Assuming coding ids 6+

    // For now, return hardcoded questions based on ids
    // In future, fetch from database
    const mcqQuestions = [
      { id: 1, question: "What is the capital of France?", options: ["London", "Berlin", "Paris", "Madrid"], correct: "Paris" },
      { id: 2, question: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter", "Saturn"], correct: "Mars" },
      { id: 3, question: "What is 2 + 2?", options: ["3", "4", "5", "6"], correct: "4" },
      { id: 4, question: "Who wrote 'Romeo and Juliet'?", options: ["Shakespeare", "Dickens", "Austen", "Hemingway"], correct: "Shakespeare" },
      { id: 5, question: "What is the largest ocean on Earth?", options: ["Atlantic", "Indian", "Arctic", "Pacific"], correct: "Pacific" }
    ].filter(q => mcqIds.includes(q.id));

    const codingQuestions = [
      { id: 6, title: "Two Sum", description: "Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.", example: "Input: nums = [2,7,11,15], target = 9\nOutput: [0,1]", url: "https://leetcode.com/problems/two-sum/" },
      { id: 7, title: "Reverse String", description: "Write a function that reverses a string.", example: "Input: s = ['h','e','l','l','o']\nOutput: ['o','l','l','e','h']", url: "https://leetcode.com/problems/reverse-string/" }
    ].filter(q => codingIds.includes(q.id));

    res.json({ mcq: mcqQuestions, coding: codingQuestions, test: { name: test.name, description: test.description, duration: test.duration, scheduled_time: test.scheduled_time } });
  });
});

// GET endpoint to get questions
app.get('/api/questions', (req, res) => {
  const questions = {
    mcq: [
      {
        id: 1,
        question: "What is the capital of France?",
        options: ["London", "Berlin", "Paris", "Madrid"],
        correct: "Paris"
      },
      {
        id: 2,
        question: "Which planet is known as the Red Planet?",
        options: ["Venus", "Mars", "Jupiter", "Saturn"],
        correct: "Mars"
      },
      {
        id: 3,
        question: "What is 2 + 2?",
        options: ["3", "4", "5", "6"],
        correct: "4"
      },
      {
        id: 4,
        question: "Who wrote 'Romeo and Juliet'?",
        options: ["Shakespeare", "Dickens", "Austen", "Hemingway"],
        correct: "Shakespeare"
      },
      {
        id: 5,
        question: "What is the largest ocean on Earth?",
        options: ["Atlantic", "Indian", "Arctic", "Pacific"],
        correct: "Pacific"
      }
    ],
    coding: [
      {
        id: 6,
        title: "Two Sum",
        description: "Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target. You may assume that each input would have exactly one solution, and you may not use the same element twice.",
        example: "Input: nums = [2,7,11,15], target = 9\nOutput: [0,1]\nExplanation: Because nums[0] + nums[1] == 9, we return [0, 1].",
        url: "https://leetcode.com/problems/two-sum/"
      },
      {
        id: 7,
        title: "Reverse String",
        description: "Write a function that reverses a string. The input string is given as an array of characters s.",
        example: "Input: s = ['h','e','l','l','o']\nOutput: ['o','l','l','e','h']",
        url: "https://leetcode.com/problems/reverse-string/"
      }
    ]
  };
  res.json(questions);
});

// Template blank page endpoint
app.get('/template', (req, res) => {
  res.send('');
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 LeetCode Submission Server running on port ${PORT}`);
  console.log(`📡 Server URL: http://localhost:${PORT}`);
  console.log(`📋 API endpoints:`);
  console.log(`  POST /api/submissions - Submit data`);
  console.log(`  GET  /api/submissions - Get all submissions`);
  console.log(`  GET  /api/submissions/:problemName - Get submissions for problem`);
  console.log(`  GET  /api/stats - Get statistics`);
  console.log(`  GET  /api/me - Get current user info`);
  console.log(`  POST /api/tests - Create a test`);
  console.log(`  GET  /api/tests - Get all tests`);
  console.log(`  GET  /api/tests/:id - Get specific test`);
  console.log(`  GET  /api/tests/:id/questions - Get questions for a test`);
  console.log(`  GET  /api/questions - Get test questions`);
  console.log(`  GET  /template - Blank template page`);
  console.log(`  GET  /health - Health check`);
  console.log(`📁 Data stored in: ${submissionsFile}`);
  console.log('---');
});