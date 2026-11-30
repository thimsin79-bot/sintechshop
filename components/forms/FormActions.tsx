import { cn } from "@/lib/utils";

type FormActionVariant = "primary" | "success" | "danger";

interface FormActionsProps {
  onCancel: () => void;
  submitLabel: string;
  cancelLabel?: string;
  variant?: FormActionVariant;
}

const variantClass: Record<FormActionVariant, string> = {
  primary: "btn-dark-modern transition",
  success: "bg-emerald-600 hover:bg-emerald-700",
  danger: "bg-rose-600 hover:bg-rose-700",
};

export function FormActions({
  onCancel,
  submitLabel,
  cancelLabel = "Cancel",
  variant = "primary",
}: FormActionsProps) {
  return (
    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
      <button
        type="button"
        onClick={onCancel}
        className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition"
      >
        {cancelLabel}
      </button>
      <button
        type="submit"
        className={cn(
          "w-full sm:w-auto px-4 py-2 text-sm font-medium text-white rounded-lg",
          variantClass[variant],
        )}
      >
        {submitLabel}
      </button>
    </div>
  );
}
