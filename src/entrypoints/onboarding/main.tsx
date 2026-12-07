import React from 'react';
import ReactDOM from 'react-dom/client';
import '@/ui/styles/base.css';
import { OnboardingApp } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OnboardingApp />
  </React.StrictMode>,
);
