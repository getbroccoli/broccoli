import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { AgentTokensDocument, RevokeAgentTokenDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Props = {
  token: { id: string; name: string };
  onClose: () => void;
};

/** Confirms revoking one token; the agent using it is refused from its next call. */
export function RevokeAgentTokenDialog({ token, onClose }: Props) {
  const [revokeToken, revocation] = usePayloadMutation(RevokeAgentTokenDocument, {
    refetch: [AgentTokensDocument],
  });

  const revoke = async () => {
    try {
      await revokeToken({ variables: { id: token.id } });
    } catch {
      return;
    }
    onClose();
  };

  return (
    <AlertDialog open onOpenChange={(open) => !open && !revocation.loading && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("mcpAgents.tokens.revokeTitle", { name: token.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("mcpAgents.tokens.revokeDetail", { name: token.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {(revocation.error || revocation.payloadError) && (
          <p role="alert" className="text-sm text-destructive">
            {t("mcpAgents.tokens.revokeFailed")}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={revocation.loading}>
            {t("mcpAgents.tokens.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={revocation.loading}
            focusableWhenDisabled
            onClick={() => void revoke()}
          >
            {revocation.loading ? t("mcpAgents.tokens.revoking") : t("mcpAgents.tokens.revoke")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
