/**
 * The site's entry point. It shows the About page at `/about`, and the page for a town's finances at every other
 * address, because the host sends the same HTML file for all of them.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { AboutPage } from './AboutPage.tsx';
import App from './App.tsx';

const isAboutPage = /^\/about\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(<StrictMode>{isAboutPage ? <AboutPage /> : <App />}</StrictMode>);
