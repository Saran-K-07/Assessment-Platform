const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors()); // Allow cross-origin requests from extension
app.use(bodyParser.json());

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
  console.log(`  GET  /health - Health check`);
  console.log(`📁 Data stored in: ${submissionsFile}`);
  console.log('---');
});