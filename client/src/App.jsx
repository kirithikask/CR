import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Register from './pages/Register.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login onLogin={(t)=>{localStorage.setItem('token',t);location.href='/dashboard';}} />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/register" element={<Register onRegister={(t)=>{localStorage.setItem('token',t);location.href='/dashboard';}} />} />
      </Routes>
    </BrowserRouter>
  );
}
