"use client";

import { useEffect, useState } from "react";

export type InstallEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
};

type RelatedAppsNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<readonly { platform: string }[]>;
};

export function useInstallation() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const device: RelatedAppsNavigator = navigator;
    const standalone = window.matchMedia("(display-mode: standalone)");
    let active = true;
    let justInstalled = false;

    function ready(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    }

    function appInstalled() {
      justInstalled = true;
      setInstalled(true);
      setPrompt(null);
    }

    function check() {
      if (standalone.matches || device.standalone || justInstalled) {
        setInstalled(true);
        return;
      }
      setInstalled(false);
      void device
        .getInstalledRelatedApps?.()
        .then((apps) => {
          if (active && !justInstalled)
            setInstalled(
              standalone.matches ||
                apps.some(({ platform }) => platform === "webapp"),
            );
        })
        .catch(() => undefined);
    }

    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", appInstalled);
    window.addEventListener("focus", check);
    standalone.addEventListener("change", check);
    check();
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => undefined);
    }
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", appInstalled);
      window.removeEventListener("focus", check);
      standalone.removeEventListener("change", check);
    };
  }, []);
  return { prompt, installed };
}
