'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import apiClient from '@/api/api';
import { ENDPOINTS } from '@/api/endpoints';
import { getStoredUser } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
  AlertTriangle,
  Receipt,
} from 'lucide-react';

interface TrackedDownload {
  _id: string;
  resumeId: string;
  resumeTitle?: string;
  templateId: string;
  contentHash: string;
  status: 'active' | 'refunded';
  downloadStatus?: 'pending' | 'generating' | 'completed' | 'failed';
  unlockedVia: 'credit' | 'admin' | 'direct_purchase';
  creditsUsed: number;
  downloadCount: number;
  retryCount?: number;
  lastError?: string;
  hasCachedPdf?: boolean;
  pdfExpiresAt?: string | null;
  pdfSizeBytes?: number;
  firstDownloadedAt: string;
  lastDownloadedAt: string;
}

interface TrackedOrder {
  _id: string;
  orderId: string;
  paymentId?: string;
  packId: string;
  credits: number;
  amountPaise: number;
  currency: string;
  status: 'created' | 'authorized' | 'paid' | 'failed' | 'refunded';
  failureReason?: string;
  createdAt: string;
  creditsGrantedAt?: string;
}

interface TrackedEcardOrder {
  _id: string;
  orderId: string;
  paymentId?: string;
  planId: string;
  durationMonths: number;
  amountPaise: number;
  currency: string;
  status: string;
  createdAt: string;
}

interface TrackingResponse {
  success: boolean;
  credits: number;
  activePackId: string | null;
  totalDownloads: number;
  totalCreditsSpent: number;
  uniqueVersionsDownloaded: number;
  downloads: TrackedDownload[];
  orders: TrackedOrder[];
  ecardOrders?: TrackedEcardOrder[];
}

