import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'अज्ञात त्रुटि हुई।',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('PumpSet Manager ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f6f8f6] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#dce4dc] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-bold text-[#0f1f14]">कुछ तकनीकी समस्या आ गई है</h1>
                <p className="text-sm text-slate-600 mt-1">
                  चिंता न करें, आपका डेटा सुरक्षित है। कृपया ऐप को पुनः लोड करें।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-2 hover:bg-emerald-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>ऐप पुनः लोड करें</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
