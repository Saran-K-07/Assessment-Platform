import { useState, useEffect } from 'react'
import { Routes, Route, Link, Navigate } from 'react-router-dom'
import axios from 'axios'
import './App.css'
import Test from './Test.jsx'
import CreateTest from './CreateTest.jsx'

function App() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [error, setError] = useState('')

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      axios.get('/api/me')
        .then(res => setUser(res.data.user))
        .catch(() => {
          localStorage.removeItem('token');
          setToken('');
          delete axios.defaults.headers.common['Authorization'];
        });
    }
  }, [token]);

  const handleLogin = async (e) => {
    e.preventDefault()
    try {
      const response = await axios.post('/api/login', { email, password })
      const newToken = response.data.token
      setToken(newToken)
      setUser(response.data.user)
      setError('')
      localStorage.setItem('token', newToken)
      axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed')
    }
  }

  const handleLogout = () => {
    setUser(null)
    setToken('')
    localStorage.removeItem('token')
    delete axios.defaults.headers.common['Authorization'];
  }

  return (
    <Routes>
      <Route path="/template" element={<Test />} />
      <Route path="/test/:id" element={<Test />} />
      <Route path="/create-test" element={token ? <CreateTest /> : <Navigate to="/" />} />
      <Route path="/" element={
        user ? (
          <div className="dashboard">
            <h1>Welcome to IAmNeo Assessment Platform</h1>
            <p>Email: {user.email}</p>
            <p>Department: {user.department}</p>
            <p>Batch: {user.batch}</p>
            <p>Group: {user.group_name}</p>
            <p>Role: {user.role}</p>
            <div style={{ marginTop: '20px' }}>
              <Link to="/create-test" style={{ padding: '10px 20px', backgroundColor: '#28a745', color: 'white', textDecoration: 'none', borderRadius: '4px', marginRight: '10px' }}>Create Test</Link>
              <button onClick={handleLogout}>Logout</button>
            </div>
          </div>
        ) : (
          <div className="login-container">
            <h1>Login to IAmNeo</h1>
            <form onSubmit={handleLogin}>
              <div>
                <label>Email:</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label>Password:</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              {error && <p className="error">{error}</p>}
              <button type="submit">Login</button>
            </form>
          </div>
        )
      } />
    </Routes>
  )
}

export default App
