import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Dashboard } from '../Dashboard';
import { RedirectToAccess } from '../RedirectToAccess';
import '../styles.css';
import ManageClients from '../ManageClients';
import { Admin } from '../portal/Admin';
window.addEventListener('ethorg:session-ended', () => window.location.replace('/login'));
ReactDOM.createRoot(document.getElementById('root')!).render(
  <BrowserRouter><Routes>
    <Route path="/admin" element={<Dashboard role="admin" Admin={Admin} manageClients={<div className="access-root"><ManageClients /></div>} />} />
    <Route path="*" element={<RedirectToAccess />} />
  </Routes></BrowserRouter>
);
