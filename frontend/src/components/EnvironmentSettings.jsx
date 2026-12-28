import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CloudSun, MapPin, RefreshCw, Save } from 'lucide-react';
import { getAdminSettings, syncCalendarContext, updateAdminSettings } from '../services/api';

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const mapWmoCodeToWeather = (code) => {
  if (code === 0 || code === 1) return 'sunny';
  if ([2, 3, 45, 48].includes(code)) return 'cloudy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowy';
  return 'rainy';
};

const getCurrentSeason = () => {
  const m = new Date().getMonth() + 1;
  if (m === 12 || m <= 2) return 'winter';
  if (m <= 4) return 'spring';
  if (m <= 8) return 'summer';
  return 'autumn';
};

const fetchLiveWeatherForCoords = async (lat, lon) => {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather API request failed');
  const data = await res.json();
  const current = data?.current;
  if (!current) throw new Error('Missing current weather data');
  return {
    temperature_celsius: Number(Number(current.temperature_2m).toFixed(1)),
    weather: mapWmoCodeToWeather(Number(current.weather_code)),
    season: getCurrentSeason(),
    last_weather_sync: Date.now(),
  };
};

const EnvironmentSettings = () => {
  const [settings, setSettings] = useState({
    is_holiday: 0,
    is_bridge_day: 0,
    season: 'winter',
    temperature_celsius: 25.0,
    weather: 'sunny',
    is_exam_week: 0,
    auto_weather_enabled: false,
    location_lat: null,
    location_lon: null,
    last_weather_sync: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locLoading, setLocLoading] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const [message, setMessage] = useState('');

  const syncWeatherWithCoords = useCallback(async (lat, lon, baseSettings) => {
    const live = await fetchLiveWeatherForCoords(lat, lon);
    const updated = {
      ...(baseSettings || settings),
      ...live,
      auto_weather_enabled: true,
      manual_weather_override: false,
      location_lat: lat,
      location_lon: lon,
    };
    setSettings(updated);
    await updateAdminSettings(updated);
    return updated;
  }, [settings]);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const data = await getAdminSettings();
        const merged = { ...settings, ...data };
        setSettings(merged);
        if (
          merged.auto_weather_enabled &&
          merged.location_lat != null &&
          merged.location_lon != null &&
          Date.now() - (merged.last_weather_sync || 0) >= TWO_HOURS_MS
        ) {
          try {
            await syncWeatherWithCoords(merged.location_lat, merged.location_lon, merged);
            setMessage('Auto-updated live weather from your saved location.');
          } catch {
            // Keep existing settings if offline
          }
        }
      } catch {
        setMessage('Could not load settings.');
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!settings.auto_weather_enabled || settings.location_lat == null || settings.location_lon == null) {
      return undefined;
    }
    const timer = window.setInterval(async () => {
      try {
        await syncWeatherWithCoords(settings.location_lat, settings.location_lon, settings);
        setMessage('Weather auto-updated (2-hour schedule).');
        window.setTimeout(() => setMessage(''), 3500);
      } catch {
        // Ignore transient network error during background refresh
      }
    }, TWO_HOURS_MS);
    return () => window.clearInterval(timer);
  }, [settings, syncWeatherWithCoords]);

  const handleRequestLocationWeather = () => {
    if (!navigator.geolocation) {
      setMessage('Error: Geolocation is not supported on this device.');
      return;
    }
    setLocLoading(true);
    setMessage('');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          setLocationDenied(false);
          const { latitude, longitude } = position.coords;
          const updated = await syncWeatherWithCoords(latitude, longitude, settings);
          setMessage(`Live weather synced: ${updated.temperature_celsius}°C, ${updated.weather} (auto-updates every 2 hrs).`);
        } catch {
          setMessage('Error fetching live weather for your location.');
        } finally {
          setLocLoading(false);
        }
      },
      (err) => {
        setLocLoading(false);
        setLocationDenied(true);
        if (err.code === 1) {
          setMessage('Location permission denied. Click "Allow Location Weather" again to grant permission.');
        } else {
          setMessage('Could not get location. Click the location button again to retry.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleDisableLocation = async () => {
    const updated = { ...settings, auto_weather_enabled: false, manual_weather_override: true };
    setSettings(updated);
    try {
      await updateAdminSettings(updated);
      setMessage('Auto-location weather disabled. Using manual weather values.');
    } catch {
      setMessage('Error updating settings.');
    }
  };

  const handleSyncFromCalendar = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await syncCalendarContext();
      if (res?.settings) {
        setSettings((prev) => ({ ...prev, ...res.settings }));
      }
      setMessage(res?.message || 'Synced Holiday/Bridge/Exam flags from Academic Calendar.');
    } catch {
      setMessage('Could not sync from Academic Calendar.');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (event) => {
    const { name, value, type } = event.target;
    setSettings((prev) => ({
      ...prev,
      [name]: ['is_holiday', 'is_bridge_day', 'is_exam_week'].includes(name)
        ? Number.parseInt(value, 10)
        : type === 'number'
          ? Number.parseFloat(value)
          : value,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    try {
      let payload = { ...settings };
      if (settings.auto_weather_enabled && settings.location_lat != null && settings.location_lon != null) {
        try {
          const live = await fetchLiveWeatherForCoords(settings.location_lat, settings.location_lon);
          payload = { ...payload, ...live, manual_weather_override: false };
          setSettings(payload);
        } catch {
          // Fall back to current form values if weather API is unreachable
        }
      } else if (!settings.auto_weather_enabled) {
        payload = { ...payload, manual_weather_override: true };
      }
      await updateAdminSettings(payload);
      setMessage(
        payload.auto_weather_enabled
          ? `Settings & live weather updated (${payload.temperature_celsius}°C, ${payload.weather}).`
          : 'Settings saved. New orders will use this context.'
      );
      window.setTimeout(() => setMessage(''), 3500);
    } catch {
      setMessage('Error saving settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-card flex min-h-48 items-center justify-center p-8">
        <RefreshCw className="mr-3 animate-spin text-[var(--primary)]" size={22} />
        <span className="text-sm font-bold text-[var(--on-surface-variant)]">Loading settings...</span>
      </div>
    );
  }

  return (
    <section className="glass-card p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="section-title">Environment Settings</h2>
          <p className="section-copy">These values are appended to new orders for demand forecasting.</p>
        </div>
        <span className="cn-chip cn-chip-warm">ML model input</span>
      </div>

      <div className="mb-6 flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white/75 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-sky-100 p-2.5 text-sky-700">
            <CloudSun size={22} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">
              Live Location Weather {settings.auto_weather_enabled ? '(Active — updates every 2 hrs)' : '(Manual)'}
            </p>
            <p className="text-xs text-slate-500">
              {settings.auto_weather_enabled && settings.last_weather_sync
                ? `Last synced: ${new Date(settings.last_weather_sync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : locationDenied
                  ? 'Permission not granted yet — click the button to ask for location permission again.'
                  : 'Allow location access to fetch live temperature & weather automatically.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="cn-button cn-button-secondary"
            onClick={handleRequestLocationWeather}
            disabled={locLoading}
            type="button"
          >
            {locLoading ? <RefreshCw className="animate-spin" size={16} /> : <MapPin size={16} />}
            {locLoading
              ? 'Fetching...'
              : settings.auto_weather_enabled
                ? 'Update Weather Now'
                : 'Allow Location Weather'}
          </button>
          {settings.auto_weather_enabled && (
            <button
              className="cn-button cn-button-secondary text-xs"
              onClick={handleDisableLocation}
              type="button"
            >
              Switch to Manual
            </button>
          )}
          <button
            className="cn-button cn-button-secondary"
            onClick={handleSyncFromCalendar}
            disabled={saving}
            type="button"
          >
            <Calendar size={16} />
            Fetch from Calendar
          </button>
        </div>
      </div>

      <div className="responsive-grid">
        <div className="space-y-4">
          <SelectField label="Is Holiday?" name="is_holiday" value={settings.is_holiday} onChange={handleChange} options={yesNoOptions} />
          <SelectField label="Is Bridge Day?" name="is_bridge_day" value={settings.is_bridge_day} onChange={handleChange} options={yesNoOptions} />
          <SelectField label="Is Exam Week?" name="is_exam_week" value={settings.is_exam_week} onChange={handleChange} options={yesNoOptions} />
        </div>
        <div className="space-y-4">
          <div>
            <label className="form-label" htmlFor="temperature_celsius">Temperature (C)</label>
            <input
              id="temperature_celsius"
              className="form-input"
              type="number"
              name="temperature_celsius"
              step="0.1"
              value={settings.temperature_celsius}
              onChange={handleChange}
            />
          </div>
          <SelectField label="Season" name="season" value={settings.season} onChange={handleChange} options={[
            ['spring', 'Spring'],
            ['summer', 'Summer'],
            ['autumn', 'Autumn'],
            ['winter', 'Winter'],
          ]} />
          <SelectField label="Weather" name="weather" value={settings.weather} onChange={handleChange} options={[
            ['sunny', 'Sunny'],
            ['cloudy', 'Cloudy'],
            ['rainy', 'Rainy'],
            ['snowy', 'Snowy'],
          ]} />
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className={`text-sm font-bold ${message.includes('Error') || message.includes('Could') || message.includes('denied') ? 'text-[var(--error)]' : 'text-[var(--secondary)]'}`}>
          {message}
        </span>
        <button className="cn-button cn-button-primary" onClick={handleSave} disabled={saving} type="button">
          {saving ? <RefreshCw className="animate-spin" size={17} /> : <Save size={17} />}
          {saving ? 'Updating...' : 'Update & Save Context'}
        </button>
      </div>
    </section>
  );
};

const SelectField = ({ label, name, value, onChange, options }) => (
  <div>
    <label className="form-label" htmlFor={name}>{label}</label>
    <select id={name} className="form-input" name={name} value={value} onChange={onChange}>
      {options.map(([optionValue, optionLabel]) => (
        <option key={optionValue} value={optionValue}>{optionLabel}</option>
      ))}
    </select>
  </div>
);

const yesNoOptions = [
  [1, 'Yes'],
  [0, 'No'],
];

export default EnvironmentSettings;
