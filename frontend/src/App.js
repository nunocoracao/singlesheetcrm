import React, { useState, useEffect } from 'react';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

function App() {
  const [status, setStatus] = useState('Loading...');

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then(res => res.json())
      .then(data => setStatus(`API Status: ${data.status}`))
      .catch(err => setStatus('API Status: unavailable'));
  }, []);

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif' }}>
      <h1>SingleSheet CRM</h1>
      <p>{status}</p>
    </div>
  );
}

export default App;
