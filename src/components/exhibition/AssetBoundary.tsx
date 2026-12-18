import { Component, type ReactNode } from "react";

// A missing optional model or image should only affect its own place in the room.
export class AssetBoundary extends Component<{ children: ReactNode; fallback?: ReactNode; onFailure?: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure?.(); }
  render() { return this.state.failed ? this.props.fallback ?? null : this.props.children; }
}
