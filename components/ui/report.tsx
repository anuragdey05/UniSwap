"use client";

import { useState } from "react";
import { report } from "@/lib/market/actions";
import type { ReportReason } from "@/lib/market/types";
import { Dialog } from "./dialog";
import { SelectField, TextArea } from "./field";
import { useToast } from "./toast";
import { useSubmit } from "./use-submit";

export function ReportButton({ type, id, label }: { type: "listing" | "person"; id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, submit } = useSubmit();
  const toast = useToast();

  return (
    <>
      <button type="button" className="btn-text" onClick={() => setOpen(true)}>{label}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={label}>
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          submit(() => report({ type, id }, form.get("reason") as ReportReason, String(form.get("details")).trim() || null), () => {
            setOpen(false);
            toast("Report sent to the campus admins");
          });
        }}>
          <SelectField label="What is wrong?" name="reason" required defaultValue="">
            <option value="" disabled>Choose a reason</option>
            <option value="prohibited">The item isn&apos;t allowed</option>
            <option value="misleading">The description is misleading</option>
            <option value="scam">It looks like a scam</option>
            <option value="harassment">Harassment or abuse</option>
            <option value="other">Something else</option>
          </SelectField>
          <TextArea label="Details (optional)" name="details" maxLength={500} hint="Only campus admins see this." />
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn btn-main" disabled={pending}>{pending ? "Sending…" : "Send report"}</button>
        </form>
      </Dialog>
    </>
  );
}
