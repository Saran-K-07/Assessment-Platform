const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./db');

const EXTENSION_CRX_PATH = path.resolve(__dirname, '..', 'chrome-extension.crx');
const EXTENSION_MANIFEST_PATH = path.resolve(__dirname, '..', 'chrome-extension', 'manifest.json');

function readConfigFile() {
  const configPath = path.resolve(__dirname, '..', 'config.json');

  try {
    const rawConfig = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(rawConfig);
  } catch {
    return {};
  }
}

function normalizePort(value, fallbackPort) {
  const parsed = Number(value);
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }

  return fallbackPort;
}

const workspaceConfig = readConfigFile();
const serverConfig = workspaceConfig.server || {};
const frontendConfig = workspaceConfig.frontend || {};

const configuredServerIp = String(serverConfig.ip || '127.0.0.1').trim() || '127.0.0.1';
const configuredServerHost = String(serverConfig.host || '0.0.0.0').trim() || '0.0.0.0';
const configuredServerPort = normalizePort(serverConfig.port, 4300);
const configuredTestPageProtocol = String(serverConfig.testPage?.protocol || 'http').trim() || 'http';
const configuredTestPagePort = normalizePort(serverConfig.testPage?.port || frontendConfig.port, 5173);
const ENTERPRISE_EXTENSION_APP_ID = String(
  process.env.ENTERPRISE_EXTENSION_APP_ID || serverConfig.enterpriseExtensionAppId || ''
).trim();
const PUBLIC_BASE_URL = String(process.env.PUBLIC_BASE_URL || serverConfig.publicBaseUrl || '').trim();

const app = express();
const PORT = normalizePort(process.env.PORT, configuredServerPort);
const HOST = String(process.env.HOST || configuredServerHost).trim() || configuredServerHost;
const JWT_SECRET = process.env.JWT_SECRET || serverConfig.jwtSecret || 'your-secret-key-change-in-production';
const TEST_PAGE_BASE_URL = String(process.env.TEST_PAGE_BASE_URL || '').trim();
const DEFAULT_TEST_PAGE_BASE_URL = `${configuredTestPageProtocol}://${configuredServerIp}:${configuredTestPagePort}`;

function stripTrailingSlash(value) {
  return String(value || '').replace(/\/$/, '');
}

function getTestPageBaseUrl(req) {
  if (TEST_PAGE_BASE_URL) {
    return stripTrailingSlash(TEST_PAGE_BASE_URL);
  }

  const originHeader = stripTrailingSlash(req?.get('origin'));
  if (originHeader) {
    return originHeader;
  }

  const refererHeader = req?.get('referer');
  if (refererHeader) {
    try {
      const refererUrl = new URL(refererHeader);
      return stripTrailingSlash(refererUrl.origin);
    } catch {
      // Ignore invalid referer values and use fallback.
    }
  }

  return DEFAULT_TEST_PAGE_BASE_URL;
}

function buildTestUrl(req, testId) {
  return `${getTestPageBaseUrl(req)}/test/${testId}`;
}

function getPublicBaseUrl(req) {
  if (PUBLIC_BASE_URL) {
    return stripTrailingSlash(PUBLIC_BASE_URL);
  }

  const forwardedProto = String(req?.get('x-forwarded-proto') || '').split(',')[0].trim();
  const forwardedHost = String(req?.get('x-forwarded-host') || '').split(',')[0].trim();

  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  const requestProtocol = String(req?.protocol || configuredTestPageProtocol || 'http').trim() || 'http';
  const requestHost = String(req?.get('host') || '').trim();

  if (requestHost) {
    return `${requestProtocol}://${requestHost}`;
  }

  return `${configuredTestPageProtocol}://${configuredServerIp}:${PORT}`;
}

function getEnterpriseExtensionVersion() {
  try {
    const rawManifest = fs.readFileSync(EXTENSION_MANIFEST_PATH, 'utf8');
    const manifest = JSON.parse(rawManifest);
    const version = String(manifest.version || '').trim();
    return version || '1.0';
  } catch {
    return '1.0';
  }
}

// Middleware
app.use(cors()); // Allow cross-origin requests from extension
app.use(express.json({ limit: '1mb' }));

// Authentication middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          error: 'Token expired',
          tokenExpired: true,
          redirectTo: '/'
        });
      }

      return res.status(401).json({ error: 'Invalid token' });
    }
    req.user = user;
    next();
  });
}

function normalizeGroupName(groupName) {
  return String(groupName || '').trim().toLowerCase();
}

function normalizeRole(role) {
  const normalized = String(role || '').trim().toLowerCase();

  if (!normalized || normalized === 'user') {
    return 'student';
  }

  return normalized;
}

const allowedUserRoles = new Set(['admin', 'teacher', 'student']);

function isValidRole(role) {
  return allowedUserRoles.has(normalizeRole(role));
}

