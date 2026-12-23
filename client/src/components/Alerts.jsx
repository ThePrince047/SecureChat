import { useState } from "react";
import { Bell, Volume2, PhoneIncoming } from "lucide-react";
import { enableAudio } from "../activity";
export default function Alerts() {
  const [enabled, set] = useState(
    !!localStorage.desktopAlerts &&
      window.Notification?.permission === "granted",
  );
  const [error, fail] = useState("");
  async function toggle() {
    if (enabled) {
      localStorage.removeItem("desktopAlerts");
      set(false);
      return;
    }
    try {
      if (!window.Notification) throw Error();
      if (Notification.permission !== "granted")
        await Notification.requestPermission();
      if (Notification.permission !== "granted") {
        fail("Allow notifications in your browser’s site settings.");
        return;
      }
      // Some mobile browsers expose Notification but disallow direct construction.
      const preview = new Notification("SecureChat", {
        body: "Notifications enabled",
        silent: true,
      });
      preview.onerror = () => {
        localStorage.removeItem("desktopAlerts");
        set(false);
        fail("Your browser blocked the test alert. Check site permissions.");
      };
      setTimeout(() => preview.close(), 3500);
      localStorage.desktopAlerts = "yes";
      set(true);
      fail("");
    } catch {
      fail("Desktop alerts need a supported browser and HTTPS.");
    }
  }
  return (
    <section className="alerts">
      <b>Notifications</b>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={toggle}
      >
        <Bell />
        Desktop alerts
        <i />
      </button>
      {error && <small role="status">{error}</small>}
      {[
        ["muteMessages", "Message sounds", <Volume2 key="message" />],
        ["muteCalls", "Incoming ringtone", <PhoneIncoming key="call" />],
      ].map(([key, title, icon]) => (
        <label key={key}>
          {icon}
          {title}
          <input
            type="checkbox"
            defaultChecked={!localStorage[key]}
            onChange={(e) => {
              if (e.target.checked) {
                localStorage.removeItem(key);
                enableAudio();
              } else localStorage[key] = "yes";
            }}
          />
          <i />
        </label>
      ))}
      <small>
        Alerts work while SecureChat is open. Changes apply immediately on this
        browser.
      </small>
    </section>
  );
}
