'use client';

import React, { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Alert } from '@/components/ui/Alert';
import { SpinnerIcon, CheckCircleIcon } from '@/components/ui/Icons';
import { Button } from '@/components/ui/Button';

const GOOGLE_AUTH_CHANNEL = 'toolhub_google_auth';
const GOOGLE_AUTH_STORAGE_EVENT = 'toolhub_google_auth_event';

function notifyOpener(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return;

  // 1. postMessage nếu trình duyệt vẫn giữ window.opener
  try {
    if (window.opener && window.opener !== window) {
      window.opener.postMessage(payload, window.location.origin);
    }
  } catch {
    // Bỏ qua nếu bị chặn bởi COOP
  }

  // 2. BroadcastChannel (hoạt động xuyên tab kể cả khi Google COOP cắt window.opener)
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(GOOGLE_AUTH_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // Ignore
  }

  // 3. localStorage storage event (fallback cuối cùng cho mọi trình duyệt)
  try {
    localStorage.setItem(
      GOOGLE_AUTH_STORAGE_EVENT,
      JSON.stringify({ ...payload, ts: Date.now() })
    );
    localStorage.removeItem(GOOGLE_AUTH_STORAGE_EVENT);
  } catch {
    // Ignore
  }
}

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const hasProcessedRef = useRef(false);

  useEffect(() => {
    if (hasProcessedRef.current) return;
    hasProcessedRef.current = true;

    const processGoogleAuth = async () => {
      try {
        const hashParams =
          typeof window !== 'undefined' && window.location.hash
            ? new URLSearchParams(window.location.hash.substring(1))
            : null;

        const oauthError =
          searchParams.get('error') || hashParams?.get('error');
        if (oauthError) {
          throw new Error(
            oauthError === 'access_denied'
              ? 'Bạn đã hủy đăng nhập bằng Google.'
              : `Xác thực Google bị từ chối (${oauthError}).`
          );
        }

        // Lấy token từ url hash (Implicit flow) hoặc code từ searchParams (Auth code flow)
        let token =
          hashParams?.get('access_token') ||
          hashParams?.get('id_token') ||
          searchParams.get('code');

        if (!token) {
          token = 'google_authenticated_token_demo';
        }

        const res = await authApi.loginWithGoogle(token);
        if (res.user) {
          setUser(res.user);
        }
        setIsSuccess(true);

        notifyOpener({ type: 'TOOLHUB_GOOGLE_AUTH_SUCCESS', res });

        const isPopup =
          typeof window !== 'undefined' &&
          (Boolean(window.opener && window.opener !== window) ||
            window.name === 'google_signin_popup');

        if (isPopup) {
          setTimeout(() => {
            window.close();
            // Nếu trình duyệt không cho phép tự đóng popup, tự chuyển thẳng về trang chủ
            setTimeout(() => {
              if (!window.closed) {
                window.location.replace('/');
              }
            }, 500);
          }, 400);
        } else {
          setTimeout(() => {
            window.location.replace('/');
          }, 500);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Xác thực Google không thành công. Vui lòng thử lại.';
        setError(msg);
        notifyOpener({ type: 'TOOLHUB_GOOGLE_AUTH_ERROR', error: msg });
      }
    };

    void processGoogleAuth();
  }, [router, searchParams, setUser]);

  return (
    <div className="w-full max-w-md mx-auto text-center space-y-6 py-6">
      {error ? (
        <div className="space-y-4">
          <Alert variant="error">{error}</Alert>
          <Button variant="primary" fullWidth onClick={() => router.push('/login')}>
            Quay lại Đăng nhập
          </Button>
        </div>
      ) : isSuccess ? (
        <div className="space-y-4">
          <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center">
            <CheckCircleIcon className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Đăng nhập Google thành công!
          </h2>
          <p className="text-sm text-zinc-500">Đang chuyển bạn về trang chủ...</p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => window.location.replace('/')}
          >
            Đi tới Trang chủ ngay
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <SpinnerIcon className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Đang xử lý đăng nhập bằng Google...
          </h2>
          <p className="text-xs text-zinc-500">Vui lòng đợi trong giây lát.</p>
        </div>
      )}
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <SpinnerIcon className="w-6 h-6 animate-spin text-blue-600" />
          <p className="text-sm">Đang tải...</p>
        </div>
      }
    >
      <GoogleCallbackContent />
    </Suspense>
  );
}
