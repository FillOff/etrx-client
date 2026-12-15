'use client';

import { useEffect, useRef, useState } from 'react';
import { formatRatingSelection } from '../services/ladder';
import styles from './rating-multiselect.module.css';

export default function RatingMultiSelect({
  options,
  value,
  onChange,
  disabled,
  anyLabel,
  noRatingLabel,
}: {
  options: number[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled: boolean;
  anyLabel: string;
  noRatingLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const selectedNumbers = value.map(Number).filter(Number.isFinite);
  const summary =
    selectedNumbers.length > 0
      ? formatRatingSelection(selectedNumbers, noRatingLabel)
      : anyLabel;

  function toggleRating(rating: number) {
    const key = String(rating);
    onChange(
      value.includes(key)
        ? value.filter((item) => item !== key)
        : [...value, key],
    );
  }

  return (
    <div className={styles.multiSelect} ref={rootRef}>
      <button
        type="button"
        className={styles.multiSelectTrigger}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={summary}
      >
        <span className={styles.multiSelectValue}>{summary}</span>
        <span aria-hidden="true" className={styles.multiSelectArrow}>
          ▾
        </span>
      </button>
      {open && !disabled && (
        <div
          className={styles.multiSelectPanel}
          role="listbox"
          aria-multiselectable="true"
        >
          <button
            type="button"
            className={`${styles.multiSelectOption} ${
              value.length === 0 ? styles.multiSelectOptionActive : ''
            }`}
            onClick={() => onChange([])}
          >
            {anyLabel}
          </button>
          <div className={styles.multiSelectOptions}>
            {options.map((rating) => {
              const key = String(rating);
              const checked = value.includes(key);
              return (
                <label
                  key={key}
                  className={`${styles.multiSelectOption} ${
                    checked ? styles.multiSelectOptionActive : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRating(rating)}
                  />
                  <span>{rating === 0 ? noRatingLabel : rating}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
