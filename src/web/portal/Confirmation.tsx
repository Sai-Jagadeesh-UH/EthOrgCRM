import { useState, useRef, useEffect } from "react";

export function useConfirmation() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<{
    action: string;
    details: string;
    commit: () => void;
    destructive: boolean;
  }>();
  useEffect(() => {
    if (!pending) return;
    const element = dialog.current!;
    element.showModal();
    const cancel = () => element.close();
    window.addEventListener("hashchange", cancel);
    return () => window.removeEventListener("hashchange", cancel);
  }, [pending]);
  function confirm(
    action: string,
    details: string,
    commit: () => void,
    destructive = false,
  ) {
    setPending({ action, details, commit, destructive });
  }
  const popup = pending && (
    <dialog
      className="confirmation"
      aria-label={pending.action}
      ref={dialog}
      onClose={() => setPending(undefined)}
    >
      <h2>{pending.action}?</h2>
      <p>{pending.details}</p>
      <div className="actions">
        <button onClick={() => dialog.current?.close()}>Cancel</button>
        <button
          className={pending.destructive ? "danger" : "primary"}
          onClick={() => {
            dialog.current?.close();
            pending.commit();
          }}
        >
          Confirm
        </button>
      </div>
    </dialog>
  );
  return { confirm, popup };
}
