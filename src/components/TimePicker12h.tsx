import React from 'react';
import { buildTime12h, Meridiem, parseTimeComponents } from '../utils/timeUtils';

interface TimePicker12hProps {
  value: string;
  onChange: (newValue12h: string) => void;
  disabled?: boolean;
  compact?: boolean;
  dark?: boolean;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_LIST = Array.from({ length: 60 }, (_, i) => i);

export const TimePicker12h: React.FC<TimePicker12hProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
  dark = false,
}) => {
  const parsed = parseTimeComponents(value);

  const handleHourChange = (newH12: number) => {
    onChange(buildTime12h(newH12, parsed.minute, parsed.meridiem));
  };

  const handleMinuteChange = (newMin: number) => {
    onChange(buildTime12h(parsed.hour12, newMin, parsed.meridiem));
  };

  const handleMeridiemChange = (newMer: Meridiem) => {
    onChange(buildTime12h(parsed.hour12, parsed.minute, newMer));
  };

  const selectClass = dark
    ? 'bg-slate-800 border border-slate-700 text-white rounded-xl font-bold focus:ring-2 focus:ring-sky-500 focus:outline-hidden'
    : 'bg-slate-50 border border-slate-300 text-slate-900 rounded-xl font-bold focus:ring-2 focus:ring-sky-500 focus:outline-hidden';

  const padClass = compact ? 'px-1.5 py-1 text-xs' : 'px-2.5 py-2 text-xs';

  return (
    <div className="flex items-center gap-1.5" dir="rtl">
      {/* Minute first in RTL visual or Hour first? In RTL with flex, let's place Hour -> Minute -> ص/م inside a ltr mini-group for familiar clock reading 2:00 م */}
      <div className="flex items-center gap-1" dir="ltr">
        {/* Hour (1 - 12) */}
        <select
          value={parsed.hour12}
          disabled={disabled}
          onChange={(e) => handleHourChange(parseInt(e.target.value, 10))}
          className={`${selectClass} ${padClass} cursor-pointer`}
          aria-label="الساعة"
        >
          {HOURS_12.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>

        <span className={`font-black ${dark ? 'text-slate-400' : 'text-slate-500'}`}>:</span>

        {/* Minute (00 - 59) */}
        <select
          value={parsed.minute}
          disabled={disabled}
          onChange={(e) => handleMinuteChange(parseInt(e.target.value, 10))}
          className={`${selectClass} ${padClass} cursor-pointer`}
          aria-label="الدقائق"
        >
          {MINUTES_LIST.map((m) => (
            <option key={m} value={m}>
              {m.toString().padStart(2, '0')}
            </option>
          ))}
        </select>
      </div>

      {/* ص / م Toggle Buttons */}
      <div
        className={`flex items-center rounded-xl p-0.5 border ${
          dark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-300'
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => handleMeridiemChange('ص')}
          className={`px-2 ${compact ? 'py-0.5 text-[11px]' : 'py-1.5 text-xs'} rounded-lg font-black transition cursor-pointer ${
            parsed.meridiem === 'ص'
              ? 'bg-sky-600 text-white shadow-2xs'
              : dark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ص
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => handleMeridiemChange('م')}
          className={`px-2 ${compact ? 'py-0.5 text-[11px]' : 'py-1.5 text-xs'} rounded-lg font-black transition cursor-pointer ${
            parsed.meridiem === 'م'
              ? 'bg-purple-600 text-white shadow-2xs'
              : dark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          م
        </button>
      </div>
    </div>
  );
};
