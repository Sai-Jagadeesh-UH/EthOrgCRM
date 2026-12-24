import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Dashboard } from '../Dashboard';
import { RedirectToAccess } from '../RedirectToAccess';
import '../styles.css';

window.addEventListener('ethorg:session-ended', () => window.location.replace('/login'));
ReactDOM.createRoot(document.getElementById('root')!).render(
  <BrowserRouter><Routes>
    <Route path="/client" element={<Dashboard role="client"  />} />
    <Route path="*" element={<RedirectToAccess />} />
  </Routes></BrowserRouter>
);