function isReservedWebGroup(groupName) {
  return normalizeGroupName(groupName) === 'sudoer';
}

function loadAuthenticatedIamUser(req, res, next) {
  db.get(
    'SELECT id, email, department, batch, group_name, role FROM users WHERE id = ?',
    [req.user.id],
    (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Database error while resolving user access' });
      }

      if (!user) {
        return res.status(401).json({ error: 'Authenticated user not found' });
      }

      req.iamUser = {
        ...user,
        role: normalizeRole(user.role),
        group_name: normalizeGroupName(user.group_name)
      };

      return next();
    }
  );
}

function requireIamAccess({ roles = [], groups = [] } = {}) {
  const normalizedAllowedRoles = new Set(roles.map((role) => normalizeRole(role)));
  const normalizedAllowedGroups = new Set(groups.map((group) => normalizeGroupName(group)));

  return (req, res, next) => {
    const iamUser = req.iamUser;

    if (!iamUser) {
      return res.status(500).json({ error: 'IAM context not available for authorization' });
    }

    const hasRoleAccess = normalizedAllowedRoles.size > 0 && normalizedAllowedRoles.has(iamUser.role);
    const hasGroupAccess = normalizedAllowedGroups.size > 0 && normalizedAllowedGroups.has(iamUser.group_name);

    if (!hasRoleAccess && !hasGroupAccess) {
      return res.status(403).json({
        error: 'Access denied: insufficient role/group permission'
      });
    }

    return next();
  };
}

const requireAdminOrSudoer = [
  authenticateToken,
  loadAuthenticatedIamUser,
  requireIamAccess({ roles: ['admin'], groups: ['sudoer'] })
];

const requireTeacherOrAdminOrSudoer = [
  authenticateToken,
  loadAuthenticatedIamUser,
  requireIamAccess({ roles: ['admin', 'teacher'], groups: ['sudoer'] })
];

// Auth endpoints
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, department, batch, group_name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (isReservedWebGroup(group_name)) {
      return res.status(403).json({ error: 'group_name "sudoer" cannot be set through web access' });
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
        { id: user.id, email: user.email, role: normalizeRole(user.role) },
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
          role: normalizeRole(user.role)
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

    res.json({
      user: {
        ...user,
        role: normalizeRole(user.role)
      }
    });
  });
});

