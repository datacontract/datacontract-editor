import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Tooltip from './Tooltip.jsx';
import OverrideInheritedButton from './OverrideInheritedButton.jsx';
import QuestionMarkCircleIcon from "./icons/QuestionMarkCircleIcon.jsx";
import useBufferedField from '../../hooks/useBufferedField.js';
import { asText } from '../../utils/lenientValues.js';

/**
 * A self-validating textarea component that shows errors for required, minLength, maxLength
 * Follows the same pattern as ValidatedInput
 */
const ValidatedTextarea = ({
  name,
  label,
  value,
  onChange,
  onClear,
  required = false,
  tooltip,
  placeholder,
  rows = 3,
  minLength,
  maxLength,
  actions,
  inheritedValue,
  className = '',
  placeholderClassName = 'placeholder:text-gray-400',
  onBlur,
  ...props
}) => {
  const { t } = useTranslation();

  const commitChange = (e) => {
    if (onClear && e.target.value.trim() === '') {
      onClear();
      return;
    }
    onChange?.(e);
  };

  // Buffer keystrokes locally; committing to the store re-serializes the
  // whole document, so it only happens after a typing pause or on blur
  const [displayValue, handleChange, flush] = useBufferedField(value, commitChange, name);
  const handleBlur = (e) => {
    flush();
    onBlur?.(e);
  };

  const textareaRef = useRef(null);
  const handleOverride = (inherited) => {
    handleChange({ target: { value: inherited } });
    flush();
    textareaRef.current?.focus();
  };

  const strValue = asText(displayValue);
  const trimmed = strValue.trim();

  const errorMessages = [];
  if (required && trimmed === '') {
    errorMessages.push(t('input.required'));
  }
  if (trimmed !== '' && minLength !== undefined && trimmed.length < minLength) {
    errorMessages.push(t('input.minLength', { min: minLength, current: trimmed.length }));
  }
  if (trimmed !== '' && maxLength !== undefined && trimmed.length > maxLength) {
    errorMessages.push(t('input.maxLength', { max: maxLength, current: trimmed.length }));
  }

  const hasError = errorMessages.length > 0;

  const ringClass = hasError
    ? 'ring-red-300 focus:ring-red-500'
    : 'ring-gray-300 focus:ring-indigo-600';

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-1">
          <label htmlFor={name} className="block text-xs font-medium leading-4 text-gray-900">
            {label}
          </label>
          {tooltip && (
            <Tooltip content={tooltip}>
              <QuestionMarkCircleIcon />
            </Tooltip>
          )}
        </div>
        <div className="flex items-center gap-2">
          {trimmed === '' && (
            <OverrideInheritedButton inheritedValue={inheritedValue} onOverride={handleOverride} />
          )}
          {actions}
          {required && (
            <span className="text-xs leading-4 text-gray-500">{t('input.requiredLabel')}</span>
          )}
        </div>
      </div>
      <textarea
        ref={textareaRef}
        id={name}
        name={name}
        rows={rows}
        value={displayValue}
        onChange={handleChange}
        onBlur={handleBlur}
        className={`mt-1 block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 shadow-sm ring-1 ring-inset ${ringClass} ${placeholderClassName} focus:ring-2 focus:ring-inset disabled:bg-gray-50 disabled:text-gray-500 disabled:ring-gray-200 text-xs leading-4 ${className}`}
        placeholder={placeholder}
        aria-invalid={hasError}
        aria-describedby={hasError ? `${name}-error` : undefined}
        {...props}
      />
      {hasError && errorMessages.map((message, idx) => (
        <p key={idx} id={`${name}-error`} className="mt-1 text-xs text-red-600">
          {message}
        </p>
      ))}
    </div>
  );
};

ValidatedTextarea.displayName = 'ValidatedTextarea';

export default ValidatedTextarea;
