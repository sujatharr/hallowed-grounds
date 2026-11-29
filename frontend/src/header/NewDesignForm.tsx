import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { createDesign } from '../api/client';
import { ApiError } from '../api/errors';
import type { Design } from '../api/types';
import {
  validateLotDimension,
  validateName,
  validateNorthAngle,
  validatePostcode,
} from './validation';
import './NewDesignForm.css';

export interface NewDesignFormProps {
  /** Called with the Design returned by the backend after a successful create. */
  onCreated: (design: Design) => void;
}

type FieldKey = 'name' | 'postcode' | 'lotWidth' | 'lotDepth' | 'northAngle';
type FieldErrors = Partial<Record<FieldKey, string>>;

export function NewDesignForm({ onCreated }: NewDesignFormProps) {
  const baseId = useId();
  const [name, setName] = useState('');
  const [postcode, setPostcode] = useState('');
  const [lotWidth, setLotWidth] = useState('');
  const [lotDepth, setLotDepth] = useState('');
  const [northAngle, setNorthAngle] = useState('0');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const errors: FieldErrors = {};
    const checks: [FieldKey, string | null][] = [
      ['name', validateName(name)],
      ['postcode', validatePostcode(postcode)],
      ['lotWidth', validateLotDimension(lotWidth, 'lot width')],
      ['lotDepth', validateLotDimension(lotDepth, 'lot depth')],
      ['northAngle', validateNorthAngle(northAngle)],
    ];
    for (const [key, message] of checks) {
      if (message !== null) errors[key] = message;
    }
    setFieldErrors(errors);
    setRequestError(null);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    try {
      const design = await createDesign({
        name: name.trim(),
        postcode,
        lotWidth: Number(lotWidth),
        lotDepth: Number(lotDepth),
        northAngle: Number(northAngle),
      });
      setPending(false);
      setName('');
      setPostcode('');
      setLotWidth('');
      setLotDepth('');
      setNorthAngle('0');
      setFieldErrors({});
      setRequestError(null);
      onCreated(design);
    } catch (err) {
      setPending(false);
      setRequestError(err instanceof ApiError ? err.message : 'Could not create the design.');
    }
  }

  const fields: {
    key: FieldKey;
    label: string;
    value: string;
    set: (v: string) => void;
    inputMode?: 'numeric' | 'decimal';
  }[] = [
    { key: 'name', label: 'Name', value: name, set: setName },
    { key: 'postcode', label: 'Postcode', value: postcode, set: setPostcode, inputMode: 'numeric' },
    { key: 'lotWidth', label: 'Lot width (m)', value: lotWidth, set: setLotWidth, inputMode: 'decimal' },
    { key: 'lotDepth', label: 'Lot depth (m)', value: lotDepth, set: setLotDepth, inputMode: 'decimal' },
    { key: 'northAngle', label: 'North angle (°)', value: northAngle, set: setNorthAngle, inputMode: 'decimal' },
  ];

  return (
    <form className="new-design-form" onSubmit={handleSubmit} noValidate aria-label="New design">
      {fields.map((f) => {
        const id = `${baseId}-${f.key}`;
        const error = fieldErrors[f.key];
        return (
          <div className="new-design-form__field" key={f.key}>
            <label className="new-design-form__label" htmlFor={id}>
              {f.label}
            </label>
            <input
              id={id}
              className="new-design-form__input"
              type="text"
              inputMode={f.inputMode}
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error && (
              <span id={`${id}-error`} className="new-design-form__error" role="alert">
                {error}
              </span>
            )}
          </div>
        );
      })}
      <button className="new-design-form__submit" type="submit" disabled={pending}>
        {pending ? 'Creating…' : 'Create design'}
      </button>
      {requestError && (
        <p className="new-design-form__error" role="alert">
          {requestError}
        </p>
      )}
    </form>
  );
}
