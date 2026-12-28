import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, CheckCircle2, ChevronLeft, ChevronRight, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { addCalendarEvent, deleteCalendarEvent, getCalendarEvents, syncCalendarContext } from '../services/api';

const CATEGORY_STYLES = {
  exam: { label: 'Exam / CIE / SEE', pill: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-500' },
  holiday: { label: 'Holiday', pill: 'bg-rose-100 text-rose-800 border-rose-300', dot: 'bg-rose-500' },
  bridge: { label: 'Bridge Day', pill: 'bg-orange-100 text-orange-800 border-orange-300', dot: 'bg-orange-500' },
  academic: { label: 'Academic Event', pill: 'bg-sky-100 text-sky-800 border-sky-300', dot: 'bg-sky-500' },
};

const pad2 = (n) => String(n).padStart(2, '0');
const toYMD = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const CalendarView = () => {
  const todayStr = useMemo(() => toYMD(new Date()), []);
  const [cursorDate, setCursorDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [events, setEvents] = useState([]);
  const [selectedContext, setSelectedContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [filterCat, setFilterCat] = useState('all');
  const [message, setMessage] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: '',
    start_date: todayStr,
    end_date: todayStr,
    category: 'academic',
    remarks: '',
  });

  const loadEvents = useCallback(async (targetDate = selectedDate) => {
    try {
      const data = await getCalendarEvents(targetDate);
      setEvents(Array.isArray(data?.events) ? data.events : []);
      setSelectedContext(data?.context || null);
    } catch {
      setMessage('Could not load academic calendar events.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadEvents(selectedDate);
  }, [loadEvents, selectedDate]);

  const handleSyncDate = async (dateToSync) => {
    setSyncing(true);
    setMessage('');
    try {
      const res = await syncCalendarContext(dateToSync);
      const s = res?.settings || {};
      setMessage(
        `Synced ${dateToSync} to ML Context: Holiday=${s.is_holiday ? 'Yes' : 'No'}, Bridge=${s.is_bridge_day ? 'Yes' : 'No'}, Exam Week=${s.is_exam_week ? 'Yes' : 'No'}.`
      );
      await loadEvents(dateToSync);
    } catch {
      setMessage('Failed to sync calendar context.');
    } finally {
      setSyncing(false);
    }
  };

  const handleAddEvent = async (e) => {
    e.preventDefault();
    if (!newEvent.title.trim() || !newEvent.start_date) return;
    try {
      await addCalendarEvent(newEvent);
      setNewEvent({ title: '', start_date: selectedDate, end_date: selectedDate, category: 'academic', remarks: '' });
      setShowAddForm(false);
      setMessage('Custom calendar event added.');
      await loadEvents(selectedDate);
    } catch {
      setMessage('Failed to add event.');
    }
  };

  const handleDeleteEvent = async (id) => {
    try {
      await deleteCalendarEvent(id);
      setMessage('Event removed.');
      await loadEvents(selectedDate);
    } catch {
      setMessage('Failed to delete event.');
    }
  };

  const monthLabel = cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const calendarDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay(); // 0 = Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${pad2(month + 1)}-${pad2(day)}`;
      const dayEvents = events.filter((ev) => ev.start_date <= dateStr && ev.end_date >= dateStr);
      const isSunday = new Date(year, month, day).getDay() === 0;
      cells.push({ day, dateStr, dayEvents, isSunday });
    }
    return cells;
  }, [cursorDate, events]);

  const filteredList = useMemo(() => {
    return events.filter((ev) => filterCat === 'all' || ev.category === filterCat);
  }, [events, filterCat]);

  if (loading) {
    return (
      <div className="glass-card flex min-h-48 items-center justify-center p-8">
        <RefreshCw className="mr-3 animate-spin text-[var(--primary)]" size={22} />
        <span className="text-sm font-bold text-[var(--on-surface-variant)]">Loading academic calendar...</span>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <div className="glass-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="section-title flex items-center gap-2">
              <CalendarIcon size={22} className="text-[var(--primary)]" />
              RVCE Academic Calendar &amp; ML Context
            </h2>
            <p className="section-copy">
              View semester exams, holidays, and events. Automatically derive Holiday, Bridge Day, and Exam Week flags for demand forecasting.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="cn-button cn-button-primary"
              disabled={syncing}
              onClick={() => handleSyncDate(todayStr)}
            >
              <Sparkles size={16} />
              {syncing ? 'Syncing...' : "Auto-Sync Today's Context"}
            </button>
            <button
              type="button"
              className="cn-button cn-button-secondary"
              onClick={() => {
                setNewEvent((prev) => ({ ...prev, start_date: selectedDate, end_date: selectedDate }));
                setShowAddForm((v) => !v);
              }}
            >
              <Plus size={16} />
              Add Event
            </button>
          </div>
        </div>

        {message && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 border border-emerald-200">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {showAddForm && (
          <form onSubmit={handleAddEvent} className="mt-4 grid gap-3 rounded-3xl border border-slate-200 bg-white/80 p-4 sm:grid-cols-2">
            <input
              type="text"
              className="form-input"
              placeholder="Event title (e.g., College Fest, Lab Exam)"
              value={newEvent.title}
              onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
              required
            />
            <select
              className="form-input"
              value={newEvent.category}
              onChange={(e) => setNewEvent({ ...newEvent, category: e.target.value })}
            >
              <option value="academic">Academic Event</option>
              <option value="exam">Exam / CIE / SEE</option>
              <option value="holiday">Holiday</option>
              <option value="bridge">Bridge Day</option>
            </select>
            <div>
              <label className="form-label">From Date</label>
              <input
                type="date"
                className="form-input"
                value={newEvent.start_date}
                onChange={(e) => setNewEvent({ ...newEvent, start_date: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="form-label">To Date</label>
              <input
                type="date"
                className="form-input"
                value={newEvent.end_date}
                onChange={(e) => setNewEvent({ ...newEvent, end_date: e.target.value })}
                required
              />
            </div>
            <input
              type="text"
              className="form-input sm:col-span-2"
              placeholder="Remarks (optional)"
              value={newEvent.remarks}
              onChange={(e) => setNewEvent({ ...newEvent, remarks: e.target.value })}
            />
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="cn-button cn-button-secondary" onClick={() => setShowAddForm(false)}>
                Cancel
              </button>
              <button type="submit" className="cn-button cn-button-primary">
                Save Event
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="glass-card p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-xl font-bold text-slate-800">{monthLabel}</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="cn-button cn-button-secondary cn-icon-button"
                onClick={() => setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() - 1, 1))}
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="cn-button cn-button-secondary text-xs px-3 py-1.5"
                onClick={() => {
                  const now = new Date();
                  setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(toYMD(now));
                }}
              >
                Today
              </button>
              <button
                type="button"
                className="cn-button cn-button-secondary cn-icon-button"
                onClick={() => setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 1, 1))}
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap gap-3 text-xs font-semibold text-slate-600">
            {Object.entries(CATEGORY_STYLES).map(([key, st]) => (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} />
                {st.label}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="h-20 rounded-2xl bg-slate-50/40" />;
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`flex h-20 flex-col items-start justify-between rounded-2xl border p-2 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--primary)] bg-amber-50/90 ring-2 ring-[var(--primary)]/30'
                      : cell.isSunday
                        ? 'border-rose-100 bg-rose-50/40 hover:bg-rose-50/70'
                        : 'border-slate-200/70 bg-white/80 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className={`text-xs font-bold ${isToday ? 'rounded-full bg-[var(--primary)] px-1.5 py-0.5 text-white' : cell.isSunday ? 'text-rose-600' : 'text-slate-700'}`}>
                      {cell.day}
                    </span>
                    {cell.dayEvents.length > 0 && (
                      <div className="flex gap-0.5">
                        {cell.dayEvents.slice(0, 3).map((ev) => (
                          <span key={ev.id} className={`h-2 w-2 rounded-full ${CATEGORY_STYLES[ev.category]?.dot || 'bg-slate-400'}`} />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="w-full space-y-0.5 overflow-hidden">
                    {cell.dayEvents.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className={`truncate rounded px-1 py-0.5 text-[10px] font-semibold border ${CATEGORY_STYLES[ev.category]?.pill || 'bg-slate-100 text-slate-700'}`}
                      >
                        {ev.title}
                      </div>
                    ))}
                    {cell.dayEvents.length > 2 && (
                      <div className="text-[9px] font-bold text-slate-400">+{cell.dayEvents.length - 2} more</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="glass-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Selected Date</p>
            <h3 className="mt-1 text-xl font-bold text-slate-900">{selectedDate}</h3>

            {selectedContext && (
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className={`rounded-2xl p-2.5 border ${selectedContext.is_holiday ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <div className="text-[10px] font-bold uppercase">Holiday</div>
                  <div className="text-sm font-extrabold">{selectedContext.is_holiday ? 'Yes' : 'No'}</div>
                </div>
                <div className={`rounded-2xl p-2.5 border ${selectedContext.is_bridge_day ? 'bg-orange-50 border-orange-200 text-orange-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <div className="text-[10px] font-bold uppercase">Bridge</div>
                  <div className="text-sm font-extrabold">{selectedContext.is_bridge_day ? 'Yes' : 'No'}</div>
                </div>
                <div className={`rounded-2xl p-2.5 border ${selectedContext.is_exam_week ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <div className="text-[10px] font-bold uppercase">Exam</div>
                  <div className="text-sm font-extrabold">{selectedContext.is_exam_week ? 'Yes' : 'No'}</div>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Events on {selectedDate}
              </p>
              {selectedContext?.is_sunday && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3 text-xs font-bold text-rose-700">
                  Sunday — Canteen Closed / Weekly Holiday
                </div>
              )}
              {(!selectedContext?.activeEvents || selectedContext.activeEvents.length === 0) ? (
                <p className="text-sm text-slate-500">No scheduled academic events on this day.</p>
              ) : (
                selectedContext.activeEvents.map((ev) => (
                  <div key={ev.id} className="rounded-2xl border border-slate-200 bg-white/85 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`cn-chip text-[10px] font-bold uppercase border ${CATEGORY_STYLES[ev.category]?.pill || ''}`}>
                        {ev.category}
                      </span>
                      {ev.is_system === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteEvent(ev.id)}
                          className="text-rose-500 hover:text-rose-700"
                          title="Delete custom event"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-800">{ev.title}</p>
                    <p className="text-xs text-slate-500">
                      {ev.start_date === ev.end_date ? ev.start_date : `${ev.start_date} to ${ev.end_date}`}
                      {ev.remarks ? ` · ${ev.remarks}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => handleSyncDate(selectedDate)}
            className="cn-button cn-button-primary w-full"
          >
            <Sparkles size={16} />
            Sync This Date to ML Context
          </button>
        </div>
      </div>

      <div className="glass-card p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-lg font-bold text-slate-800">All Academic Calendar Events ({filteredList.length})</h3>
          <div className="flex flex-wrap gap-2">
            {[
              ['all', 'All'],
              ['exam', 'Exams'],
              ['holiday', 'Holidays'],
              ['bridge', 'Bridge Days'],
              ['academic', 'Academic'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterCat(id)}
                className={`cn-button ${filterCat === id ? 'cn-button-primary' : 'cn-button-secondary'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="cn-table-wrap max-h-[420px]">
          <table className="cn-table">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Activity / Event</th>
                <th>Category</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((ev) => (
                <tr
                  key={ev.id}
                  className="cursor-pointer hover:bg-amber-50/50"
                  onClick={() => {
                    const [y, m] = ev.start_date.split('-').map(Number);
                    setCursorDate(new Date(y, m - 1, 1));
                    setSelectedDate(ev.start_date);
                  }}
                >
                  <td className="whitespace-nowrap font-semibold">{ev.start_date}</td>
                  <td className="whitespace-nowrap font-semibold">{ev.end_date}</td>
                  <td className="font-bold text-slate-800">{ev.title}</td>
                  <td>
                    <span className={`cn-chip text-xs font-bold uppercase border ${CATEGORY_STYLES[ev.category]?.pill || ''}`}>
                      {ev.category}
                    </span>
                  </td>
                  <td className="text-xs text-slate-600">{ev.remarks || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

export default CalendarView;
