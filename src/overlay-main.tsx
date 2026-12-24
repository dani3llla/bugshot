import React from 'react';
import ReactDOM from 'react-dom/client';
import { CaptureOverlay } from './overlay/CaptureOverlay';
import './styles/globals.css';

ReactDOM.createRoot(document.getElementById('overlay-root')!).render(
  <React.StrictMode>
    <CaptureOverlay />
  </React.StrictMode>,
);
