// Tells the user when a new version of GeoCalc has been installed by the
// service worker, and offers a reload. Without this, a visitor can keep using
// the old page for days after an update and never see the fix.
import { useEffect, useState } from "react";

export function UpdateNotice() {
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !navigator.serviceWorker) return;
    const registration = navigator.serviceWorker;
    const onChange = () => setUpdated(true);
    registration.addEventListener("controllerchange", onChange);
    return () => registration.removeEventListener("controllerchange", onChange);
  }, []);

  if (!updated) return null;
  return (
    <div className="note warn" role="status" style={{ margin: "8px 16px" }}>
      <strong>GeoCalc was updated.</strong> Reload to use the new version. Your saved projects and inputs are not affected.
      <button className="btn small" style={{ marginLeft: 10 }} onClick={() => location.reload()}>Reload</button>
    </div>
  );
}
