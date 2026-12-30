"use client";

import Link from "next/link";
import { useState } from "react";
import { blockPerson, signOut, updateProfile } from "@/lib/market/actions";
import { Dialog } from "@/components/ui/dialog";
import { TextArea, TextField } from "@/components/ui/field";
import { ReportButton } from "@/components/ui/report";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

export function MyProfileTools({ name, bio, email, isAdmin }: { name: string; bio: string | null; email: string; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, error, fieldErrors, submit } = useSubmit();
  const toast = useToast();
  return (
    <div className="btn-row">
      <button type="button" className="btn" onClick={() => setOpen(true)}>Edit profile</button>
      {isAdmin && <Link className="btn" href="/admin/reports">Reports</Link>}
      <form action={signOut}><button className="btn">Sign out</button></form>
      <Dialog open={open} onClose={() => setOpen(false)} title="Edit profile">
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          submit(() => updateProfile({ name: String(form.get("name")).trim(), bio: String(form.get("bio")).trim() || null }), () => { toast("Profile saved"); setOpen(false); });
        }}>
          <TextField label="Name" name="name" defaultValue={name} minLength={2} maxLength={60} required autoComplete="name" error={fieldErrors.name} hint={`Signed in as ${email}. Other students don't see your email.`} />
          <TextArea label="About you (optional)" name="bio" defaultValue={bio ?? ""} maxLength={280} error={fieldErrors.bio} hint="For example, your hostel and when you're usually free." />
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn btn-main" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
        </form>
      </Dialog>
    </div>
  );
}

export function PersonTools({ id, name, blocked }: { id: string; name: string; blocked: boolean }) {
  const { pending, error, submit } = useSubmit();
  const toast = useToast();
  return (
    <div>
      <div className="btn-row">
        <button type="button" className="btn" disabled={pending} onClick={() => submit(() => blockPerson(id, !blocked), () => toast(blocked ? `${name} is unblocked` : `${name} is blocked`))}>{blocked ? "Unblock" : "Block"}</button>
        <ReportButton type="person" id={id} label={`Report ${name}`} />
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}
