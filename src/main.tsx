import './lib/authRedirect.ts';
import { applyBrandAccent, readCachedBrandAccent } from './lib/brandAccent.ts';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const cachedAccent = readCachedBrandAccent();
if (cachedAccent) {
  applyBrandAccent(cachedAccent);
}

createRoot(document.getElementById('root')!).render(<App />);
