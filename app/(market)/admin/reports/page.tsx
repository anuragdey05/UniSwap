import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportRow } from "@/components/admin/report-row";
import { Blank } from "@/components/ui/bits";
import { getReports } from "@/lib/market/queries";
import type { ReportStatus } from "@/lib/market/types";

export const metadata: Metadata = { title: "Reports" };

const views: { status: ReportStatus; name: string; empty: string }[] = [
  { status: "open", name: "Open", empty: "No reports to decide" },
  { status: "resolved", name: "Acted on", empty: "No reports have been acted on" },
  { status: "dismissed", name: "Dismissed", empty: "No reports have been dismissed" },
];

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const { status, cursor } = await searchParams;
  const view = views.find((v) => v.status === status) ?? views[0];
  // The database decides who is an admin. Anyone else gets "not found".
  const reports = await getReports(view.status, typeof cursor === "string" ? cursor : undefined);
  if (!reports) notFound();
  const href = (next: ReportStatus) => (next === "open" ? "/admin/reports" : `/admin/reports?status=${next}`);

  return (
    <main className="main narrow">
      <div className="page-head"><div><h1>Reports</h1><p>Only campus admins see this page.</p></div></div>
      <nav className="tabs" aria-label="Reports">
        {views.map((v) => <Link key={v.status} href={href(v.status)} aria-current={v === view ? "page" : undefined}>{v.name}</Link>)}
      </nav>
      {reports.items.length ? <ul className="reports">{reports.items.map((report) => <ReportRow key={report.id} report={report} />)}</ul> : <Blank title={view.empty} />}
      {(reports.nextCursor || cursor) && (
        <nav className="more btn-row" aria-label="Pages">
          {cursor && <Link className="btn" href={href(view.status)}>First page</Link>}
          {reports.nextCursor && <Link className="btn" href={`/admin/reports?${new URLSearchParams({ status: view.status, cursor: reports.nextCursor })}`}>Next page</Link>}
        </nav>
      )}
    </main>
  );
}
