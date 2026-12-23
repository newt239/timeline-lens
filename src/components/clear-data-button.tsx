import { AlertDialog, Button } from "@heroui/react";
import { TrashIcon } from "@phosphor-icons/react";

type Props = {
  needsConfirmation: boolean;
  onClear: () => void;
};

export const ClearDataButton = ({ needsConfirmation, onClear }: Props) => {
  const trigger = (
    <Button size="sm" variant="danger-soft" onPress={needsConfirmation ? undefined : onClear}>
      <TrashIcon aria-hidden weight="bold" />
      データを消去
    </Button>
  );

  if (!needsConfirmation) {
    return trigger;
  }

  return (
    <AlertDialog>
      {trigger}
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container size="sm">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>データを消去しますか？</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>読み込んだデータをこの端末から消去します。この操作は取り消せません。</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                キャンセル
              </Button>
              <Button slot="close" variant="danger" onPress={onClear}>
                消去
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
};