export default function PurchaseHistoryPage() {
  const router = useRouter();
  const [data, setData] = useState<TrackingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reconcilingOrderId, setReconcilingOrderId] = useState<string | null>(null);

  const fetchTracking = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get<TrackingResponse>(ENDPOINTS.RESUME_PAYMENT_TRACKING);
      setData(res.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load purchase history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const user = getStoredUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    fetchTracking();
  }, [router, fetchTracking]);

  const handleDownloadFile = async (item: TrackedDownload) => {
    if (downloadingId) return;
    setDownloadingId(item._id);
    try {
      const res = await apiClient.get(ENDPOINTS.RESUME_DOWNLOAD_FILE(item._id), {
        responseType: 'blob',
      });
      const source = res.headers?.['x-resume-source'];
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeTitle = (item.resumeTitle || 'Resume').replace(/[^a-zA-Z0-9_-]+/g, '_');
      link.href = url;
      link.download = `${safeTitle || 'Resume'}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(
        source === 'cache'
          ? 'Downloaded from 24-hour cached PDF (0 credits charged).'
          : 'Regenerated & downloaded purchased PDF (0 credits charged).'
      );
      await fetchTracking();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to download purchased PDF');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRecoverPendingOrder = async (orderId: string) => {
    if (reconcilingOrderId) return;
    setReconcilingOrderId(orderId);
    try {
      const res = await apiClient.get(ENDPOINTS.RESUME_PAYMENT_ORDER_STATUS(orderId));
      const status = res.data?.data?.status;
      if (status === 'paid') {
        toast.success('Payment verified and credits recovered to your account!');
      } else if (status === 'failed') {
        toast.error(res.data?.data?.failureReason || 'Payment failed at gateway.');
      } else {
        toast.info(`Order status is currently "${status}".`);
      }
      await fetchTracking();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not verify order with payment gateway');
    } finally {
      setReconcilingOrderId(null);
    }
  };

  const formatExpiryCountdown = (expiresAt?: string | null) => {
    if (!expiresAt) return null;
    const diffMs = new Date(expiresAt).getTime() - Date.now();
    if (diffMs <= 0) return null;
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`;
  };

  if (loading && !data) {
    return (
      <main className="grid min-h-[70vh] place-items-center bg-zinc-50 dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-xs font-medium text-zinc-500">Loading purchase history &amp; files...</p>
        </div>
      </main>
    );
  }

  const downloads = data?.downloads || [];
  const orders = data?.orders || [];
  const ecardOrders = data?.ecardOrders || [];

  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 mb-3"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </Link>
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider mb-1">
              <Receipt className="w-4 h-4" />
              <span>Billing &amp; Recovery</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Purchase History &amp; Purchased Files
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
              Download or retry any previously unlocked resume PDF without paying again. Generated PDFs stay cached for 24 hours and regenerate automatically anytime after.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchTracking}
              disabled={loading}
              className="rounded-xl gap-1.5 text-xs cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>Refresh</span>
            </Button>
            <Link href="/resume-builder">
              <Button size="sm" className="rounded-xl gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Resume Builder</span>
              </Button>
            </Link>
          </div>
        </header>

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Available Credits</span>
              <Zap className="w-4 h-4 text-amber-500" />
            </div>
            <p className="text-2xl font-black text-zinc-900 dark:text-white">{data?.credits ?? 0}</p>
            <p className="text-[11px] text-zinc-500 mt-1">
              {data?.activePackId ? `Active: ${data.activePackId.replace('_', ' ')}` : 'Ready for use'}
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Purchased Files</span>
              <FileText className="w-4 h-4 text-indigo-500" />
            </div>
            <p className="text-2xl font-black text-zinc-900 dark:text-white">{data?.uniqueVersionsDownloaded ?? 0}</p>
            <p className="text-[11px] text-zinc-500 mt-1">Free unlimited re-downloads</p>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Total Downloads</span>
              <Download className="w-4 h-4 text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-zinc-900 dark:text-white">{data?.totalDownloads ?? 0}</p>
            <p className="text-[11px] text-zinc-500 mt-1">Includes retries &amp; cache hits</p>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Credits Spent</span>
              <ShieldCheck className="w-4 h-4 text-purple-500" />
            </div>
            <p className="text-2xl font-black text-zinc-900 dark:text-white">{data?.totalCreditsSpent ?? 0}</p>
            <p className="text-[11px] text-zinc-500 mt-1">{orders.filter((o) => o.status === 'paid').length} paid order(s)</p>
          </div>
        </section>

        {/* Purchased Resumes & Download Recovery */}
        <Card className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <CardHeader className="border-b border-zinc-100 dark:border-zinc-800">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-600" />
              <span>Purchased Resume Files</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Every unlocked resume version &amp; template. If a download failed or the 24-hour temporary file expired, click Download / Retry PDF to recover it with 0 extra charges.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-0">
            {downloads.length === 0 ? (
              <div className="py-14 text-center px-4">
                <FileText className="w-10 h-10 mx-auto text-zinc-300 dark:text-zinc-700 mb-3" />
                <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">No purchased resume files yet</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Create and download a resume in the Resume Builder to see it here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {downloads.map((item) => {
                  const cacheLeft = item.hasCachedPdf ? formatExpiryCountdown(item.pdfExpiresAt) : null;
                  const isFailed = item.downloadStatus === 'failed';
                  const isRefunded = item.status === 'refunded';
                  const isCanOpenBuilder = item.resumeId && !item.resumeId.startsWith('draft_');

                  return (
                    <div
                      key={item._id}
                      className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-zinc-900 dark:text-white truncate">
                            {item.resumeTitle || 'Untitled Resume'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {item.templateId.replace(/_/g, ' ')}
                          </span>
                          {isRefunded ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              Refunded
                            </span>
                          ) : isFailed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <AlertTriangle className="w-3 h-3" />
                              Failed · Retry Free
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              {item.downloadStatus === 'pending' ? 'Unlocked · Ready' : 'Completed'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {new Date(item.lastDownloadedAt).toLocaleString('en-IN')}
                          </span>
                          <span>&bull;</span>
                          <span>Downloaded {item.downloadCount}x</span>
                          <span>&bull;</span>
                          {cacheLeft ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              24h PDF Cache ({cacheLeft})
                            </span>
                          ) : (
                            <span className="text-zinc-400">Auto-regenerates on download</span>
                          )}
                        </div>

                        {isFailed && item.lastError && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400">
                            Last error: {item.lastError}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {isCanOpenBuilder && (
                          <Link href={`/resume-builder?id=${item.resumeId}`}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open in Builder</span>
                            </Button>
                          </Link>
                        )}
                        <Button
                          size="sm"
                          disabled={isRefunded || downloadingId === item._id}
                          onClick={() => handleDownloadFile(item)}
                          className="h-9 rounded-xl text-xs font-semibold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-50"
                        >
                          {downloadingId === item._id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Preparing...</span>
                            </>
                          ) : isFailed || item.downloadStatus === 'pending' ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Retry Download (Free)</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>Download PDF</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payment Orders & Gateway Recovery */}
        <Card className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <CardHeader className="border-b border-zinc-100 dark:border-zinc-800">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600" />
              <span>Razorpay Payment Orders</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Separate payment status ledger. If an order shows pending/authorized after a delayed webhook or interrupted checkout, click Verify Payment to recover your credits.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-0">
            {orders.length === 0 && ecardOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                No payment orders recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {orders.map((order) => {
                  const isPending = order.status === 'created' || order.status === 'authorized';
                  return (
                    <div
                      key={order._id || order.orderId}
                      className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-zinc-900 dark:text-white">
                            Resume Pack: {order.packId.replace('_', ' ')} ({order.credits}{' '}
                            {order.credits === 1 ? 'Credit' : 'Credits'})
                          </span>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                              order.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : order.status === 'failed' || order.status === 'refunded'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            )}
                          >
                            {order.status}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                            ₹{(order.amountPaise / 100).toFixed(order.amountPaise % 100 === 0 ? 0 : 2)}
                          </span>
                          <span>&bull;</span>
                          <span className="font-mono text-[11px]">{order.orderId}</span>
                          {order.paymentId && (
                            <>
                              <span>&bull;</span>
                              <span className="font-mono text-[11px]">{order.paymentId}</span>
                            </>
                          )}
                          <span>&bull;</span>
                          <span>{new Date(order.createdAt).toLocaleString('en-IN')}</span>
                        </div>
                      </div>

                      {isPending && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reconcilingOrderId === order.orderId}
                          onClick={() => handleRecoverPendingOrder(order.orderId)}
                          className="h-8 rounded-xl text-xs gap-1.5 shrink-0 cursor-pointer"
                        >
                          {reconcilingOrderId === order.orderId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Verify Payment</span>
                        </Button>
                      )}
                    </div>
                  );
                })}

                {ecardOrders.map((eo) => (
                  <div
                    key={eo._id || eo.orderId}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/40 dark:bg-zinc-900/40"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-zinc-900 dark:text-white">
                          E-Card Plan: {eo.planId} ({eo.durationMonths} Month
                          {eo.durationMonths > 1 ? 's' : ''})
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                            eo.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                          )}
                        >
                          {eo.status}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          ₹{(eo.amountPaise / 100).toFixed(0)}
                        </span>
                        <span>&bull;</span>
                        <span className="font-mono text-[11px]">{eo.orderId}</span>
                        <span>&bull;</span>
                        <span>{new Date(eo.createdAt).toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                    <Link href="/ecard-cutter">
                      <Button size="sm" variant="outline" className="h-8 rounded-xl text-xs cursor-pointer">
                        Open E-Card Studio
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
