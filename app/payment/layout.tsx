import { AndroidWebsiteCheckout } from '@/components/checkout/AndroidWebsiteCheckout';

export default function PaymentLayout({ children }: { children: React.ReactNode }) {
  return <AndroidWebsiteCheckout>{children}</AndroidWebsiteCheckout>;
}
