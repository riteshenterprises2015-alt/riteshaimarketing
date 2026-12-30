import DealBoard from '@/components/deals/DealBoard';

export const metadata = {
  title: 'Complaint Deals | Ritesh AI Marketing',
};

export default function ComplaintDealsPage() {
  return <DealBoard type="COMPLAINT" />;
}
