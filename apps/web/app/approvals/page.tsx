import { redirect } from 'next/navigation';

/** Approvals are no longer part of the publishing flow; keep old links working. */
export default function ApprovalsRedirectPage() {
  redirect('/schedule');
}