app.post('/api/users', ...requireAdminOrSudoer, async (req, res) => {
  try {
    const {
      email,
      password,
      department = null,
      batch = null,
      group_name = null,
      role = 'student'
    } = req.body || {};

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedPassword = String(password || '');
    const normalizedRole = normalizeRole(role);

    if (!normalizedEmail || !normalizedPassword) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (isReservedWebGroup(group_name)) {
      return res.status(403).json({ error: 'group_name "sudoer" cannot be set through web access' });
    }

    if (!isValidRole(normalizedRole)) {
      return res.status(400).json({ error: 'Invalid role. Allowed roles: admin, teacher, student' });
    }

    db.get('SELECT id FROM users WHERE email = ?', [normalizedEmail], async (checkErr, existingUser) => {
      if (checkErr) {
        return res.status(500).json({ error: 'Database error while checking user' });
      }

      if (existingUser) {
        return res.status(400).json({ error: 'User with this email already exists' });
      }

      const hashedPassword = await bcrypt.hash(normalizedPassword, 10);

      db.run(
        `
          INSERT INTO users (email, password, department, batch, group_name, role)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
        [
          normalizedEmail,
          hashedPassword,
          department || null,
          batch || null,
          group_name || null,
          normalizedRole
        ],
        function(insertErr) {
          if (insertErr) {
            return res.status(500).json({ error: 'Failed to create user' });
          }

          return res.status(201).json({
            message: 'User created successfully',
            userId: this.lastID
          });
        }
      );
    });
  } catch {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/users', ...requireAdminOrSudoer, (req, res) => {
  db.all(
    `
      SELECT
        id,
        email,
        department,
        batch,
        group_name,
        role
      FROM users
      ORDER BY id DESC
    `,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error while loading users' });
      }

      return res.json({
        users: rows || []
      });
    }
  );
});

app.put('/api/users/:id', ...requireAdminOrSudoer, async (req, res) => {
  try {
    const userId = Number(req.params.id);

    if (Number.isNaN(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const {
      email,
      password,
      department = null,
      batch = null,
      group_name = null,
      role = 'student'
    } = req.body || {};

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedPassword = String(password || '');
    const normalizedRole = normalizeRole(role);

    if (!normalizedEmail) {
      return res.status(400).json({ error: 'Email is required' });
    }

    if (isReservedWebGroup(group_name)) {
      return res.status(403).json({ error: 'group_name "sudoer" cannot be set through web access' });
    }

    if (!isValidRole(normalizedRole)) {
      return res.status(400).json({ error: 'Invalid role. Allowed roles: admin, teacher, student' });
    }

    db.get('SELECT id FROM users WHERE id = ?', [userId], async (selectErr, existingUser) => {
      if (selectErr) {
        return res.status(500).json({ error: 'Database error while loading user' });
      }

      if (!existingUser) {
        return res.status(404).json({ error: 'User not found' });
      }

      db.get(
        'SELECT id FROM users WHERE email = ? AND id != ?',
        [normalizedEmail, userId],
        async (checkErr, duplicateUser) => {
          if (checkErr) {
            return res.status(500).json({ error: 'Database error while checking email' });
          }

          if (duplicateUser) {
            return res.status(400).json({ error: 'Another user already uses this email' });
          }

          if (normalizedPassword) {
            const hashedPassword = await bcrypt.hash(normalizedPassword, 10);

            db.run(
              `
                UPDATE users
                SET
                  email = ?,
                  password = ?,
                  department = ?,
                  batch = ?,
                  group_name = ?,
                  role = ?
                WHERE id = ?
              `,
              [
                normalizedEmail,
                hashedPassword,
                department || null,
                batch || null,
                group_name || null,
                normalizedRole,
                userId
              ],
              (updateErr) => {
                if (updateErr) {
                  return res.status(500).json({ error: 'Failed to update user' });
                }

                return res.json({ message: 'User updated successfully' });
              }
            );

            return;
          }

          db.run(
            `
              UPDATE users
              SET
                email = ?,
                department = ?,
                batch = ?,
                group_name = ?,
                role = ?
              WHERE id = ?
            `,
            [
              normalizedEmail,
              department || null,
              batch || null,
              group_name || null,
              normalizedRole,
              userId
            ],
            (updateErr) => {
              if (updateErr) {
                return res.status(500).json({ error: 'Failed to update user' });
              }

              return res.json({ message: 'User updated successfully' });
            }
          );
        }
      );
    });
  } catch {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/users/:id', ...requireAdminOrSudoer, (req, res) => {
  const userId = Number(req.params.id);

  if (Number.isNaN(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  if (userId === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }

  db.get('SELECT id FROM users WHERE id = ?', [userId], (selectErr, existingUser) => {
    if (selectErr) {
      return res.status(500).json({ error: 'Database error while loading user' });
    }

    if (!existingUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

      db.run(
        `
          DELETE FROM submissions
          WHERE test_id IN (
            SELECT id
            FROM tests
            WHERE created_by = ?
          )
        `,
        [userId],
        (deleteTestSubmissionsErr) => {
          if (deleteTestSubmissionsErr) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to delete submissions for created tests' });
          }

          db.run(
            `
              DELETE FROM test_codes
              WHERE test_code IN (
                SELECT test_code
                FROM tests
                WHERE created_by = ?
                  AND test_code IS NOT NULL
                  AND TRIM(test_code) <> ''
              )
            `,
            [userId],
            (deleteTestCodesErr) => {
              if (deleteTestCodesErr) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to delete test code mappings for user' });
              }

              db.run('DELETE FROM tests WHERE created_by = ?', [userId], (deleteTestsErr) => {
                if (deleteTestsErr) {
                  db.run('ROLLBACK');
                  return res.status(500).json({ error: 'Failed to delete tests for user' });
                }

                db.run('DELETE FROM submissions WHERE user_id = ?', [userId], (deleteUserSubmissionsErr) => {
                  if (deleteUserSubmissionsErr) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Failed to delete user submissions' });
                  }

                  db.run('DELETE FROM users WHERE id = ?', [userId], function(deleteErr) {
                    if (deleteErr) {
                      db.run('ROLLBACK');
                      return res.status(500).json({ error: 'Failed to delete user' });
                    }

                    db.run('COMMIT', (commitErr) => {
                      if (commitErr) {
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: 'Failed to finalize user deletion' });
                      }

                      return res.json({
                        message: 'User and related test data deleted successfully',
                        deletedUserId: userId
                      });
                    });
                  });
                });
              });
            }
          );
        }
      );
    });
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

  db.run(updateQuery, [getTestPageBaseUrl()], (updateErr) => {
    if (updateErr) {
      console.error('❌ Error syncing existing test URLs:', updateErr.message);
      return;
    }

    db.run(insertMissingQuery, [getTestPageBaseUrl()], (insertErr) => {
      if (insertErr) {
        console.error('❌ Error inserting missing test codes:', insertErr.message);
      }
    });
  });
}

function safeParseJson(value, fallback) {
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function toFiniteNumber(value, fallback = 0) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return fallback;
  }

  return numericValue;
}

function roundScore(value) {
  return Math.round((toFiniteNumber(value, 0) + Number.EPSILON) * 100) / 100;
}

function normalizeSelectedOptionIndexes(selectedOptionIndexes) {
  if (Array.isArray(selectedOptionIndexes)) {
    return [...new Set(selectedOptionIndexes
      .map((index) => Number(index))
      .filter((index) => Number.isInteger(index) && index >= 0))];
  }

  if (Number.isInteger(selectedOptionIndexes) && selectedOptionIndexes >= 0) {
    return [selectedOptionIndexes];
  }

  return [];
}

function buildMcqScoreBreakdown(mcqQuestions, mcqAnswers) {
  const questions = Array.isArray(mcqQuestions) ? mcqQuestions : [];
  const answerMap = mcqAnswers && typeof mcqAnswers === 'object' ? mcqAnswers : {};

  const questionBreakdown = questions.map((question, questionIndex) => {
    const options = Array.isArray(question?.options) ? question.options : [];
    const selectedOptionIndexes = normalizeSelectedOptionIndexes(answerMap[questionIndex]);
    const correctOptionIndexes = options
      .map((option, optionIndex) => (option?.isCorrect ? optionIndex : -1))
      .filter((optionIndex) => optionIndex >= 0);

    const rightMarks = toFiniteNumber(question?.rightMarks, 1);
    const negativeMarks = toFiniteNumber(question?.negativeMarks, 0);
    const normalizedNegativeScore = negativeMarks > 0 ? -negativeMarks : negativeMarks;

    const selectedSet = new Set(selectedOptionIndexes);
    const correctSet = new Set(correctOptionIndexes);

    const isUnanswered = selectedOptionIndexes.length === 0;
    const selectedOnlyCorrect = selectedOptionIndexes.every((optionIndex) => correctSet.has(optionIndex));
    const exactMatch =
      selectedOnlyCorrect &&
      selectedOptionIndexes.length > 0 &&
      selectedOptionIndexes.length === correctOptionIndexes.length;
    const hasWrongSelection = selectedOptionIndexes.some((optionIndex) => !correctSet.has(optionIndex));

    const partialMarksFromSelections = selectedOptionIndexes.reduce((sum, optionIndex) => {
      const option = options[optionIndex];
      if (!option) {
        return sum;
      }

      return sum + toFiniteNumber(option.partialMarks, 0);
    }, 0);

    let status = 'incorrect';
    let scoreAwarded = normalizedNegativeScore;

    if (isUnanswered) {
      status = 'unanswered';
      scoreAwarded = 0;
    } else if (exactMatch) {
      status = 'correct';
      scoreAwarded = rightMarks;
    } else if (partialMarksFromSelections > 0 && !hasWrongSelection) {
      status = 'partial';
      scoreAwarded = partialMarksFromSelections;
    }

    const selectedOptions = selectedOptionIndexes.map((optionIndex) => ({
      index: optionIndex,
      text: options[optionIndex]?.text || `Option ${optionIndex + 1}`,
      isCorrect: Boolean(options[optionIndex]?.isCorrect)
    }));

    const correctOptions = correctOptionIndexes.map((optionIndex) => ({
      index: optionIndex,
      text: options[optionIndex]?.text || `Option ${optionIndex + 1}`
    }));

    return {
      questionIndex,
      question: question?.question || `Question ${questionIndex + 1}`,
      selectedOptionIndexes,
      correctOptionIndexes,
      selectedOptions,
      correctOptions,
      rightMarks: roundScore(rightMarks),
      negativeMarks: roundScore(negativeMarks),
      scoreAwarded: roundScore(scoreAwarded),
      maxScore: roundScore(rightMarks),
      status
    };
  });

  const totalScore = roundScore(questionBreakdown.reduce((sum, item) => sum + item.scoreAwarded, 0));
  const maxScore = roundScore(questionBreakdown.reduce((sum, item) => sum + item.maxScore, 0));

  return {
    totalScore,
    maxScore,
    questionBreakdown
  };
}

function buildLeetcodeScoreBreakdown(leetcodeQuestions, latestLeetcodeSubmission) {
  const questions = Array.isArray(leetcodeQuestions) ? leetcodeQuestions : [];
  const latestSubmission = latestLeetcodeSubmission && typeof latestLeetcodeSubmission === 'object'
    ? latestLeetcodeSubmission
    : null;

  const matchingQuestion = latestSubmission
    ? questions.find((question, index) => {
      const configuredUrl = String(question?.url || '').trim();
      const submittedUrl = String(latestSubmission?.questionUrl || '').trim();

      if (configuredUrl && submittedUrl && submittedUrl.startsWith(configuredUrl)) {
        return true;
      }

      return Number(latestSubmission?.questionIndex) === index;
    })
    : null;

  const fallbackQuestion = questions[0] || null;
  const effectiveQuestion = matchingQuestion || fallbackQuestion;
  const maxScore = roundScore(toFiniteNumber(effectiveQuestion?.maxMarks, 0));
  const configuredMaxTestcases = Math.max(0, Math.trunc(toFiniteNumber(effectiveQuestion?.maxTestcases, 0)));

  const passed = toFiniteNumber(latestSubmission?.testCases?.passed, 0);
  const reportedTotal = toFiniteNumber(latestSubmission?.testCases?.total, 0);
  const effectiveTotal = configuredMaxTestcases > 0
    ? configuredMaxTestcases
    : reportedTotal;

  const ratio = effectiveTotal > 0
    ? Math.max(0, Math.min(1, passed / effectiveTotal))
    : 0;

  const awardedScore = roundScore(maxScore * ratio);

  return {
    totalScore: awardedScore,
    maxScore,
    latestSubmission: latestSubmission
      ? {
          status: latestSubmission.status || 'unknown',
          problemName: latestSubmission.problemName || null,
          questionUrl: latestSubmission.questionUrl || null,
          language: latestSubmission.language || null,
          runtime: latestSubmission.runtime || null,
          memory: latestSubmission.memory || null,
          code: latestSubmission.code || null,
          timestamp: latestSubmission.timestamp || null,
          testCases: {
            passed,
            total: effectiveTotal
          },
          scoreAwarded: awardedScore,
          maxScore
        }
      : null
  };
}

function buildSubmissionScoredResult(testRow, submissionAnswerPayload) {
  const answers = submissionAnswerPayload?.answers || {};
  const mcqAnswers = answers?.mcqAnswers || {};
  const latestLeetcodeSubmission = answers?.latestLeetcodeSubmission || null;

  const mcqQuestions = safeParseJson(testRow?.mcq_questions, []);
  const leetcodeQuestions = safeParseJson(testRow?.leetcode_questions, []);

  const mcq = buildMcqScoreBreakdown(mcqQuestions, mcqAnswers);
  const leetcode = buildLeetcodeScoreBreakdown(leetcodeQuestions, latestLeetcodeSubmission);

  return {
    submittedByEmail: submissionAnswerPayload?.submittedByEmail || null,
    startedAt: submissionAnswerPayload?.startedAt || null,
    submittedAt: submissionAnswerPayload?.submittedAt || null,
    mcq,
    leetcode,
    totalScore: roundScore(mcq.totalScore + leetcode.totalScore),
    maxScore: roundScore(mcq.maxScore + leetcode.maxScore)
  };
}

app.post('/api/tests', ...requireTeacherOrAdminOrSudoer, (req, res) => {
  try {
    const {
      title,
      testCode,
      duration,
      attemptCount,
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

    const parsedAttemptCount = Number(attemptCount ?? 1);
    if (!Number.isInteger(parsedAttemptCount) || parsedAttemptCount <= 0) {
      return res.status(400).json({ error: 'Attempt count must be a positive integer' });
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
          attempt_count,
          extension_config,
          created_by,
          mcq_questions,
          leetcode_questions,
          test_code,
          scoring_config
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        title,
        testType,
        parsedDuration,
        parsedAttemptCount,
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
        const testUrl = buildTestUrl(req, testId);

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

app.put('/api/tests/:id', ...requireTeacherOrAdminOrSudoer, (req, res) => {
  const testId = Number(req.params.id);

  if (Number.isNaN(testId) || testId <= 0) {
    return res.status(400).json({ error: 'Invalid test id' });
  }

  const {
    title,
    testCode,
    duration,
    attemptCount,
    configuration,
    mcq,
    leetcode
  } = req.body || {};

  if (!title || !testCode || !duration) {
    return res.status(400).json({
      error: 'Test title, test code and test duration are required'
    });
  }

  const parsedDuration = Number(duration);
  if (Number.isNaN(parsedDuration) || parsedDuration <= 0) {
    return res.status(400).json({ error: 'Test duration must be a positive number' });
  }

  const parsedAttemptCount = Number(attemptCount ?? 1);
  if (!Number.isInteger(parsedAttemptCount) || parsedAttemptCount <= 0) {
    return res.status(400).json({ error: 'Attempt count must be a positive integer' });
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

      const isAdminOrSudoer = req.iamUser?.role === 'admin' || req.iamUser?.group_name === 'sudoer';
      if (!isAdminOrSudoer && existingTest.created_by !== req.user.id) {
        return res.status(403).json({ error: 'You are not allowed to edit this test' });
      }

      db.get(
        'SELECT id FROM tests WHERE test_code = ? AND id != ?',
        [testCode, testId],
        (codeErr, duplicateTest) => {
          if (codeErr) {
            return res.status(500).json({ error: 'Database error while checking test code' });
          }

          if (duplicateTest) {
            return res.status(400).json({ error: 'Test code already exists' });
          }

          const updateQuery = `
            UPDATE tests
            SET
              name = ?,
              type = ?,
              duration = ?,
              attempt_count = ?,
              extension_config = ?,
              mcq_questions = ?,
              leetcode_questions = ?,
              test_code = ?,
              scoring_config = ?
            WHERE id = ?
          `;

          const updateValues = [
            title,
            testType,
            parsedDuration,
            parsedAttemptCount,
            JSON.stringify(configuration || {}),
            JSON.stringify(mcqQuestions),
            JSON.stringify(leetcodeQuestions),
            testCode,
            JSON.stringify({
              mcqGeneral: mcq?.generalScoring || { rightMarks: 1, negativeMarks: 0 }
            }),
            testId
          ];

          db.run(updateQuery, updateValues, function(updateErr) {
            if (updateErr) {
              return res.status(500).json({ error: 'Failed to update test' });
            }

            const testUrl = buildTestUrl(req, testId);

            db.run(
              `
                INSERT INTO test_codes (test_code, test_url)
                VALUES (?, ?)
                ON CONFLICT(test_code) DO UPDATE SET
                  test_url = excluded.test_url
              `,
              [testCode, testUrl],
              (upsertCodeErr) => {
                if (upsertCodeErr) {
                  return res.status(500).json({ error: 'Test updated but failed to sync test code mapping' });
                }

                if (existingTest.test_code === testCode) {
                  return res.json({
                    message: 'Test updated successfully',
                    testId,
                    testUrl
                  });
                }

                db.run(
                  'DELETE FROM test_codes WHERE test_code = ?',
                  [existingTest.test_code],
                  (deleteOldCodeErr) => {
                    if (deleteOldCodeErr) {
                      return res.status(500).json({ error: 'Test updated but failed to remove old test code mapping' });
                    }

                    return res.json({
                      message: 'Test updated successfully',
                      testId,
                      testUrl
                    });
                  }
                );
              }
            );
          });
        }
      );
    }
  );
});

app.get('/api/tests', ...requireTeacherOrAdminOrSudoer, (req, res) => {
  const canManageAllTests = req.iamUser?.role === 'admin' || req.iamUser?.group_name === 'sudoer';
  const listQuery = canManageAllTests
    ? `
      SELECT
        id,
        name,
        type,
        duration,
        attempt_count,
        test_code,
        created_at,
        created_by
      FROM tests
      ORDER BY id DESC
    `
    : `
      SELECT
        id,
        name,
        type,
        duration,
        attempt_count,
        test_code,
        created_at,
        created_by
      FROM tests
      WHERE created_by = ?
      ORDER BY id DESC
    `;
  const listParams = canManageAllTests ? [] : [req.user.id];

  db.all(
    listQuery,
    listParams,
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      const tests = (rows || []).map((row) => ({
        id: row.id,
        title: row.name,
        type: row.type,
        duration: row.duration,
        attemptCount: row.attempt_count || 1,
        testCode: row.test_code,
        createdAt: row.created_at,
        createdBy: row.created_by,
        testUrl: buildTestUrl(req, row.id)
      }));

      res.json({ tests });
    }
  );
});

app.delete('/api/tests/:id', ...requireTeacherOrAdminOrSudoer, (req, res) => {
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

      const isAdminOrSudoer = req.iamUser?.role === 'admin' || req.iamUser?.group_name === 'sudoer';
      if (!isAdminOrSudoer && existingTest.created_by !== req.user.id) {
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

app.get('/api/tests/:id/submissions', ...requireTeacherOrAdminOrSudoer, (req, res) => {
  const testId = Number(req.params.id);

  if (Number.isNaN(testId) || testId <= 0) {
    return res.status(400).json({ error: 'Invalid test id' });
  }

  db.get(
    `
      SELECT
        id,
        created_by,
        mcq_questions,
        leetcode_questions,
        scoring_config
      FROM tests
      WHERE id = ?
    `,
    [testId],
    (testErr, testRow) => {
      if (testErr) {
        return res.status(500).json({ error: 'Database error while loading test' });
      }

      if (!testRow) {
        return res.status(404).json({ error: 'Test not found' });
      }

      const isAdminOrSudoer = req.iamUser?.role === 'admin' || req.iamUser?.group_name === 'sudoer';
      if (!isAdminOrSudoer && testRow.created_by !== req.user.id) {
        return res.status(403).json({ error: 'You are not allowed to view submissions for this test' });
      }

      db.all(
        `
          SELECT
            submissions.id,
            submissions.user_id,
            submissions.answer,
            submissions.submitted_at,
            users.email AS user_email
          FROM submissions
          LEFT JOIN users ON users.id = submissions.user_id
          WHERE test_id = ?
          ORDER BY submissions.submitted_at DESC, submissions.id DESC
        `,
        [testId],
        (submissionErr, rows) => {
          if (submissionErr) {
            return res.status(500).json({ error: 'Database error while loading submissions' });
          }

          const attemptsPerParticipant = new Map();

          const submissions = (rows || []).map((row) => {
            const parsedAnswer = safeParseJson(row.answer, {});
            const scoredResult = buildSubmissionScoredResult(testRow, parsedAnswer);
            const participantEmail = parsedAnswer?.submittedByEmail || row.user_email || null;
            const participantKey = row.user_id
              ? `user:${row.user_id}`
              : participantEmail
                ? `email:${participantEmail}`
                : 'anonymous';
            const usedAttemptCount = (attemptsPerParticipant.get(participantKey) || 0) + 1;
            attemptsPerParticipant.set(participantKey, usedAttemptCount);

            return {
              id: row.id,
              userId: row.user_id,
              submittedAt: row.submitted_at,
              type: parsedAnswer?.type || 'combined',
              submittedByEmail: participantEmail,
              participantKey,
              attemptNumber: usedAttemptCount,
              startedAt: parsedAnswer?.startedAt || null,
              rawAnswers: parsedAnswer?.answers || {},
              scoredResult
            };
          });

          return res.json({
            testId,
            totalSubmissions: submissions.length,
            submissions
          });
        }
      );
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
        attempt_count,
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

      res.json({
        test: {
          id: row.id,
          title: row.name,
          type: row.type,
          duration: row.duration,
          attemptCount: row.attempt_count || 1,
          testCode: row.test_code,
          createdAt: row.created_at,
          configuration: safeParseJson(row.extension_config, {}),
          mcqQuestions: safeParseJson(row.mcq_questions, []),
          leetcodeQuestions: safeParseJson(row.leetcode_questions, []),
          scoringConfig: safeParseJson(row.scoring_config, {})
        }
      });
    }
  );
});

app.post('/api/tests/:id/submit', (req, res) => {
  const testId = Number(req.params.id);

  if (Number.isNaN(testId) || testId <= 0) {
    return res.status(400).json({ error: 'Invalid test id' });
  }

  const payload = req.body || {};
  const answersPayload = payload.answers || {};
  const mcqAnswers = answersPayload.mcqAnswers || {};
  const latestLeetcodeSubmission = answersPayload.latestLeetcodeSubmission || null;
  const submittedByEmail = payload.submittedBy?.email || null;
  const submittedAt = payload.submittedAt || new Date().toISOString();

  let authenticatedUserId = null;
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (bearerToken) {
    try {
      const decoded = jwt.verify(bearerToken, JWT_SECRET);
      authenticatedUserId = decoded?.id || null;
    } catch {
      authenticatedUserId = null;
    }
  }

  db.get('SELECT id, attempt_count FROM tests WHERE id = ?', [testId], (testErr, testRow) => {
    if (testErr) {
      return res.status(500).json({ error: 'Database error while validating test' });
    }

    if (!testRow) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const normalizedMcqAnswers = Object.entries(mcqAnswers).reduce((accumulator, [questionIndex, selectedOptionIndexes]) => {
      const parsedQuestionIndex = Number(questionIndex);
      if (Number.isNaN(parsedQuestionIndex)) {
        return accumulator;
      }

      accumulator[parsedQuestionIndex] = Array.isArray(selectedOptionIndexes)
        ? selectedOptionIndexes
        : [];

      return accumulator;
    }, {});

    const combinedAnswerPayload = {
      type: 'combined',
      submittedByEmail,
      startedAt: payload.startedAt || null,
      submittedAt,
      answers: {
        mcqAnswers: normalizedMcqAnswers,
        latestLeetcodeSubmission: latestLeetcodeSubmission && typeof latestLeetcodeSubmission === 'object'
          ? latestLeetcodeSubmission
          : null
      },
      note: Object.keys(normalizedMcqAnswers).length === 0 && !latestLeetcodeSubmission
        ? 'No answers were captured for this attempt'
        : null
    };

    const singleRowToInsert = {
      userId: authenticatedUserId,
      testId,
      questionId: null,
      answer: JSON.stringify(combinedAnswerPayload),
      isCorrect: null,
      submittedAt
    };

    const allowedAttemptCount = Math.max(1, Number(testRow.attempt_count || 1));

    const countQuery = authenticatedUserId
      ? 'SELECT COUNT(*) AS total FROM submissions WHERE test_id = ? AND user_id = ?'
      : submittedByEmail
        ? "SELECT COUNT(*) AS total FROM submissions WHERE test_id = ? AND answer LIKE ?"
        : 'SELECT COUNT(*) AS total FROM submissions WHERE test_id = ? AND user_id IS NULL';
    const countParams = authenticatedUserId
      ? [testId, authenticatedUserId]
      : submittedByEmail
        ? [testId, `%\"submittedByEmail\":\"${submittedByEmail}\"%`]
        : [testId];

    const latestSubmissionQuery = authenticatedUserId
      ? 'SELECT id FROM submissions WHERE test_id = ? AND user_id = ? ORDER BY submitted_at DESC, id DESC LIMIT 1'
      : submittedByEmail
        ? "SELECT id FROM submissions WHERE test_id = ? AND answer LIKE ? ORDER BY submitted_at DESC, id DESC LIMIT 1"
        : 'SELECT id FROM submissions WHERE test_id = ? AND user_id IS NULL ORDER BY submitted_at DESC, id DESC LIMIT 1';
    const latestSubmissionParams = countParams;

    db.get(countQuery, countParams, (countErr, countRow) => {
      if (countErr) {
        return res.status(500).json({ error: 'Failed to validate submission attempts' });
      }

      const usedAttempts = Number(countRow?.total || 0);
      if (usedAttempts >= allowedAttemptCount) {
        db.get(latestSubmissionQuery, latestSubmissionParams, (latestErr, latestRow) => {
          if (latestErr) {
            return res.status(500).json({ error: 'Failed to locate previous submission for reattempt' });
          }

          if (!latestRow?.id) {
            return res.status(400).json({
              error: `Maximum attempt limit reached (${allowedAttemptCount})`
            });
          }

          db.run(
            `
              UPDATE submissions
              SET
                answer = ?,
                is_correct = ?,
                submitted_at = ?
              WHERE id = ?
            `,
            [
              singleRowToInsert.answer,
              singleRowToInsert.isCorrect,
              singleRowToInsert.submittedAt,
              latestRow.id
            ],
            function(updateErr) {
              if (updateErr) {
                return res.status(500).json({ error: 'Failed to replace previous test submission' });
              }

              return res.status(200).json({
                success: true,
                message: 'Test submission updated successfully',
                replacedExistingSubmission: true,
                storedRows: 1,
                attemptsUsed: allowedAttemptCount,
                attemptsAllowed: allowedAttemptCount
              });
            }
          );
        });

        return;
      }

      const insertQuery = `
        INSERT INTO submissions (
          user_id,
          test_id,
          question_id,
          answer,
          is_correct,
          submitted_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `;

      db.run(
        insertQuery,
        [
          singleRowToInsert.userId,
          singleRowToInsert.testId,
          singleRowToInsert.questionId,
          singleRowToInsert.answer,
          singleRowToInsert.isCorrect,
          singleRowToInsert.submittedAt
        ],
        (insertErr) => {
          if (insertErr) {
            return res.status(500).json({ error: 'Failed to store test submission' });
          }

          return res.status(200).json({
            success: true,
            message: 'Test submitted successfully',
            storedRows: 1,
            attemptsUsed: usedAttempts + 1,
            attemptsAllowed: allowedAttemptCount
          });
        }
      );
    });
  });
});

syncTestCodesTable();

// Test code endpoint
app.post('/api/test', authenticateToken, (req, res) => {
  try {
    const { testCode } = req.body;

    if (!testCode) {
      return res.status(400).json({ error: 'Test code is required' });
    }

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

app.get(['/download', '/api/extension/download'], (req, res) => {
  try {
    if (!fs.existsSync(EXTENSION_CRX_PATH)) {
      return res.status(404).json({ error: 'chrome-extension.crx not found in workspace root' });
    }

    res.setHeader('Content-Type', 'application/x-chrome-extension');
    return res.download(EXTENSION_CRX_PATH, 'chrome-extension.crx');
  } catch (error) {
    console.error('❌ Error serving extension CRX:', error);
    return res.status(500).json({ error: 'Failed to download extension CRX package' });
  }
});

app.get(['/enterprise/extension-updates.xml', '/api/extension/enterprise-updates.xml'], (req, res) => {
  try {
    if (!ENTERPRISE_EXTENSION_APP_ID) {
      return res.status(400).json({
        error: 'ENTERPRISE_EXTENSION_APP_ID is required to generate enterprise update manifest'
      });
    }

    if (!fs.existsSync(EXTENSION_CRX_PATH)) {
      return res.status(404).json({ error: 'chrome-extension.crx not found in workspace root' });
    }

    const publicBaseUrl = getPublicBaseUrl(req);
    const version = getEnterpriseExtensionVersion();
    const codebaseUrl = `${publicBaseUrl}/download`;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">\n` +
      `  <app appid="${ENTERPRISE_EXTENSION_APP_ID}">\n` +
      `    <updatecheck codebase="${codebaseUrl}" version="${version}" />\n` +
      `  </app>\n` +
      `</gupdate>\n`;

    res.setHeader('Cache-Control', 'no-store');
    res.type('application/xml');
    return res.send(xml);
  } catch (error) {
    console.error('❌ Error generating enterprise update manifest:', error);
    return res.status(500).json({ error: 'Failed to generate enterprise update manifest' });
  }
});

// Serve test page
app.get('/test', (req, res) => {
  res.sendFile(path.join(__dirname, '../chrome-extension/test.html'));
});

// Start server
const server = app.listen(PORT, HOST, () => {
  return;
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