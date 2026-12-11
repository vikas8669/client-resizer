import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy & Refund Policy | PrintPix',
  description:
    'Learn how PrintPix handles user data, temporary file retention, Razorpay payment verification, download recovery, and refunds.',
};

export default function PrivacyPolicyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
