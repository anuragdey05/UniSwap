"use client";

import Link from "next/link";
import { useState } from "react";
import { dateAndTime, reportReasonNames } from "@/lib/format";
import { resolveReport } from "@/lib/market/actions";
import type { Report, ReportDecision } from "@/lib/market/types";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

type Choice = { button: string; title: string; effect: string; done: string; danger?: boolean };

function choicesFor(report: Report): Record<ReportDecision, Choice> {
  const name = report.person?.name ?? "this student";
  const paused = report.decisions.includes("cancel_deal");
  const resumes = paused ? " The deal is no longer paused, and goes back to waiting for the handoff." : "";
  return {
    complete_deal: { button: "Complete the deal", title: "Complete this deal?", effect: "The item is marked as sold, and both students can leave a review.", done: "Deal completed" },
    cancel_deal: { button: "Cancel the deal", title: "Cancel this deal?", effect: "The sale is called off for both students.", done: "Deal cancelled", danger: true },
    remove_listing: { button: "Remove listing", title: "Remove this listing?", effect: `${report.listing?.title ?? "The item"} is taken down and the seller is told.`, done: "Listing removed", danger: true },
    suspend_person: { button: `Suspend ${name}`, title: `Suspend ${name}?`, effect: `They can't use UniSwap any more. Their listings are taken down, their open offers are withdrawn and their open deals are cancelled${paused ? ", including this one" : ""}. Other deals stay open if someone has already confirmed the handoff.`, done: `${name} is suspended`, danger: true },
    dismiss: { button: "Dismiss report", title: "Dismiss this report?", effect: `Nothing happens to ${name}.${resumes}`, done: "Report dismissed" },
  };
}

export function ReportRow({ report }: { report: Report }) {
  const [asking, setAsking] = useState<ReportDecision | null>(null);
  const { pending, error, setError, submit } = useSubmit();
  const toast = useToast();
  const choices = choicesFor(report);
  const choice = asking && choices[asking];
  const { listing, person, reporter, myPart } = report;

  return (
    <li>
      <article className="stack-tight" aria-label={`Report: ${reportReasonNames[report.reason]}`}>
        <h2>{reportReasonNames[report.reason]}</h2>
        <dl className="facts">
          {report.about === "deal" && <div><dt>About</dt><dd>A deal between the two students below</dd></div>}
          {listing && <div><dt>Item</dt><dd><Link href={`/listings/${listing.id}`}>{listing.title}</Link></dd></div>}
          {person && <div><dt>Reported</dt><dd><Link href={`/people/${person.id}`}>{person.name}</Link></dd></div>}
          {reporter && <div><dt>Sent by</dt><dd><Link href={`/people/${reporter.id}`}>{reporter.name}</Link></dd></div>}
          <div><dt>Sent</dt><dd>{dateAndTime(report.createdAt)}</dd></div>
        </dl>
        {report.details && <p className="prose">{report.details}</p>}
        {myPart && (
          <p className="standing">
            {myPart === "reported" ? "This report is about you, so its sender and details are hidden." : "You sent this report."}
            {report.status === "open" && " Another admin has to decide it."}
          </p>
        )}
        {report.decisions.length > 0 && (
          <div className="btn-row">
            {report.decisions.map((decision) => (
              <button key={decision} type="button" className={choices[decision].danger ? "btn btn-danger" : "btn"} onClick={() => { setError(null); setAsking(decision); }}>{choices[decision].button}</button>
            ))}
          </div>
        )}
      </article>
      <Dialog open={choice !== null} onClose={() => setAsking(null)} title={choice?.title ?? ""}>
        {asking && choice && (
          <div className="stack">
            <p>{choice.effect} This closes the report, and you can&apos;t undo it here.</p>
            {error && <p className="error-text" role="alert">{error}</p>}
            <div className="btn-row">
              <button type="button" className={choice.danger ? "btn btn-danger" : "btn btn-main"} disabled={pending} onClick={() => submit(() => resolveReport(report.id, asking), () => { toast(choice.done); setAsking(null); })}>{pending ? "Saving…" : choice.button}</button>
              <button type="button" className="btn" onClick={() => setAsking(null)}>Go back</button>
            </div>
          </div>
        )}
      </Dialog>
    </li>
  );
}
