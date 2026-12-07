import { createRoot } from 'react-dom/client';
import App from './App';
import './lib/blocks';
import './styles/app.css';
import './styles/pair.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing');

createRoot(root).render(<App />);
