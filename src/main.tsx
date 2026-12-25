import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/index.css";
import { getCurrentWindow } from "./common/platform";
import App from "./App";
import BootSplash, { setSplashWindowRoot } from "./common/components/BootSplash";
import { SetupWindow } from "./features/setup";

const root = ReactDOM.createRoot(document.getElementById("root")!);

export function renderWindow(windowLabel: string) {
  // Set the root background before React can paint so the transparent splash never flashes the body's `--paper`.
  setSplashWindowRoot(windowLabel === "splash");
  root.render(
    <React.StrictMode>
      {windowLabel === "splash" ? (
        <BootSplash transparent />
      ) : windowLabel === "setup" ? (
        <SetupWindow />
      ) : (
        <App />
      )}
    </React.StrictMode>,
  );
}

renderWindow(getCurrentWindow().label);
