import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import i18n from '../i18n.ts';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught component error:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error) {
          friendlyMessage = i18n.t('errorBoundary.dbNetworkError', {
            op: parsed.operationType,
            path: parsed.path || 'record',
            error: parsed.error,
          });
        }
      } catch {
        // Plain error message
      }

      if (this.props.compact) {
        return (
          <div className="bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#E3BFC4] dark:border-[#5C2A32] rounded-[3px] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#7A1F2B] dark:text-[#E598A3]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {this.props.title || i18n.t('errorBoundary.defaultCompactTitle')}
              </h2>
            </div>
            <p className="text-xs text-[#525860] dark:text-[#A3ACB7] leading-relaxed break-words">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{i18n.t('errorBoundary.retrySection')}</span>
            </button>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#F5F6F7] dark:bg-[#121417] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
            <div className="px-5 py-3 bg-[#7A1F2B] text-white flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-bold">
                {this.props.title || i18n.t('errorBoundary.defaultFullTitle')}
              </h2>
            </div>
            <div className="p-6">
              <p className="text-sm text-[#525860] dark:text-[#A3ACB7] leading-relaxed mb-5 break-words">
                {friendlyMessage}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-medium"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{i18n.t('errorBoundary.tryAgain')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] text-sm font-medium hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A]"
                >
                  {i18n.t('errorBoundary.reloadPage')}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
