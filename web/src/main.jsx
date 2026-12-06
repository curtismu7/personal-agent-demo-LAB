import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
// The family's shared stylesheet first (tokens, controls, dark mode, banner), then this app's own layout.
import "./standalone-ui.css";
import "./tokens.css";
import "./top-menu/top-menu.css";
import "./components/JsonPane.css";
import "./components/VerifyMark.css";
import "./chat-agent/chat-agent.css";
import "./app.css";

createRoot(document.getElementById("root")).render(<App />);
