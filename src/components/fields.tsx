"use client";

import { useEffect, useRef } from "react";
import { CURRENCIES, CURRENCY_CODES, type Currency } from "@/lib/currency";

export function CurrencySelect(props: {
  id: string;
  value: Currency;
  onChange: (value: Currency) => void;
  short?: boolean;
}) {
  return (
    <select
      id={props.id}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as Currency)}
    >
      {CURRENCY_CODES.map((code) => (
        <option key={code} value={code}>
          {props.short ? code : `${CURRENCIES[code].name} (${code})`}
        </option>
      ))}
    </select>
  );
}

export function MemberSelect(props: {
  id: string;
  value: string;
  members: { id: string; name: string }[];
  onChange: (id: string) => void;
}) {
  return (
    <select
      id={props.id}
      value={props.value}
      required
      onChange={(e) => props.onChange(e.target.value)}
    >
      {props.value === "" && <option value="">Choose…</option>}
      {props.members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

/** A native modal dialog: focus trapping and the Escape key come from the browser. */
export function Dialog(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
    >
      <header>
        <h2 id="dialog-title">{props.title}</h2>
        <button type="button" className="quiet" onClick={props.onClose}>
          Cancel
        </button>
      </header>
      {props.children}
    </dialog>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}
