import { createRoot } from 'react-dom/client';
import App from './App';
import './lib/blocks';
import { installGlobalErrorHandlers } from './lib/globalErrors';
import './styles/app.css';
import './styles/pair.css';
import './styles/error-boundary.css';

installGlobalErrorHandlers();

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing');

createRoot(root).render(<App />);
