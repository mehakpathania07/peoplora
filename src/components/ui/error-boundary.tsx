import * as React from 'react';
import { Button } from './button.tsx';
import { Card } from './card.tsx';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('[PEOPLORA UI Error]', error.message);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen peoplora-canvas flex items-center justify-center p-6">
          <Card className="max-w-md w-full p-7 text-center space-y-4">
            <div className="font-display text-xl font-bold text-[#100B13] dark:text-white">
              Something went wrong
            </div>
            <p className="text-sm text-[#29101F]/70 dark:text-[#F2C9D8]/70">
              An unexpected display error occurred. Reload the page to safely continue working.
            </p>
            <div className="pt-1 flex justify-center">
              <Button onClick={this.handleReload}>Reload PEOPLORA</Button>
            </div>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
