import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected rendering error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F3F5F8] p-6">
          <div className="max-w-md w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-[#9B2C2C] mb-3">
              <AlertTriangle className="w-5 h-5" />
              <h1 className="text-[18px] font-semibold text-[#17263C]">Application Error</h1>
            </div>
            <p className="text-[15px] text-[#596779] mb-5 leading-relaxed">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-md bg-[#344B68] px-4 py-2 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
