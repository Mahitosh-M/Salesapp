import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./calling/App";
import { InstallAppProvider } from "./calling/install";
import { AuthProvider } from "./hooks";
import "./calling/calling.css";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
  });
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <InstallAppProvider>
          <App />
        </InstallAppProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
