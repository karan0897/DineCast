import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ClipboardList,
  Download,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { apiRequest, downloadCsvReport } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { FeedbackSummary, MealType, Menu, Mess, TurnoutForecast, WasteAudit } from '../types';

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snacks', 'dinner'];

export function ManagerPortal() {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [messes, setMesses] = useState<Mess[]>([]);
  const [messId, setMessId] = useState<number>(user?.messId ?? 1);

  // Turnout Forecast state
  const [forecastMeal, setForecastMeal] = useState<MealType>('lunch');
  const [targetDate, setTargetDate] = useState<string>(today);
  const [forecast, setForecast] = useState<TurnoutForecast | null>(null);
  const [actualAttendanceInput, setActualAttendanceInput] = useState<string>('360');

  // Menu Editor state
  const [menuDate, setMenuDate] = useState<string>(today);
  const [menuMeal, setMenuMeal] = useState<MealType>('lunch');
  const [dishInput, setDishInput] = useState<string>('');
  const [menuItems, setMenuItems] = useState<string[]>([]);
  const [existingMenus, setExistingMenus] = useState<Menu[]>([]);

  // Waste & Summary state
  const [wasteAudits, setWasteAudits] = useState<WasteAudit[]>([]);
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [wasteDate, setWasteDate] = useState<string>(today);
  const [wasteMeal, setWasteMeal] = useState<MealType>('lunch');
  const [preparedPortions, setPreparedPortions] = useState<string>('380');
  const [leftoverKg, setLeftoverKg] = useState<string>('7.5');
  const [wasteNotes, setWasteNotes] = useState<string>('');

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    apiRequest<{ messes: Mess[] }>('/messes').then((res) => {
      setMesses(res.messes);
      if (user?.role === 'manager' && user.messId) {
        setMessId(user.messId);
      } else if (res.messes.length > 0 && !user?.messId) {
        setMessId(res.messes[0].id);
      }
    });
  }, [user?.role, user?.messId]);

  const loadTurnout = useCallback(async () => {
    if (!messId) return;
    try {
      const res = await apiRequest<TurnoutForecast>(
        `/analytics/turnout?messId=${messId}&mealType=${forecastMeal}&targetDate=${targetDate}`
      );
      setForecast(res);
    } catch {
      // handled silently
    }
  }, [messId, forecastMeal, targetDate]);

  const loadOperations = useCallback(async () => {
    if (!messId) return;
    try {
      const [menusRes, wasteRes, summaryRes] = await Promise.all([
        apiRequest<{ menus: Menu[] }>(`/menus?messId=${messId}&menuDate=${menuDate}`),
        apiRequest<{ wasteAudits: WasteAudit[] }>(`/analytics/waste?messId=${messId}`),
        apiRequest<{ summary: FeedbackSummary }>(`/feedbacks/summary?messId=${messId}`),
      ]);
      setExistingMenus(menusRes.menus);
      setWasteAudits(wasteRes.wasteAudits);
      setSummary(summaryRes.summary);
    } catch {
      // ignore
    }
  }, [messId, menuDate]);

  useEffect(() => {
    loadTurnout();
  }, [loadTurnout]);

  useEffect(() => {
    loadOperations();
  }, [loadOperations]);

  useEffect(() => {
    const match = existingMenus.find((m) => m.mealType === menuMeal);
    setMenuItems(match ? match.items : []);
  }, [existingMenus, menuMeal]);

  function addDish() {
    const trimmed = dishInput.trim();
    if (!trimmed) return;
    if (!menuItems.includes(trimmed)) {
      setMenuItems((prev) => [...prev, trimmed]);
    }
    setDishInput('');
  }

  async function handleSaveMenu(e: FormEvent) {
    e.preventDefault();
    if (menuItems.length === 0) {
      setToast({ type: 'err', text: 'Add at least one dish before saving the menu.' });
      return;
    }
    try {
      await apiRequest('/menus', {
        method: 'POST',
        body: JSON.stringify({
          messId,
          menuDate,
          mealType: menuMeal,
          items: menuItems,
        }),
      });
      setToast({ type: 'ok', text: `Menu published for ${menuMeal} (${menuDate}).` });
      await loadOperations();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Menu save failed' });
    }
  }

  async function handleLogAttendance(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/analytics/attendance', {
        method: 'POST',
        body: JSON.stringify({
          messId,
          logDate: targetDate,
          mealType: forecastMeal,
          actualCount: Number(actualAttendanceInput),
          predictedCount: forecast?.predictedCount ?? null,
        }),
      });
      setToast({ type: 'ok', text: 'Attendance count recorded for turnout model.' });
      await loadTurnout();
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Attendance logging failed',
      });
    }
  }

  async function handleLogWaste(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/analytics/waste', {
        method: 'POST',
        body: JSON.stringify({
          messId,
          auditDate: wasteDate,
          mealType: wasteMeal,
          preparedPortions: Number(preparedPortions),
          leftoverKg: Number(leftoverKg),
          notes: wasteNotes,
        }),
      });
      setWasteNotes('');
      setToast({ type: 'ok', text: 'Waste audit saved.' });
      await loadOperations();
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'Waste audit failed' });
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadCsvReport(messId);
      setToast({ type: 'ok', text: 'CSV summary downloaded.' });
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'CSV export failed' });
    } finally {
      setExporting(false);
    }
  }

  const activeMess = messes.find((m) => m.id === messId);
  const maxBar = Math.max(
    1,
    ...(forecast?.history.map((h) => h.actual_count) ?? [1]),
    forecast?.predictedCount ?? 1
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-terracotta-700">
            Manager Operations
          </span>
          <h1 className="font-display text-3xl font-bold text-espresso mt-1">
            {activeMess ? activeMess.name : 'Dining Hall'} Control Desk
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {user?.role === 'admin' ? (
            <select
              value={messId}
              onChange={(e) => setMessId(Number(e.target.value))}
              className="rounded-xl border border-stoneBorder bg-surface px-3.5 py-2 text-sm font-medium"
            >
              {messes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="px-3.5 py-2 rounded-xl bg-[#F3EDE3] border border-stoneBorder text-xs font-semibold text-stone-700">
              Assigned Hall: <span className="text-espresso font-bold">{activeMess?.name}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-xl bg-espresso hover:bg-stone-800 text-white text-xs font-semibold px-4 py-2.5 transition-colors shadow-sm"
          >
            <Download size={15} />
            {exporting ? 'Exporting...' : 'Export Waste & Feedback CSV'}
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-semibold border ${
            toast.type === 'ok'
              ? 'bg-sage-50 border-sage-200 text-sage-700'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid sm:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
          <div className="text-xs font-semibold text-stone-500">Predicted Turnout</div>
          <div className="mt-1 font-mono text-3xl font-bold text-espresso">
            {forecast ? forecast.predictedCount : '—'}
          </div>
          <div className="mt-1 text-[11px] font-mono text-terracotta-700">
            {forecast ? `${forecast.method} (${forecast.source})` : 'Loading...'}
          </div>
        </div>
        <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
          <div className="text-xs font-semibold text-stone-500">Historical Avg</div>
          <div className="mt-1 font-mono text-3xl font-bold text-espresso">
            {forecast ? forecast.historicalAverage : '—'}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 capitalize">{forecastMeal} baseline</div>
        </div>
        <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
          <div className="text-xs font-semibold text-stone-500">Avg Meal Rating</div>
          <div className="mt-1 font-mono text-3xl font-bold text-espresso">
            {summary ? `${summary.averageRating}/5` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-stone-500">
            {summary ? `${summary.total} reviews analyzed` : ''}
          </div>
        </div>
        <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
          <div className="text-xs font-semibold text-stone-500">Sentiment Split</div>
          <div className="mt-2 flex items-center gap-2 text-xs font-mono">
            <span className="px-2 py-0.5 rounded bg-sage-100 text-sage-700">
              +{summary?.sentimentCounts.positive ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
              ~{summary?.sentimentCounts.neutral ?? 0}
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">
              -{summary?.sentimentCounts.negative ?? 0}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-stone-500">
            Top issue: taste ({summary?.issueCounts.taste ?? 0})
          </div>
        </div>
      </div>

      {/* Middle Grid: Turnout Forecast + Menu Publisher */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Turnout Forecast */}
        <div className="lg:col-span-6 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <TrendingUp size={18} className="text-terracotta-600" />
              <h2 className="font-display text-xl font-bold">Meal Turnout Forecast</h2>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-full bg-terracotta-50 text-terracotta-700">
              <Sparkles size={12} />
              {forecast?.method ?? 'ml_model'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">Meal</label>
              <select
                value={forecastMeal}
                onChange={(e) => setForecastMeal(e.target.value as MealType)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm capitalize"
              >
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Target Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          {/* Mini SVG Bar Chart */}
          <div className="rounded-2xl bg-canvas border border-stoneBorder p-4">
            <div className="text-[11px] font-semibold text-stone-500 mb-3">
              Recent Attendance vs Predicted ({forecastMeal})
            </div>
            <div className="flex items-end gap-2 h-28">
              {(forecast?.history ?? []).map((pt) => {
                const pct = Math.max(12, Math.round((pt.actual_count / maxBar) * 100));
                return (
                  <div key={pt.log_date} className="flex-1 flex flex-col items-center gap-1">
                    <div className="text-[10px] font-mono text-stone-500">{pt.actual_count}</div>
                    <div className="w-full bg-stone-200/70 rounded-t-md h-20 flex items-end">
                      <div
                        className="w-full bg-stone-700 rounded-t-md transition-all"
                        style={{ height: `${pct}%` }}
                        title={`${pt.log_date}: ${pt.actual_count}`}
                      />
                    </div>
                    <div className="text-[9px] font-mono text-stone-400">
                      {pt.log_date.slice(5)}
                    </div>
                  </div>
                );
              })}
              {forecast && (
                <div className="flex-1 flex flex-col items-center gap-1">
                  <div className="text-[10px] font-mono font-bold text-terracotta-700">
                    {forecast.predictedCount}
                  </div>
                  <div className="w-full bg-terracotta-100 rounded-t-md h-20 flex items-end">
                    <div
                      className="w-full bg-terracotta-600 rounded-t-md"
                      style={{
                        height: `${Math.max(
                          12,
                          Math.round((forecast.predictedCount / maxBar) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="text-[9px] font-mono font-bold text-terracotta-700">NEXT</div>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleLogAttendance} className="flex items-end gap-3 pt-1">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Record Actual Headcount ({targetDate})
              </label>
              <input
                type="number"
                min={0}
                required
                value={actualAttendanceInput}
                onChange={(e) => setActualAttendanceInput(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-espresso hover:bg-stone-800 text-white text-xs font-semibold px-4 py-2.5"
            >
              Log Attendance
            </button>
          </form>
        </div>

        {/* Menu Publisher */}
        <form
          onSubmit={handleSaveMenu}
          className="lg:col-span-6 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2.5">
            <Utensils size={18} className="text-terracotta-600" />
            <h2 className="font-display text-xl font-bold">Create / Update Daily Menu</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Menu Date
              </label>
              <input
                type="date"
                value={menuDate}
                onChange={(e) => setMenuDate(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Meal Slot
              </label>
              <select
                value={menuMeal}
                onChange={(e) => setMenuMeal(e.target.value as MealType)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm capitalize"
              >
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              Add Dish Item
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={dishInput}
                onChange={(e) => setDishInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDish();
                  }
                }}
                placeholder="e.g., Paneer Tikka Masala"
                className="flex-1 rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addDish}
                className="inline-flex items-center gap-1 rounded-xl bg-[#F3EDE3] hover:bg-[#EAE1D3] border border-stoneBorder px-3.5 py-2 text-xs font-bold"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </div>

          <div className="min-h-[100px] rounded-2xl bg-canvas border border-stoneBorder p-3.5 flex flex-wrap gap-2 content-start">
            {menuItems.length === 0 ? (
              <span className="text-xs text-stone-400">
                No dishes yet for {menuMeal}. Add items above.
              </span>
            ) : (
              menuItems.map((dish) => (
                <span
                  key={dish}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-stoneBorder text-xs font-semibold"
                >
                  {dish}
                  <button
                    type="button"
                    onClick={() => setMenuItems((prev) => prev.filter((d) => d !== dish))}
                    className="text-stone-400 hover:text-rose-600"
                    aria-label={`Remove ${dish}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              ))
            )}
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-terracotta-600 hover:bg-terracotta-700 text-white text-sm font-semibold py-2.5 shadow-sm transition-colors"
          >
            Publish {menuMeal} Menu
          </button>
        </form>
      </div>

      {/* Bottom: Waste Audit Logger & History */}
      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleLogWaste}
          className="lg:col-span-5 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <ClipboardList size={18} className="text-terracotta-600" />
            <h2 className="font-display text-xl font-bold">Log Leftover & Waste</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={wasteDate}
                onChange={(e) => setWasteDate(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">Meal</label>
              <select
                value={wasteMeal}
                onChange={(e) => setWasteMeal(e.target.value as MealType)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm capitalize"
              >
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Prepared Portions
              </label>
              <input
                type="number"
                min={0}
                required
                value={preparedPortions}
                onChange={(e) => setPreparedPortions(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                Leftover (kg)
              </label>
              <input
                type="number"
                min={0}
                step="0.1"
                required
                value={leftoverKg}
                onChange={(e) => setLeftoverKg(e.target.value)}
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">Notes</label>
            <input
              type="text"
              value={wasteNotes}
              onChange={(e) => setWasteNotes(e.target.value)}
              placeholder="e.g., Rice over-prepared due to rain"
              className="w-full rounded-xl border border-stoneBorder bg-canvas px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-espresso hover:bg-stone-800 text-white text-sm font-semibold py-2.5"
          >
            Save Waste Audit
          </button>
        </form>

        <div className="lg:col-span-7 rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-stoneBorder pb-3 mb-4">
            <h2 className="font-display text-xl font-bold">Recent Waste Audits</h2>
            <span className="text-xs font-mono text-stone-500">{wasteAudits.length} records</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stoneBorder text-stone-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Meal</th>
                  <th className="py-2 pr-3">Portions</th>
                  <th className="py-2 pr-3">Leftover</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stoneBorder">
                {wasteAudits.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 pr-3 font-mono">{w.auditDate}</td>
                    <td className="py-2.5 pr-3 capitalize font-semibold">{w.mealType}</td>
                    <td className="py-2.5 pr-3 font-mono">{w.preparedPortions}</td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-terracotta-700">
                      {w.leftoverKg} kg
                    </td>
                    <td className="py-2.5 text-stone-600">{w.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
