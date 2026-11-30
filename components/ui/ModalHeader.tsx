interface ModalHeaderProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
}

export function ModalHeader({ title, subtitle, onClose }: ModalHeaderProps) {
  return (
    <div className="-mx-6 -mt-6 mb-5 px-6 py-4 rounded-t-2xl bg-slate-50 border-b border-slate-200 flex items-start justify-between">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        {subtitle ? (
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-slate-500 hover:text-slate-900 transition-colors"
        aria-label="Close"
      >
        <i className="fas fa-times" />
      </button>
    </div>
  );
}
