import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import SessionEditorPage from './pages/SessionEditorPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login onLogin={(t)=>{localStorage.setItem('token',t);location.href='/dashboard';}} />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/session" element={<SessionEditorPage />} />
      </Routes>
    </BrowserRouter>
  );
}
