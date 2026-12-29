import { Component, type ReactNode } from "react";

type Props = { recordType: string; recordId: string; fallback: ReactNode; children: ReactNode };

/** Shows `fallback` in place of a module's preview that fails, so the decision still works. */
export class ApprovalPreviewBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    const { recordType, recordId } = this.props;
    // The error's text may carry record values, so only its name is logged.
    console.error("Approval preview failed", { recordType, recordId }, error.name);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
