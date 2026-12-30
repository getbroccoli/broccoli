import { Component, type ReactNode, Suspense } from "react";

import { ModulePartFailed } from "./ModulePartFailed";

type Props = {
  /** Which part this is, for the log when it fails: its place, and its module, record or tab. */
  name: string;
  loading: ReactNode;
  failed?: ReactNode;
  children: ReactNode;
};

/** Holds a module's part that loads when shown: `loading` until it arrives, `failed` in place of one that breaks. */
export class ModulePart extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    // The error's text may carry record values, so only its name is logged.
    console.error("Module part failed", this.props.name, error.name);
  }

  render() {
    const { loading, failed = <ModulePartFailed />, children } = this.props;
    return this.state.failed ? failed : <Suspense fallback={loading}>{children}</Suspense>;
  }
}
