import { redirect } from 'next/navigation';

/** Approvals moved into Schedule → Approvals tab; keep old links working. */
export default function ApprovalsRedirectPage() {
  redirect('/schedule?tab=approvals');
}
