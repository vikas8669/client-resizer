'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '@/api/api';
import { ENDPOINTS } from '@/api/endpoints';
import { getStoredUser, AuthUser } from '@/lib/auth';
import { openRazorpayCheckout } from '@/features/ecard/utils/razorpay';
import { toast } from 'sonner';

export interface ResumePackItem {
  id: '1_download' | '5_downloads' | '10_downloads';
  name: string;
  credits: number;
  priceRupees: number;
  pricePaise: number;
  perDownloadRupees: number;
  tag: string;
  badge?: string;
  description: string;
}

export interface ResumeDownloadRecord {
  _id?: string;
  resumeId: string;
  resumeTitle?: string;
  templateId: string;
  contentHash: string;
  creditsUsed: number;
  downloadCount: number;
  firstDownloadedAt: string;
  lastDownloadedAt: string;
  unlockedVia?: string;
}

export interface ResumePaymentStatusResponse {
  success: boolean;
  credits: number;
  activePackId?: string | null;
  isAdmin?: boolean;
  isFreeAdmin?: boolean;
  unlockedResumeIds: string[];
  isCurrentResumeUnlocked?: boolean;
  totalDownloads?: number;
  uniqueVersionsDownloaded?: number;
  recentDownloads?: ResumeDownloadRecord[];
  plans: ResumePackItem[];
  keyId?: string;
}

