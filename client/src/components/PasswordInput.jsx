import { useState } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';

export function PasswordInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = false,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="input-group">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        className="form-control"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        required={required}
      />
      <button
        type="button"
        className="btn btn-outline-secondary"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

export function PasswordChecklist({ password = '' }) {
  const checks = [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'Contains a letter (A–Z)', ok: /[A-Za-z]/.test(password) },
    { label: 'Contains a number (0–9)', ok: /\d/.test(password) },
  ];

  return (
    <div className="d-flex flex-wrap gap-3 mt-2" style={{ fontSize: '0.75rem' }}>
      {checks.map((item) => (
        <span
          key={item.label}
          className={`d-inline-flex align-items-center gap-1 ${
            item.ok ? 'text-success fw-medium' : 'text-secondary'
          }`}
        >
          {item.ok ? <Check size={13} /> : <X size={13} />}
          <span>{item.label}</span>
        </span>
      ))}
    </div>
  );
}
