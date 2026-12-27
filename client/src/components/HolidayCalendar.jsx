import { useMemo, useState } from 'react';
import { CalendarHeart, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTodayDateInput } from '../utils/format.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const TYPE_STYLE = {
  'National Holiday': {
    cellBg: '#eef2ff',
    border: '#a5b4fc',
    text: '#3730a3',
    badge: '#e0e7ff',
  },
  'Festival Holiday': {
    cellBg: '#fffbeb',
    border: '#fcd34d',
    text: '#92400e',
    badge: '#fef3c7',
  },
  'Public Holiday': {
    cellBg: '#eff6ff',
    border: '#93c5fd',
    text: '#1e40af',
    badge: '#dbeafe',
  },
};

const pad2 = (n) => String(n).padStart(2, '0');

export default function HolidayCalendar({ holidays = [] }) {
  const todayKey = getTodayDateInput();
  const [initY, initM] = todayKey.split('-').map(Number);
  const [year, setYear] = useState(initY);
  const [month, setMonth] = useState(initM - 1); // 0-indexed
  const [selectedHoliday, setSelectedHoliday] = useState(null);

  const yearsAvailable = useMemo(() => {
    const ys = new Set(holidays.map((h) => Number(h.date.slice(0, 4))));
    ys.add(initY);
    return Array.from(ys).sort((a, b) => a - b);
  }, [holidays, initY]);

  const holidayMap = useMemo(() => {
    const map = new Map();
    for (const h of holidays) {
      map.set(h.date, h);
    }
    return map;
  }, [holidays]);

  const monthsWithHolidaysInYear = useMemo(() => {
    const set = new Set();
    for (const h of holidays) {
      if (Number(h.date.slice(0, 4)) === year) {
        set.add(Number(h.date.slice(5, 7)) - 1);
      }
    }
    return set;
  }, [holidays, year]);

  const monthHolidays = useMemo(() => {
    const prefix = `${year}-${pad2(month + 1)}-`;
    return holidays
      .filter((h) => h.date.startsWith(prefix))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [holidays, year, month]);

  const firstDayWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells = [];
  for (let i = 0; i < firstDayWeekday; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(d);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const goPrevMonth = () => {
    setSelectedHoliday(null);
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setSelectedHoliday(null);
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setSelectedHoliday(null);
    setYear(initY);
    setMonth(initM - 1);
  };

  return (
    <div className="qp-card p-3 p-md-4">
      {/* Header Controls */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div className="d-flex align-items-center gap-2">
          <CalendarHeart size={18} className="text-primary" />
          <h2 className="h6 fw-bold mb-0">
            {MONTH_NAMES[month]} {year}
          </h2>
          <span className="badge rounded-pill text-bg-light border text-dark">
            {monthHolidays.length} holiday{monthHolidays.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm"
            style={{ width: '92px' }}
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setSelectedHoliday(null);
            }}
            aria-label="Select year"
          >
            {yearsAvailable.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <div className="btn-group btn-group-sm" role="group" aria-label="Month navigation">
            <button
              type="button"
              className="btn btn-light border"
              onClick={goPrevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="btn btn-light border px-2"
              onClick={goToday}
            >
              Today
            </button>
            <button
              type="button"
              className="btn btn-light border"
              onClick={goNextMonth}
              aria-label="Next month"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Month Pills (dots mark months that contain holidays) */}
      <div className="d-flex flex-wrap gap-1 mb-3">
        {MONTH_NAMES.map((name, idx) => {
          const active = idx === month;
          const hasHol = monthsWithHolidaysInYear.has(idx);
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                setMonth(idx);
                setSelectedHoliday(null);
              }}
              className={`btn btn-sm py-0 px-2 position-relative ${
                active ? 'qp-btn-primary' : hasHol ? 'btn-outline-primary' : 'btn-light border text-secondary'
              }`}
              style={{ fontSize: '0.72rem' }}
              title={hasHol ? `${name} ${year} has holiday(s)` : `No holidays in ${name} ${year}`}
            >
              {name.slice(0, 3)}
              {hasHol && !active && (
                <span
                  style={{
                    display: 'inline-block',
                    width: 5,
                    height: 5,
                    borderRadius: '50%',
                    backgroundColor: '#2563eb',
                    marginLeft: 4,
                    verticalAlign: 'middle',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="d-flex flex-wrap align-items-center gap-3 small mb-3 text-secondary">
        {Object.entries(TYPE_STYLE).map(([type, st]) => (
          <span key={type} className="d-inline-flex align-items-center gap-1" style={{ fontSize: '0.74rem' }}>
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 3,
                backgroundColor: st.badge,
                border: `1px solid ${st.border}`,
                display: 'inline-block',
              }}
            />
            {type}
          </span>
        ))}
        <span className="d-inline-flex align-items-center gap-1" style={{ fontSize: '0.74rem' }}>
          <span
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              backgroundColor: '#2563eb',
              display: 'inline-block',
            }}
          />
          Today
        </span>
      </div>

      {/* Calendar Grid */}
      <div className="table-responsive">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
            gap: '6px',
            minWidth: '520px',
          }}
        >
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="text-center fw-semibold text-secondary small py-1"
              style={{ fontSize: '0.74rem' }}
            >
              {day}
            </div>
          ))}

          {cells.map((dayNum, idx) => {
            if (!dayNum) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="rounded-2"
                  style={{ minHeight: '68px', backgroundColor: '#f8fafc' }}
                />
              );
            }
            const dateKey = `${year}-${pad2(month + 1)}-${pad2(dayNum)}`;
            const holiday = holidayMap.get(dateKey);
            const isToday = dateKey === todayKey;
            const style = holiday ? TYPE_STYLE[holiday.type] || TYPE_STYLE['Public Holiday'] : null;

            return (
              <div
                key={dateKey}
                onClick={() => holiday && setSelectedHoliday(holiday)}
                className="rounded-2 p-2 d-flex flex-column justify-content-between"
                style={{
                  minHeight: '68px',
                  backgroundColor: style ? style.cellBg : '#ffffff',
                  border: style
                    ? `1.5px solid ${style.border}`
                    : isToday
                      ? '1.5px solid #2563eb'
                      : '1px solid #e2e8f0',
                  cursor: holiday ? 'pointer' : 'default',
                }}
                title={holiday ? `${holiday.name} (${holiday.type})` : dateKey}
              >
                <div className="d-flex align-items-center justify-content-between">
                  <span
                    className={`small fw-semibold ${isToday ? 'text-white rounded-circle d-inline-flex align-items-center justify-content-center' : ''}`}
                    style={{
                      fontSize: '0.78rem',
                      ...(isToday
                        ? { width: 22, height: 22, backgroundColor: '#2563eb' }
                        : { color: style ? style.text : '#334155' }),
                    }}
                  >
                    {dayNum}
                  </span>
                </div>

                {holiday && (
                  <div
                    className="fw-semibold mt-1"
                    style={{
                      fontSize: '0.68rem',
                      lineHeight: 1.2,
                      color: style.text,
                      wordBreak: 'break-word',
                    }}
                  >
                    {holiday.name}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Holiday or Month Summary */}
      <div className="mt-3 pt-3 border-top small">
        {selectedHoliday ? (
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div>
              <strong>{selectedHoliday.date}</strong> —{' '}
              <span className="fw-semibold text-primary">{selectedHoliday.name}</span>{' '}
              <span className="badge rounded-pill qp-badge-called ms-1">
                {selectedHoliday.type}
              </span>
              <span className="text-secondary ms-2">Attendance check-ins & leave applications are locked.</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-link p-0 text-decoration-none"
              onClick={() => setSelectedHoliday(null)}
            >
              Close
            </button>
          </div>
        ) : monthHolidays.length > 0 ? (
          <div className="d-flex flex-wrap gap-2">
            {monthHolidays.map((h) => {
              const st = TYPE_STYLE[h.type] || TYPE_STYLE['Public Holiday'];
              return (
                <button
                  key={h.date}
                  type="button"
                  onClick={() => setSelectedHoliday(h)}
                  className="btn btn-sm rounded-pill py-1 px-3 border-0"
                  style={{ backgroundColor: st.badge, color: st.text, fontSize: '0.76rem' }}
                >
                  <strong>{h.date.slice(8)}</strong> {MONTH_NAMES[month].slice(0, 3)}: {h.name}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-secondary">
            No public holidays in {MONTH_NAMES[month]} {year}. Highlighted month buttons above show months with holidays.
          </span>
        )}
      </div>
    </div>
  );
}