export function useResumePayment(currentResumeId?: string) {
  const queryClient = useQueryClient();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Store pending download details so payment verification can unlock & auto-download atomically
  const pendingDownloadRef = useRef<{
    resumeId: string;
    templateId?: string;
    resumeSnapshot?: any;
    executeDownload: (downloadId?: string) => void | Promise<void>;
  } | null>(null);
  const pendingDownloadCallbackRef = useRef<(() => Promise<void> | void) | null>(null);

  // Sync user state with localStorage & custom events
  useEffect(() => {
    setCurrentUser(getStoredUser());
    const handleAuth = () => setCurrentUser(getStoredUser());
    window.addEventListener('auth-user-updated', handleAuth);
    return () => window.removeEventListener('auth-user-updated', handleAuth);
  }, []);

  const {
    data: paymentStatus,
    isLoading: isStatusLoading,
    refetch: refetchStatus,
  } = useQuery<ResumePaymentStatusResponse>({
    queryKey: ['resume-payment-status', currentUser?.email || 'guest', currentResumeId || 'none'],
    queryFn: async () => {
      if (!currentUser) {
        return {
          success: true,
          credits: 0,
          unlockedResumeIds: [],
          isCurrentResumeUnlocked: false,
          plans: [
            {
              id: '1_download',
              name: '1 Download',
              credits: 1,
              priceRupees: 13,
              pricePaise: 1300,
              perDownloadRupees: 13,
              tag: '₹13 per download · Starter',
              badge: 'Starter',
              description: '1 resume & template download (re-download same unchanged PDF free)',
            },
            {
              id: '5_downloads',
              name: '5 Downloads',
              credits: 5,
              priceRupees: 35,
              pricePaise: 3500,
              perDownloadRupees: 7,
              tag: '₹7 per download',
              badge: 'Popular',
              description: 'Great value for active job seekers',
            },
            {
              id: '10_downloads',
              name: '10 Downloads',
              credits: 10,
              priceRupees: 59,
              pricePaise: 5900,
              perDownloadRupees: 5.9,
              tag: '₹5.90 per download',
              badge: 'Best Value',
              description: 'Maximum savings for ongoing career updates',
            },
          ],
        };
      }
      const res = await apiClient.get<ResumePaymentStatusResponse>(
        `${ENDPOINTS.RESUME_PAYMENT_STATUS}${currentResumeId ? `?resumeId=${currentResumeId}` : ''}`
      );
      return res.data;
    },
    enabled: true,
    staleTime: 30 * 1000,
  });

  const isLoggedIn = !!currentUser;
  const isAdmin = currentUser?.role === 'admin' || paymentStatus?.isAdmin || false;
  const isFreeAdmin = isAdmin && paymentStatus?.isFreeAdmin !== false;
  const credits = paymentStatus?.credits ?? 0;
  const activePackId = credits > 0 ? paymentStatus?.activePackId || null : null;
  const plans = paymentStatus?.plans || [];
  const totalDownloads = paymentStatus?.totalDownloads ?? 0;
  const recentDownloads = paymentStatus?.recentDownloads || [];
  const isUnlocked = isFreeAdmin
    ? true
    : currentResumeId
    ? (paymentStatus?.unlockedResumeIds || []).includes(currentResumeId)
    : false;

  /**
   * Buy a resume download credit pack via Razorpay Checkout
   */
  const purchasePack = useCallback(
    async (packId: string, onCompleted?: () => void) => {
      if (isPaying) return;

      if (!isLoggedIn) {
        setIsAuthModalOpen(true);
        return;
      }

      // Guard client-side against repurchasing the same plan while credits are still available
      if (credits > 0 && activePackId === packId) {
        toast.info(
          `You already have ${credits} unused credit${credits === 1 ? '' : 's'} on this plan. Use your available credits first.`
        );
        return;
      }

      let checkoutOpened = false;
      let createdOrderId = '';
      let paymentHandledByVerify = false;

      try {
        setIsPaying(true);

        // 1. Create (or reuse) order on backend
        const orderRes = await apiClient.post(ENDPOINTS.RESUME_PAYMENT_ORDER, { packId });
        const { orderId, amount, currency, keyId, pack } = orderRes.data;
        createdOrderId = orderId;

        if (!orderId || !keyId) {
          throw new Error('Failed to create Razorpay payment order from server');
        }

        // 2. Open Razorpay Checkout modal
        await openRazorpayCheckout({
          key: keyId,
          amount,
          currency: currency || 'INR',
          name: 'PrintPix Resume Download',
          description: `${pack.name} (${pack.credits} ${pack.credits === 1 ? 'Download' : 'Downloads'})`,
          order_id: orderId,
          prefill: {
            name: currentUser?.name,
            email: currentUser?.email,
          },
          theme: {
            color: '#4f46e5', // Indigo matching resume builder theme
          },
          handler: async (response) => {
            paymentHandledByVerify = true;
            try {
              toast.loading('Verifying payment cryptographically on backend...', {
                id: 'resume-pay-verify',
              });

              const pending = pendingDownloadRef.current;

              const verifyRes = await apiClient.post(
                ENDPOINTS.RESUME_PAYMENT_VERIFY,
                {
                  razorpayOrderId: response.razorpay_order_id,
                  razorpayPaymentId: response.razorpay_payment_id,
                  razorpaySignature: response.razorpay_signature,
                  ...(pending
                    ? {
                        resumeId: pending.resumeId,
                        templateId: pending.templateId,
                        resumeSnapshot: pending.resumeSnapshot,
                      }
                    : {}),
                },
                { timeout: 15000 }
              );

              if (verifyRes.data?.success) {
                const updatedCredits =
                  typeof verifyRes.data.credits === 'number'
                    ? verifyRes.data.credits
                    : pack.credits;

                setIsPaymentModalOpen(false);
                queryClient.setQueryData<ResumePaymentStatusResponse | undefined>(
                  ['resume-payment-status', currentUser?.email || 'guest', currentResumeId || 'none'],
                  (prev) =>
                    prev
                      ? {
                          ...prev,
                          credits: updatedCredits,
                          activePackId:
                            updatedCredits > 0
                              ? verifyRes.data.activePackId ?? pack.id
                              : null,
                        }
                      : prev
                );

                // If backend already verified AND consumed 1 credit for the pending resume, download immediately!
                if (verifyRes.data.downloadConsumed && pending) {
                  const unlockedDownloadId = verifyRes.data.consumeResult?.downloadId;
                  pendingDownloadRef.current = null;
                  pendingDownloadCallbackRef.current = null;
                  toast.success(
                    `Payment verified! Downloading your PDF now (${updatedCredits} credit${
                      updatedCredits === 1 ? '' : 's'
                    } remaining).`,
                    { id: 'resume-pay-verify' }
                  );
                  await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
                  await refetchStatus();
                  if (onCompleted) {
                    await onCompleted();
                  } else {
                    await pending.executeDownload(unlockedDownloadId);
                  }
                  return;
                }

                toast.success(
                  `Payment verified! ${updatedCredits} download credit${
                    updatedCredits === 1 ? '' : 's'
                  } available.`,
                  { id: 'resume-pay-verify' }
                );

                await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
                await refetchStatus();

                if (onCompleted) {
                  await onCompleted();
                } else if (pendingDownloadCallbackRef.current) {
                  const cb = pendingDownloadCallbackRef.current;
                  pendingDownloadCallbackRef.current = null;
                  pendingDownloadRef.current = null;
                  await cb();
                }
              } else {
                toast.error('Payment verification failed. Please contact support.', {
                  id: 'resume-pay-verify',
                });
              }
            } catch (err: any) {
              console.error('Verification error:', err);
              const errMsg = err?.response?.data?.message || err?.message || 'Verification error';
              toast.error(errMsg, { id: 'resume-pay-verify' });
            } finally {
              setIsPaying(false);
            }
          },
          modal: {
            ondismiss: async () => {
              if (paymentHandledByVerify) {
                return;
              }
              // Reconcile once with backend in case UPI/mobile payment settled just as modal closed
              if (createdOrderId) {
                try {
                  const statusRes = await apiClient.get(
                    ENDPOINTS.RESUME_PAYMENT_ORDER_STATUS(createdOrderId)
                  );
                  if (statusRes.data?.data?.status === 'paid') {
                    toast.success('Payment confirmed! Credits added to your account.');
                    setIsPaymentModalOpen(false);
                    await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
                    await refetchStatus();
                    if (onCompleted) {
                      await onCompleted();
                    } else if (pendingDownloadCallbackRef.current) {
                      const cb = pendingDownloadCallbackRef.current;
                      pendingDownloadCallbackRef.current = null;
                      pendingDownloadRef.current = null;
                      await cb();
                    }
                    setIsPaying(false);
                    return;
                  }
                } catch {
                  // Ignore reconciliation probe errors on manual cancel
                }
              }
              toast.info('Checkout cancelled');
              setIsPaying(false);
            },
          },
        });

        checkoutOpened = true;
      } catch (err: any) {
        console.error('Payment order creation error:', err);
        const errCode = err?.response?.data?.code;
        if (err?.response?.status === 409 && errCode === 'ACTIVE_CREDITS_SAME_PLAN') {
          toast.info(err.response.data.message);
          await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
          await refetchStatus();
          if ((err.response.data.credits || 0) > 0 && pendingDownloadCallbackRef.current) {
            setIsPaymentModalOpen(false);
            const cb = pendingDownloadCallbackRef.current;
            pendingDownloadCallbackRef.current = null;
            pendingDownloadRef.current = null;
            await cb();
          }
        } else {
          toast.error(err?.response?.data?.message || err?.message || 'Could not initiate payment');
        }
      } finally {
        if (!checkoutOpened) {
          setIsPaying(false);
        }
      }
    },
    [isLoggedIn, isPaying, credits, activePackId, currentUser, currentResumeId, queryClient, refetchStatus]
  );

  /**
   * Check entitlement or consume a credit before triggering PDF generation.
   * Re-downloading the exact unchanged resume & template is free (0 credits).
   * Editing content or switching template uses 1 credit.
   * If credits = 0: prompts payment modal and auto-resumes after payment.
   */
  const requestDownloadWithCredit = useCallback(
    async (
      resumeId: string,
      executeDownload: (downloadId?: string) => void | Promise<void>,
      resumeSnapshot?: any
    ) => {
      if (!isLoggedIn) {
        setIsAuthModalOpen(true);
        return;
      }

      // Admins get immediate free unlimited download
      if (isFreeAdmin) {
        toast.info('Admin access: Free unlimited download enabled');
        try {
          const adminRes = await apiClient.post(ENDPOINTS.RESUME_CONSUME_CREDIT, {
            resumeId,
            templateId: resumeSnapshot?.templateId,
            resumeSnapshot,
          });
          await executeDownload(adminRes.data?.downloadId);
        } catch {
          await executeDownload();
        }
        return;
      }

      const payload = {
        resumeId,
        templateId: resumeSnapshot?.templateId,
        resumeSnapshot,
      };

      try {
        const res = await apiClient.post(ENDPOINTS.RESUME_CONSUME_CREDIT, payload);
        if (res.data?.success) {
          pendingDownloadRef.current = null;
          pendingDownloadCallbackRef.current = null;
          if (res.data.isAdmin) {
            toast.info('Admin access: Downloaded free of charge.');
          } else if (res.data.alreadyUnlocked) {
            toast.info(
              res.data.isRetry
                ? 'Retrying unlocked download without extra payment...'
                : 'Exact same resume & template already unlocked. Re-downloading free.'
            );
            if (typeof res.data.credits === 'number') {
              await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
            }
          } else {
            toast.success(`1 download credit used. ${res.data.credits} credit(s) remaining.`);
            await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
          }
          await executeDownload(res.data?.downloadId);
        }
      } catch (err: any) {
        if (err?.response?.status === 402 || err?.response?.data?.code === 'NO_CREDITS') {
          // Store download details & callback so payment verification unlocks & auto-downloads cleanly
          pendingDownloadRef.current = {
            resumeId,
            templateId: resumeSnapshot?.templateId,
            resumeSnapshot,
            executeDownload,
          };
          pendingDownloadCallbackRef.current = async () => {
            try {
              const retryRes = await apiClient.post(ENDPOINTS.RESUME_CONSUME_CREDIT, payload);
              if (retryRes.data?.success) {
                toast.success('Credit applied! Downloading PDF now...');
                await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
                await refetchStatus();
                await executeDownload(retryRes.data?.downloadId);
              }
            } catch (retryErr: any) {
              console.error('Retry download error after payment:', retryErr);
              await queryClient.invalidateQueries({ queryKey: ['resume-payment-status'] });
              await refetchStatus();
              toast.error(
                retryErr?.response?.data?.message ||
                  'Could not auto-start download. Please check Purchase History or click Download PDF again.'
              );
            }
          };
          setIsPaymentModalOpen(true);
        } else {
          toast.error(err?.response?.data?.message || 'Failed to verify download entitlement');
        }
      }
    },
    [isLoggedIn, isFreeAdmin, queryClient, refetchStatus]
  );

  return {
    currentUser,
    isLoggedIn,
    isAdmin,
    isFreeAdmin,
    credits,
    activePackId,
    isUnlocked,
    plans,
    totalDownloads,
    recentDownloads,
    isStatusLoading,
    isPaying,
    isPaymentModalOpen,
    setIsPaymentModalOpen,
    isAuthModalOpen,
    setIsAuthModalOpen,
    purchasePack,
    requestDownloadWithCredit,
    refetchStatus,
  };
}
