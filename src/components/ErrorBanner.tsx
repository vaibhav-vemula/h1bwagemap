"use client";

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  onDismiss: () => void;
}

export function ErrorBanner({ message, onRetry, onDismiss }: ErrorBannerProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-md border border-[#7a3b2e] bg-[#2a1712] px-4 py-3 text-sm text-[#f0b7a4]">
      <span>{message}</span>
      <div className="flex shrink-0 gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-[#7a3b2e] px-2 py-1 text-xs font-medium hover:bg-white/5"
          >
            Retry
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md px-2 py-1 text-xs font-medium hover:bg-white/5"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
