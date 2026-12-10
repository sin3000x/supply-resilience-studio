import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
  componentStack: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: '' }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ error, componentStack: info.componentStack ?? '' })
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div
        style={{
          maxWidth: 720,
          margin: '48px auto',
          padding: 24,
          borderRadius: 12,
          border: '1px solid #ef4444',
          background: '#fef2f2',
          color: '#7f1d1d',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>页面渲染异常 / Render Error</h2>
        <p style={{ margin: '0 0 12px', fontSize: 14 }}>
          {this.state.error.message || String(this.state.error)}
        </p>
        {this.state.componentStack && (
          <pre
            style={{
              margin: '0 0 16px',
              padding: 12,
              overflow: 'auto',
              maxHeight: 260,
              borderRadius: 8,
              background: '#fff',
              color: '#1f2937',
              fontSize: 12,
            }}
          >
            {this.state.error.stack}
            {'\n'}
            {this.state.componentStack}
          </pre>
        )}
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid #dc2626',
            background: '#dc2626',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          刷新页面 / Reload
        </button>
      </div>
    )
  }
}
