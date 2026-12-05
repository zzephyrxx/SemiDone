import { applyWindowAppearance } from './platform/windowAppearance';
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./styles/liquidGlassDialogs.css";
import "./styles/parameterSlider.css";
import "./styles/zenMode.css";
import "./styles/workspace.css";
import "./styles/ui.css";
import "./styles/liquidGlassSurfaces.css";

applyWindowAppearance();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

import './styles/macosRefresh.css';

import './styles/windowAppearance.css';
import './styles/announcements.css';
import './styles/markdown.css';
