

export const SERVER_BASE_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:8000';      
export const API_BASE_URL = SERVER_BASE_URL;

export const ENDPOINTS = {
  UPLOAD: '/api/images/upload',
  PROCESS: '/api/images/process',
  REMOVE_BG: '/api/images/remove-bg',
  PRINT_LAYOUT: '/api/print/generate',
  ECARD_PDF: '/api/print/ecard-pdf',
  ECARD_STATUS: '/api/ecard/status',
  ECARD_ORDER: '/api/ecard/subscribe/order',
  ECARD_VERIFY: '/api/ecard/subscribe/verify',
  ECARD_ADMIN_SETTINGS: '/api/ecard/admin/settings',
  ECARD_ADMIN_SUBSCRIPTIONS: '/api/ecard/admin/subscriptions',
  LOGIN: '/api/auth/login',
  GOOGLE_LOGIN: '/api/auth/google',
  SIGNUP: '/api/auth/signup',

  REFRESH: '/api/auth/refresh',
  LOGOUT: '/api/auth/logout',
  CHANGE_PASSWORD: '/api/auth/change-password',
  FORGOT_PASSWORD: '/api/auth/forgot-password',
  RESET_PASSWORD: '/api/auth/reset-password',
  HISTORY: '/api/auth/history',

  FEEDBACK: '/api/feedback',
  RESOLVED_FEEDBACK: '/api/feedback/resolved',
  TOP_FEEDBACK: '/api/feedback/top',
  AVERAGE_RATING: '/api/feedback/average',
  RESOLVE_FEEDBACK: (id: string) => `/api/feedback/${id}/resolve`,
  ANALYTICS: '/api/feedback/average',

  USERS: '/api/auth/users',
  DELETE_ME: '/api/auth/me',
  DELETE_USER: (id: string) => `/api/auth/users/${id}`,
  UPDATE_USER_STATUS: (id: string) => `/api/auth/users/${id}/status`,

  RESUMES: '/api/resumes',
  RESUME_BY_ID: (id: string) => `/api/resumes/${id}`,
  RESUME_PAYMENT_STATUS: '/api/resumes/payment/status',
  RESUME_PAYMENT_ORDER: '/api/resumes/payment/order',
  RESUME_PAYMENT_ORDER_STATUS: (orderId: string) => `/api/resumes/payment/order/${orderId}/status`,
  RESUME_PAYMENT_VERIFY: '/api/resumes/payment/verify',
  RESUME_PAYMENT_TRACKING: '/api/resumes/payment/tracking',
  RESUME_CONSUME_CREDIT: '/api/resumes/consume-credit',
  RESUME_DOWNLOAD_PDF_CACHE: (downloadId: string) => `/api/resumes/downloads/${downloadId}/pdf`,
  RESUME_DOWNLOAD_FAIL: (downloadId: string) => `/api/resumes/downloads/${downloadId}/fail`,
  RESUME_DOWNLOAD_FILE: (downloadId: string) => `/api/resumes/downloads/${downloadId}/file`,
  RESUME_ADMIN_SETTINGS: '/api/resumes/admin/settings',
};

// Log API configuration in development
if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  console.log('API Configuration:', {
    SERVER_BASE_URL,
    API_BASE_URL,
    ENV_VAR: process.env.NEXT_PUBLIC_SERVER_URL || 'Not set (using default)',
  });
}
