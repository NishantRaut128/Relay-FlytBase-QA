import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { Camera, Copy, X } from "lucide-react";
import { api, type Entry } from "./core";

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const trigger = document.activeElement as HTMLElement;
    d.showModal();
    return () => {
      d.close();
      trigger?.focus();
    };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button className="ghost" title="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function LinkBox({ label, hash }: { label: string; hash: string }) {
  const [done, set] = useState(false);
  const value = location.origin + location.pathname + "#" + hash;
  return (
    <label>
      {label}
      <div className="row">
        <input readOnly value={value} onFocus={(e) => e.target.select()} />
        <button
          onClick={() =>
            navigator.clipboard
              ?.writeText(value)
              .then(() => set(true))
              .catch(() => set(false))
          }
        >
          <Copy />
          {done ? "Copied" : "Copy"}
        </button>
      </div>
    </label>
  );
}
export function Photo({ entry, token }: { entry: Entry; token: string }) {
  const [src, set] = useState("");
  return src.startsWith("data:") ? (
    <img src={src} alt={entry.text || "Field report"} />
  ) : (
    <button
      onClick={() =>
        api("photo/" + entry.id, token)
          .then((d) => set("data:image/jpeg;base64," + d.photo))
          .catch(() => set("Retry photo"))
      }
    >
      <Camera />
      {src || "View photo"}
    </button>
  );
}
