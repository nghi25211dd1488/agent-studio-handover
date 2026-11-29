interface GoogleSignInButtonProps {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'light' | 'dark';
  testId?: string;
}

/**
 * Official Google Sign-In Material button styling (lightweight, zero Firebase import
 * so rendering this button never increases initial landing bundle size).
 */
export function GoogleSignInButton({
  onClick,
  disabled = false,
  loading = false,
  label = 'Sign in with Google',
  size = 'sm',
  variant = 'light',
  testId = 'btn-google-signin',
}: GoogleSignInButtonProps) {
  const heightClass = size === 'md' ? 'h-9 px-3.5 text-xs' : 'h-8 px-3 text-xs';
  const colorClass =
    variant === 'dark'
      ? 'border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800 hover:border-slate-500'
      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      data-testid={testId}
      className={`gsi-material-button inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border font-medium whitespace-nowrap shadow-2xs transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${heightClass} ${colorClass}`}
    >
      <span className="gsi-material-button-icon inline-flex h-4 w-4 shrink-0 items-center justify-center">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="block h-4 w-4"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </span>
      <span className="gsi-material-button-contents">
        {loading ? 'Đang đăng nhập...' : label}
      </span>
    </button>
  );
}
