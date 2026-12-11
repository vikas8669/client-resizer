'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Lock,
  CreditCard,
  RefreshCw,
  Clock,
  FileText,
  Trash2,
  Mail,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';

export default function PrivacyPolicyPage() {
  const sections = [
    {
      id: 'user-data',
      icon: Lock,
      color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50',
      title: '1. User Data & Information We Collect',
      points: [
        {
          heading: 'Account Information',
          detail:
            'When you sign up or sign in (including Google OAuth), we store your name, email address, role, and an encrypted password hash (for local accounts) in our MongoDB database strictly to authenticate your session and sync your credits and saved drafts.',
        },
        {
          heading: 'Resume & Document Content',
          detail:
            'Resume details you enter in the Resume Builder (contact info, education, experience, projects, skills, and selected template) are saved to your account so you can edit, preview, and recover your purchased PDFs across devices.',
        },
        {
          heading: 'Image & E-Card Processing',
          detail:
            'E-Card Cutter PDFs are generated in-memory without storing your sensitive Aadhaar, PAN, Voter ID, or Driving Licence card images on disk or in MongoDB. Photo Resizer uploads are stored temporarily and removed automatically by our scheduled 10-day cleanup service.',
        },
      ],
    },
    {
      id: 'temp-retention',
      icon: Clock,
      color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50',
      title: '2. 24-Hour Temporary PDF Storage & Auto-Deletion',
      points: [
        {
          heading: '24-Hour Download Cache',
          detail:
            'When you download a Resume PDF, a temporary copy is cached securely on our server for 24 hours so interrupted or failed downloads can be retried immediately from Purchase History.',
        },
        {
          heading: 'Automatic Expiry & Regeneration',
          detail:
            'After 24 hours, the temporary cached PDF file is automatically purged by our background cleanup job. Your purchase record stays active in Purchase History so you can regenerate and re-download that exact purchased version anytime without additional payment.',
        },
      ],
    },
    {
      id: 'payment-security',
      icon: CreditCard,
      color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50',
      title: '3. Payment Security, Credits & Anti-Duplicate Protection',
      points: [
        {
          heading: 'Razorpay Payment Processing',
          detail:
            'All payments (UPI, Cards, Netbanking, Wallets) are processed securely through Razorpay. PrintPix never collects or stores your card numbers, CVV, bank credentials, or UPI PINs on our servers.',
        },
        {
          heading: 'Cryptographic Verification & Webhooks',
          detail:
            'Every payment order is verified on the backend using Razorpay HMAC-SHA256 signatures, live Razorpay API status checks, and idempotent webhook processing so credits and subscriptions are never double-granted or lost on network drops.',
        },
        {
          heading: 'Credit Rules & Exact Re-Download Protection',
          detail:
            'Resume download credits never expire. Re-downloading an exact unchanged resume on the same template costs 0 extra credits. Editing resume content or switching to a different template uses 1 credit per downloaded version. Duplicate purchases of the same plan while unused credits remain (or while an E-Card subscription is active) are blocked to prevent accidental repayment.',
        },
      ],
    },
    {
      id: 'refund-policy',
      icon: RefreshCw,
      color: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50',
      title: '4. Payment Refund & Cancellation Policy',
      points: [
        {
          heading: 'Eligible Refunds',
          detail:
            'You are eligible for a full refund in case of accidental duplicate charges, payment deduction where credits/subscription were not activated despite gateway reconciliation, or verified technical billing errors.',
        },
        {
          heading: 'Retry Before Refund on Download Failures',
          detail:
            'If PDF generation or download fails after a successful payment, your credit/entitlement is NOT lost. You can retry the download free of charge directly in the Resume Builder or from the Purchase History page.',
        },
        {
          heading: 'Non-Refundable After Consumption',
          detail:
            'Once resume download credits have been consumed to unlock/download files or an E-Card subscription has been actively used, the purchase is non-refundable unless required by applicable law.',
        },
        {
          heading: 'Refund Timeline & Automatic Revocation',
          detail:
            'Approved refunds are initiated to your original payment method via Razorpay and typically settle within 5–7 business days depending on your bank/UPI provider. When a refund is recorded, unused credits and download entitlements associated with the refunded order are automatically revoked.',
        },
      ],
    },
    {
      id: 'data-control',
      icon: Trash2,
      color: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50',
      title: '5. Your Rights, Ownership & Data Deletion',
      points: [
        {
          heading: 'Protected Access',
          detail:
            'All saved resumes, payment orders, and download recovery endpoints require authentication and verify user ownership plus active payment status on every request.',
        },
        {
          heading: 'Account & Data Deletion',
          detail:
            'You may update your account details, change your password, or permanently delete your account and associated data anytime from your Dashboard.',
        },
      ],
    },
  ];

  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Back & Hero */}
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 mb-6"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>

          <div className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-10 shadow-xs">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-900/50 px-3.5 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-4">
              <ShieldCheck className="w-4 h-4" />
              <span>Privacy, Security &amp; Refund Policy</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
              Privacy Policy &amp; Payment Refund Terms
            </h1>

            <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
              PrintPix is committed to protecting your personal documents, temporary files, and payment transactions. Below is a clear breakdown of how we handle your data, Razorpay payments, 24-hour file recovery, and refunds.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Last updated: December 2026
              </span>
              <Link
                href="/purchase-history"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold hover:underline"
              >
                <FileText className="w-3.5 h-3.5" />
                View Purchase History &amp; Recovery
              </Link>
            </div>
          </div>
        </div>

        {/* Policy Sections */}
        <div className="space-y-6">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <section
                key={section.id}
                id={section.id}
                className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 shadow-xs space-y-5"
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl shrink-0 ${section.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-white">
                    {section.title}
                  </h2>
                </div>

                <div className="space-y-4">
                  {section.points.map((pt) => (
                    <div
                      key={pt.heading}
                      className="rounded-2xl bg-zinc-50/80 dark:bg-zinc-950/60 border border-zinc-200/60 dark:border-zinc-800/80 p-4"
                    >
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-1">
                        {pt.heading}
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {pt.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Support / Refund Request Footer */}
        <section className="rounded-3xl border border-indigo-200/80 dark:border-indigo-900/40 bg-indigo-50/60 dark:bg-indigo-950/20 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Need Help With a Payment or Refund?
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-xl">
              First check your{' '}
              <Link href="/purchase-history" className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                Purchase History
              </Link>{' '}
              and click <strong>Verify Payment</strong> or <strong>Retry Download</strong>. For billing or refund assistance, contact us with your Razorpay Order ID via our portfolio contact or feedback form.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/purchase-history"
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors"
            >
              Purchase History
            </Link>
            <a
              href="https://vk-port-six.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Contact Developer
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
