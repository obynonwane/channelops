import { Btn, FormField, TextBox } from './ui';

interface Props {
  label: string;
  confirm: string;
  onConfirm: (value: string) => void;
  error: string;
  submitting: boolean;
  idleText: string;
  busyText: string;
}

export function ConfirmPasswordSubmit({ label, confirm, onConfirm, error, submitting, idleText, busyText }: Props) {
  return (
    <>
      <FormField label={label}>
        <TextBox
          type="password"
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          required
          autoComplete="new-password"
        />
      </FormField>
      {error && <p className="ui-note ui-err">{error}</p>}
      <Btn type="submit" className="ui-btn-block" disabled={submitting}>
        {submitting ? busyText : idleText}
      </Btn>
    </>
  );
}
