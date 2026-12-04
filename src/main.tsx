import '@fontsource-variable/inter';
import './style.css';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { FitProvider } from './state';

createRoot(document.getElementById('root')!).render(<HashRouter><FitProvider><App /></FitProvider></HashRouter>);
