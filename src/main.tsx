import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "./common/platform";
import App from "./App";
import BootSplash from "./common/components/BootSplash";
import { SetupWindow } from "./features/setup";
import "./styles/index.css";

const root = ReactDOM.createRoot(document.getElementById("root")!);

export function renderWindow(windowLabel: string) {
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
