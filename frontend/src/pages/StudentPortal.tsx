import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Calendar,
  EyeOff,
  MessageSquare,
  Send,
  ShieldCheck,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Feedback, IssueTag, MealType, Menu, Mess } from '../types';

const MEALS: Array<{ id: MealType; label: string; window: string }> = [
  { id: 'breakfast', label: 'Breakfast', window: '7:30 – 9:30 AM' },
  { id: 'lunch', label: 'Lunch', window: '12:15 – 2:30 PM' },
  { id: 'snacks', label: 'Snacks', window: '4:45 – 6:00 PM' },
  { id: 'dinner', label: 'Dinner', window: '7:30 – 9:45 PM' },
];

const ISSUE_TAGS: Array<{ id: IssueTag; label: string }> = [
  { id: 'none', label: 'No Issue' },
  { id: 'taste', label: 'Taste' },
  { id: 'hygiene', label: 'Hygiene' },
  { id: 'quantity', label: 'Quantity' },
];

const SENTIMENT_STYLES = {
  positive: 'bg-sage-100 text-sage-700 border-sage-200',
  neutral: 'bg-amber-100 text-amber-800 border-amber-200',
  negative: 'bg-rose-100 text-rose-800 border-rose-200',
};

export function StudentPortal() {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [messes, setMesses] = useState<Mess[]>([]);
  const [selectedMessId, setSelectedMessId] = useState<number>(user?.messId ?? 1);
  const [menuDate, setMenuDate] = useState<string>(today);
  const [mealType, setMealType] = useState<MealType>('lunch');

  const [menus, setMenus] = useState<Menu[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);

  const [rating, setRating] = useState<number>(4);
  const [issueTag, setIssueTag] = useState<IssueTag>('none');
  const [comment, setComment] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    apiRequest<{ messes: Mess[] }>('/messes').then((res) => {
      setMesses(res.messes);
      if (res.messes.length > 0) {
        const preferred = user?.messId
          ? res.messes.find((m) => m.id === user.messId)?.id
          : undefined;
        setSelectedMessId(preferred ?? res.messes[0].id);
      }
    });
  }, [user?.messId]);

  const loadData = useCallback(async () => {
    if (!selectedMessId) return;
    setLoading(true);
    try {
      const [menuRes, fbRes] = await Promise.all([
        apiRequest<{ menus: Menu[] }>(
          `/menus?messId=${selectedMessId}&menuDate=${menuDate}`
        ),
        apiRequest<{ feedbacks: Feedback[] }>(`/feedbacks?messId=${selectedMessId}&limit=15`),
      ]);
      setMenus(menuRes.menus);
      setFeedbacks(fbRes.feedbacks);
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  }, [selectedMessId, menuDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMenu = menus.find((m) => m.mealType === mealType) ?? null;

  async function handleSubmitFeedback(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ feedback: Feedback }>('/feedbacks', {
        method: 'POST',
        body: JSON.stringify({
          messId: selectedMessId,
          menuId: activeMenu?.id ?? null,
          isAnonymous,
          rating,
          issueTag,
          comment,
        }),
      });
      setComment('');
      setIssueTag('none');
      setStatusMsg({
        type: 'ok',
        text: `Review saved (${res.feedback.sentimentLabel} • ${Math.round(
          res.feedback.sentimentConfidence * 100
        )}% confidence${res.feedback.isAnonymous ? ' • Anonymous' : ''}).`,
      });
      await loadData();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit feedback',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header & Selectors */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-terracotta-700">
            Student Dining Portal
          </span>
          <h1 className="font-display text-3xl font-bold text-espresso mt-1">
            Daily Menu & Meal Pulse
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-stone-500 mb-1">
              Dining Hall
            </label>
            <select
              value={selectedMessId}
              onChange={(e) => setSelectedMessId(Number(e.target.value))}
              className="rounded-xl border border-stoneBorder bg-surface px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-terracotta-500/30"
            >
              {messes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-500 mb-1">Date</label>
            <div className="relative">
              <Calendar
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none"
              />
              <input
                type="date"
                value={menuDate}
                onChange={(e) => setMenuDate(e.target.value)}
                className="rounded-xl border border-stoneBorder bg-surface pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-terracotta-500/30"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Meal Type Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {MEALS.map((meal) => {
          const active = meal.id === mealType;
          return (
            <button
              key={meal.id}
              type="button"
              onClick={() => setMealType(meal.id)}
              className={`rounded-2xl border p-3.5 text-left transition-all ${
                active
                  ? 'bg-espresso text-white border-espresso shadow-sm'
                  : 'bg-surface border-stoneBorder hover:border-stone-400 text-espresso'
              }`}
            >
              <div className="text-sm font-bold">{meal.label}</div>
              <div
                className={`text-[11px] font-mono mt-0.5 ${
                  active ? 'text-stone-300' : 'text-stone-500'
                }`}
              >
                {meal.window}
              </div>
            </button>
          );
        })}
      </div>

      {/* Split Workspace: Left Menu + Feedback Form, Right Live Feed */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Menu Card */}
          <div className="rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-stoneBorder pb-4">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-terracotta-50 text-terracotta-700 flex items-center justify-center">
                  <UtensilsCrossed size={18} />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold capitalize">{mealType} Menu</h2>
                  <p className="text-xs text-stone-500 font-mono">{menuDate}</p>
                </div>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F3EDE3] text-stone-700">
                {activeMenu ? `${activeMenu.items.length} dishes` : 'Not published'}
              </span>
            </div>

            {loading ? (
              <div className="py-8 text-sm text-stone-500">Loading menu items...</div>
            ) : activeMenu ? (
              <div className="mt-4 flex flex-wrap gap-2.5">
                {activeMenu.items.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center px-3.5 py-2 rounded-xl bg-canvas border border-stoneBorder text-sm font-medium text-espresso"
                  >
                    {item}
                  </span>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-2xl bg-canvas border border-dashed border-stoneBorder p-5 text-sm text-stone-500">
                No menu has been published for this date and meal slot yet. You can still submit
                general hall feedback below.
              </div>
            )}
          </div>

          {/* Feedback Form */}
          <form
            onSubmit={handleSubmitFeedback}
            className="rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-espresso">
                  Share Meal Feedback
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Write in English or Hinglish (e.g., &ldquo;Paneer mast tha, chai thodi thandi
                  thi&rdquo;).
                </p>
              </div>
            </div>

            {/* Rating Stars */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-2">
                Rating ({rating}/5)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    className={`p-2 rounded-xl border transition-all ${
                      value <= rating
                        ? 'bg-terracotta-50 border-terracotta-500/40 text-terracotta-600'
                        : 'bg-canvas border-stoneBorder text-stone-300'
                    }`}
                    aria-label={`Rate ${value} stars`}
                  >
                    <Star size={20} fill={value <= rating ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
            </div>

            {/* Issue Tag */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-2">Issue Tag</label>
              <div className="flex flex-wrap gap-2">
                {ISSUE_TAGS.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setIssueTag(tag.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                      issueTag === tag.id
                        ? 'bg-espresso text-white border-espresso'
                        : 'bg-canvas text-stone-700 border-stoneBorder hover:border-stone-400'
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Review Textarea */}
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Optional Review (Hinglish / English)
              </label>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Sabzi ekdum fresh aur garam thi, bas counter par chutney kam thi..."
                className="w-full rounded-2xl border border-stoneBorder bg-canvas px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
              />
            </div>

            {/* Anonymous Toggle */}
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F3EDE3] border border-stoneBorder p-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 text-terracotta-700">
                  {isAnonymous ? <EyeOff size={18} /> : <ShieldCheck size={18} />}
                </div>
                <div>
                  <div className="text-sm font-bold text-espresso">Anonymous Feedback</div>
                  <div className="text-xs text-stone-600">
                    {isAnonymous
                      ? 'Enabled: your user_id will NOT be stored or linked in feedbacks.'
                      : 'Disabled: your name appears alongside this review.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isAnonymous}
                onClick={() => setIsAnonymous((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  isAnonymous ? 'bg-terracotta-600' : 'bg-stone-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    isAnonymous ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                  statusMsg.type === 'ok'
                    ? 'bg-sage-50 border-sage-200 text-sage-700'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 disabled:opacity-60 text-white font-semibold text-sm px-5 py-2.5 transition-colors shadow-sm"
            >
              <Send size={15} />
              {submitting ? 'Analyzing & Saving...' : 'Submit Feedback'}
            </button>
          </form>
        </div>

        {/* Right Column: Recent Feedback Stream */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl bg-surface border border-stoneBorder p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-stoneBorder pb-4">
              <div className="flex items-center gap-2">
                <MessageSquare size={18} className="text-terracotta-600" />
                <h2 className="font-display text-xl font-bold">Recent Hall Pulse</h2>
              </div>
              <span className="text-xs font-mono text-stone-500">{feedbacks.length} reviews</span>
            </div>

            <div className="mt-4 space-y-3 max-h-[620px] overflow-y-auto pr-1">
              {feedbacks.length === 0 ? (
                <p className="text-sm text-stone-500 py-6 text-center">
                  No reviews yet for this hall. Be the first!
                </p>
              ) : (
                feedbacks.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-2xl bg-canvas border border-stoneBorder p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-espresso">
                          {fb.isAnonymous ? 'Anonymous Student' : fb.authorName}
                        </span>
                        {fb.issueTag !== 'none' && (
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md bg-[#EAE1D3] text-stone-700">
                            {fb.issueTag}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                          SENTIMENT_STYLES[fb.sentimentLabel]
                        }`}
                      >
                        {fb.sentimentLabel} ({Math.round(fb.sentimentConfidence * 100)}%)
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-terracotta-600">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          size={13}
                          fill={idx < fb.rating ? 'currentColor' : 'none'}
                          className={idx < fb.rating ? 'text-terracotta-600' : 'text-stone-300'}
                        />
                      ))}
                      {fb.mealType && (
                        <span className="ml-2 text-[11px] text-stone-500 capitalize">
                          • {fb.mealType}
                        </span>
                      )}
                    </div>

                    {fb.comment && (
                      <p className="text-xs text-stone-700 leading-relaxed">{fb.comment}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
