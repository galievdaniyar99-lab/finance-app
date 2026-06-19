import React, { useState, useEffect, useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Plus, Trash2, TrendingUp, Wallet, AlertTriangle, Check, RotateCcw, CalendarClock } from "lucide-react";

// Хранилище на основе localStorage (работает в любом браузере)
const store = {
  async get(key) {
    const v = localStorage.getItem("fa:" + key);
    return v === null ? null : { value: v };
  },
  async set(key, value) {
    localStorage.setItem("fa:" + key, value);
    return { value };
  },
  async list(prefix) {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("fa:" + prefix)) keys.push(k.slice(3));
    }
    return { keys };
  },
};

// Фиксированные обязательные платежи (галочки)
const FIXED = [
  { id: "loan_halyk", label: "Кредит Halyk", amount: 165000, color: "#3b6ea5" },
  { id: "loan_kaspi", label: "Кредит Kaspi", amount: 50000, color: "#5d5b8c" },
  { id: "deposit_otbasy", label: "Депозит Отбасы", amount: 50000, color: "#2f7d4f", saving: true },
  { id: "utilities", label: "Коммуналка", amount: 20000, color: "#4f8a8b" },
  { id: "food", label: "Продукты", amount: 35000, color: "#7a8450" },
];

// Категории для произвольных дополнительных трат
const EXTRA_CATS = [
  { id: "food_daily", label: "Продукты по мелочи", color: "#8a9a4e" },
  { id: "lunch_work", label: "Обед на работе", color: "#c08a3e" },
  { id: "coffee", label: "Кофе/завтрак", color: "#9c6b42" },
  { id: "delivery", label: "Доставка еды", color: "#c0723e" },
  { id: "cigarettes", label: "Сигареты", color: "#8a6d5a" },
  { id: "transport", label: "Транспорт", color: "#b08442" },
  { id: "shopping", label: "Покупки", color: "#a05c7b" },
  { id: "other", label: "Прочее", color: "#6b7280" },
];

const INCOME = 540000;
const PAYDAY = 10; // число месяца обновления дохода

const ALL_COLORS = Object.fromEntries([...FIXED, ...EXTRA_CATS].map((c) => [c.id, c.color]));
const fmt = (n) => new Intl.NumberFormat("ru-RU").format(Math.round(n)) + " ₸";

// Возвращает "ключ периода" — к какому платёжному циклу (начинается PAYDAY числа) относится дата
function periodKey(d = new Date()) {
  let y = d.getFullYear();
  let m = d.getMonth();
  if (d.getDate() < PAYDAY) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}
function periodLabel(key) {
  const [y, m] = key.split("-").map(Number);
  const months = ["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
  return `${months[m - 1]} ${y}`;
}

export default function FinanceAnalyst() {
  const [period, setPeriod] = useState(periodKey());
  const [paid, setPaid] = useState({});      // { id: true } — отмеченные фиксированные платежи
  const [overrides, setOverrides] = useState({}); // { id: amount } — изменённые суммы фикс. платежей
  const [extras, setExtras] = useState([]);   // произвольные траты
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState({ amount: "", category: "food_daily", note: "" });
  const [savingsTotal, setSavingsTotal] = useState(0); // всего накоплено на депозите за все периоды
  const [trends, setTrends] = useState({}); // { catId: [{ period, total }] } по месяцам

  // Категории, по которым ведём динамику от месяца к месяцу
  const TRACKED = [
    { id: "cigarettes", label: "Сигареты", color: "#8a6d5a" },
    { id: "delivery", label: "Доставка еды", color: "#c0723e" },
    { id: "coffee", label: "Кофе/завтрак", color: "#9c6b42" },
  ];

  const storageKey = `period:${period}`;

  // Подсчёт накоплений на депозит и динамики трекинговых категорий по всем периодам
  const recalcSavings = async () => {
    try {
      const list = await store.list("period:");
      const keys = ((list && list.keys) || []).slice().sort();
      let sum = 0;
      const trackIds = ["cigarettes", "delivery", "coffee"];
      const series = Object.fromEntries(trackIds.map((id) => [id, []]));
      for (const k of keys) {
        try {
          const r = await store.get(k);
          if (!r) continue;
          const d = JSON.parse(r.value);
          if (d.paid && d.paid["deposit_otbasy"]) {
            const amt = (d.overrides && d.overrides["deposit_otbasy"] != null)
              ? d.overrides["deposit_otbasy"] : 50000;
            sum += amt;
          }
          const pk = k.replace("period:", "");
          const byCat = {};
          (d.extras || []).forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
          trackIds.forEach((id) => series[id].push({ period: pk, total: byCat[id] || 0 }));
        } catch (_) {}
      }
      setSavingsTotal(sum);
      setTrends(series);
    } catch (_) {}
  };

  // Загрузка состояния текущего периода
  useEffect(() => {
    (async () => {
      setLoaded(false);
      try {
        const r = await store.get(storageKey);
        if (r) {
          const data = JSON.parse(r.value);
          setPaid(data.paid || {});
          setOverrides(data.overrides || {});
          setExtras(data.extras || []);
        } else {
          setPaid({}); setOverrides({}); setExtras([]);
        }
      } catch (_) {
        setPaid({}); setOverrides({}); setExtras([]);
      }
      setLoaded(true);
      recalcSavings();
    })();
  }, [period]);

  // Автообновление периода (если страница открыта на смене дня)
  useEffect(() => {
    const t = setInterval(() => {
      const k = periodKey();
      if (k !== period) setPeriod(k);
    }, 60000);
    return () => clearInterval(t);
  }, [period]);

  // Сохранение
  useEffect(() => {
    if (!loaded) return;
    store.set(storageKey, JSON.stringify({ paid, overrides, extras }))
      .then(() => recalcSavings())
      .catch(() => {});
  }, [paid, overrides, extras, loaded, storageKey]);

  const togglePaid = (id) => setPaid((p) => ({ ...p, [id]: !p[id] }));
  const amountOf = (f) => (overrides[f.id] != null ? overrides[f.id] : f.amount);

  // Сколько дней до следующего 10 числа
  const daysToPayday = useMemo(() => {
    const now = new Date();
    let next = new Date(now.getFullYear(), now.getMonth(), PAYDAY);
    if (now.getDate() >= PAYDAY) next = new Date(now.getFullYear(), now.getMonth() + 1, PAYDAY);
    return Math.ceil((next - now) / 86400000);
  }, []);

  // Выгрузка повторяющихся напоминаний в календарь (.ics)
  const downloadReminders = () => {
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const dt = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}0000`;
    // Ближайшее 10 число, 10:00
    let payday = new Date(now.getFullYear(), now.getMonth(), PAYDAY, 10);
    if (now.getDate() >= PAYDAY) payday = new Date(now.getFullYear(), now.getMonth() + 1, PAYDAY, 10);
    // Сегодня вечером, 21:00
    const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21);
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FinanceAnalyst//RU",
      "BEGIN:VEVENT",
      `UID:payday-${Date.now()}@finance`,
      `DTSTART:${dt(payday)}`,
      "RRULE:FREQ=MONTHLY;BYMONTHDAY=10",
      "SUMMARY:Финансы: отметить платежи (кредиты, депозит, коммуналка)",
      "BEGIN:VALARM", "TRIGGER:-PT0M", "ACTION:DISPLAY", "DESCRIPTION:Платежи", "END:VALARM",
      "END:VEVENT",
      "BEGIN:VEVENT",
      `UID:daily-${Date.now()}@finance`,
      `DTSTART:${dt(evening)}`,
      "RRULE:FREQ=DAILY",
      "SUMMARY:Финансы: записать траты за день",
      "BEGIN:VALARM", "TRIGGER:-PT0M", "ACTION:DISPLAY", "DESCRIPTION:Траты", "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "finance-reminders.ics";
    a.click();
    URL.revokeObjectURL(url);
  };

  const setOverride = (id, val) => {
    const n = parseFloat(val);
    setOverrides((o) => ({ ...o, [id]: isNaN(n) ? 0 : n }));
  };

  const addExtra = () => {
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) return;
    setExtras((prev) => [
      { id: Date.now(), amount, category: form.category, note: form.note.trim(), date: new Date().toISOString() },
      ...prev,
    ]);
    setForm({ amount: "", category: form.category, note: "" });
  };
  const removeExtra = (id) => setExtras((prev) => prev.filter((x) => x.id !== id));

  const resetPeriod = () => {
    if (!window.confirm("Сбросить отметки об оплате и доп. траты за этот период?")) return;
    setPaid({}); setExtras([]); setOverrides({});
  };

  // Расчёты
  const fixedPaidTotal = useMemo(
    () => FIXED.filter((f) => paid[f.id]).reduce((s, f) => s + amountOf(f), 0),
    [paid, overrides]
  );
  const fixedPlannedTotal = useMemo(() => FIXED.reduce((s, f) => s + amountOf(f), 0), [overrides]);
  const extrasTotal = useMemo(() => extras.reduce((s, e) => s + e.amount, 0), [extras]);
  const foodExtraTotal = useMemo(() => {
    const foodCats = ["food_daily", "lunch_work", "coffee", "delivery"];
    return extras.filter((e) => foodCats.includes(e.category)).reduce((s, e) => s + e.amount, 0);
  }, [extras]);
  const spent = fixedPaidTotal + extrasTotal;
  const remaining = INCOME - spent;
  const plannedRemaining = INCOME - fixedPlannedTotal - extrasTotal;
  const pct = Math.min((spent / INCOME) * 100, 100);
  const over = spent > INCOME;

  const loanTotal = useMemo(
    () => FIXED.filter((f) => f.id.startsWith("loan_")).reduce((s, f) => s + amountOf(f), 0),
    [overrides]
  );
  const dti = (loanTotal / INCOME) * 100;

  const allPaid = FIXED.every((f) => paid[f.id]);
  const paidCount = FIXED.filter((f) => paid[f.id]).length;

  const pieData = useMemo(() => {
    const map = {};
    FIXED.forEach((f) => { if (paid[f.id]) map[f.id] = amountOf(f); });
    extras.forEach((e) => { map[e.category] = (map[e.category] || 0) + e.amount; });
    const lbl = Object.fromEntries([...FIXED, ...EXTRA_CATS].map((c) => [c.id, c.label]));
    return Object.entries(map).map(([id, value]) => ({ id, name: lbl[id], value }));
  }, [paid, overrides, extras]);

  const labelOf = (id) => [...FIXED, ...EXTRA_CATS].find((c) => c.id === id)?.label || id;

  return (
    <div style={S.page}>
      <div style={S.container}>
        <header style={S.header}>
          <div>
            <div style={S.eyebrow}>Личные финансы</div>
            <h1 style={S.title}>Финансовый аналитик</h1>
          </div>
          <Wallet size={28} color="#3b6ea5" strokeWidth={1.5} />
        </header>

        {/* Период */}
        <div style={S.periodBar}>
          <CalendarClock size={16} color="#6b7280" />
          <span style={S.periodText}>Период: <b>{periodLabel(period)}</b></span>
          <span style={S.periodHint}>доход обновляется {PAYDAY}-го числа</span>
          <button style={S.remindBtn} onClick={downloadReminders}><CalendarClock size={13} /> Напоминания в календарь</button>
          <button style={S.resetBtn} onClick={resetPeriod}><RotateCcw size={13} /> Сброс</button>
        </div>

        {/* Сводка */}
        <section style={S.cards}>
          <Card label="Доход" value={fmt(INCOME)} accent="#3b6ea5" icon={<Wallet size={18} />} />
          <Card label="Оплачено" value={fmt(spent)} accent="#a05c7b" icon={<Check size={18} />} />
          <Card
            label={over ? "Превышение" : "Свободно"}
            value={fmt(Math.abs(remaining))}
            accent={over ? "#c0392b" : "#4f8a8b"}
            icon={over ? <AlertTriangle size={18} /> : <TrendingUp size={18} />}
          />
          <Card
            label="Долговая нагрузка"
            value={dti.toFixed(0) + "%"}
            accent={dti >= 40 ? "#c0392b" : dti >= 30 ? "#b08442" : "#7a8450"}
            icon={<AlertTriangle size={18} />}
          />
        </section>

        {/* Прогресс */}
        <section style={S.panel}>
          <div style={S.barTrack}>
            <div style={{ ...S.barFill, width: pct + "%", background: over ? "#c0392b" : "#3b6ea5" }} />
          </div>
          <div style={S.barMeta}>
            <span>{pct.toFixed(0)}% дохода израсходовано</span>
            <span style={{ color: over ? "#c0392b" : "#4f8a8b", fontWeight: 600 }}>
              {over ? `Превышено на ${fmt(-remaining)}` : `Свободно ${fmt(remaining)}`}
            </span>
          </div>
        </section>

        {/* Напоминание о платежах */}
        {!allPaid && daysToPayday <= 5 && (
          <div style={S.reminderBanner}>
            <AlertTriangle size={18} color="#b08442" />
            <span>
              До обновления дохода <b>{daysToPayday} {daysToPayday === 1 ? "день" : daysToPayday < 5 ? "дня" : "дней"}</b>. Не забудь отметить оплаченные платежи — иначе при сбросе периода галочки обнулятся.
            </span>
          </div>
        )}

        {/* Чек-лист платежей */}
        <section style={S.panel}>
          <div style={S.panelHead}>
            <span style={S.panelTitle}>Обязательные платежи</span>
            <span style={{ ...S.badge, background: allPaid ? "#e6f4ea" : "#fdf0e6", color: allPaid ? "#2f7d4f" : "#b08442" }}>
              {allPaid ? "Всё оплачено" : `${paidCount} из ${FIXED.length}`}
            </span>
          </div>
          <div style={{ marginTop: 12 }}>
            {FIXED.map((f) => {
              const isPaid = !!paid[f.id];
              return (
                <div key={f.id} style={{ ...S.checkRow, opacity: isPaid ? 1 : 0.92 }}>
                  <button
                    style={{ ...S.checkbox, background: isPaid ? f.color : "#fff", borderColor: isPaid ? f.color : "#d1d5db" }}
                    onClick={() => togglePaid(f.id)}
                    aria-label={isPaid ? "Отменить" : "Отметить оплаченным"}
                  >
                    {isPaid && <Check size={15} color="#fff" strokeWidth={3} />}
                  </button>
                  <span style={{ ...S.dot, background: f.color }} />
                  <span style={{ ...S.checkLabel, textDecoration: isPaid ? "none" : "none", color: isPaid ? "#1f2937" : "#374151" }}>
                    {f.label}
                  </span>
                  <input
                    style={S.inlineAmount}
                    type="number"
                    value={amountOf(f)}
                    onChange={(e) => setOverride(f.id, e.target.value)}
                  />
                  <span style={S.tg}>₸</span>
                </div>
              );
            })}
          </div>
          <div style={S.checklistFoot}>
            <span>Запланировано всего</span>
            <b>{fmt(fixedPlannedTotal)}</b>
          </div>
        </section>

        {/* График */}
        {pieData.length > 0 && (
          <section style={S.panel}>
            <span style={S.panelTitle}>Структура оплаченного</span>
            <div style={{ height: 240, marginTop: 12 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                    {pieData.map((e) => <Cell key={e.id} fill={ALL_COLORS[e.id]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmt(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {/* Накопления */}
        <section style={S.savingsPanel}>
          <div style={S.panelHead}>
            <span style={{ ...S.panelTitle, color: "#1f4d33" }}>Накопления на депозите Отбасы</span>
            <span style={{ ...S.badge, background: "#d9ecdf", color: "#2f7d4f" }}>
              {paid["deposit_otbasy"] ? "В этом месяце внесено" : "В этом месяце не внесено"}
            </span>
          </div>
          <div style={S.savingsValue}>{fmt(savingsTotal)}</div>
          <div style={S.savingsHint}>
            Накоплено за всё время · по 50 000 ₸ ежемесячно при отметке депозита оплаченным
          </div>
        </section>

        {/* Динамика по месяцам */}
        <section style={S.panel}>
          <span style={S.panelTitle}>Динамика трат по месяцам</span>
          <div style={{ marginTop: 14 }}>
            {TRACKED.map((t) => {
              const series = trends[t.id] || [];
              const current = series.find((s) => s.period === period)?.total || 0;
              const past = series.filter((s) => s.period !== period && s.total > 0);
              const avg = past.length ? past.reduce((a, b) => a + b.total, 0) / past.length : 0;
              const max = Math.max(1, ...series.map((s) => s.total));
              const diff = avg > 0 ? ((current - avg) / avg) * 100 : 0;
              const trendUp = current > avg && avg > 0;
              const trendDown = current < avg && current > 0;
              return (
                <div key={t.id} style={S.trendRow}>
                  <div style={S.trendHead}>
                    <span style={{ ...S.dot, background: t.color }} />
                    <span style={S.trendLabel}>{t.label}</span>
                    <span style={{ ...S.trendCurrent, color: t.color }}>{fmt(current)}</span>
                    {avg > 0 && (
                      <span style={{ ...S.trendDiff, color: trendUp ? "#c0392b" : trendDown ? "#2f7d4f" : "#9ca3af" }}>
                        {trendUp ? "▲" : trendDown ? "▼" : "—"} {Math.abs(diff).toFixed(0)}% к среднему
                      </span>
                    )}
                  </div>
                  <div style={S.spark}>
                    {series.slice(-6).map((s, i) => (
                      <div key={i} style={S.sparkCol} title={`${s.period}: ${fmt(s.total)}`}>
                        <div style={{
                          height: Math.max(2, (s.total / max) * 40),
                          background: s.period === period ? t.color : "#cbd5e1",
                          width: "100%", borderRadius: "2px 2px 0 0",
                        }} />
                      </div>
                    ))}
                    {series.length === 0 && <span style={S.trendEmpty}>Пока нет данных — появятся по мере записи трат</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Доп. траты */}
        <section style={S.panel}>
          <span style={S.panelTitle}>Дополнительные траты</span>
          <div style={S.form}>
            <input
              style={{ ...S.input, flex: "1 1 110px" }}
              type="number"
              placeholder="Сумма, ₸"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && addExtra()}
            />
            <select
              style={{ ...S.input, flex: "1 1 130px" }}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {EXTRA_CATS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <input
              style={{ ...S.input, flex: "2 1 160px" }}
              placeholder="Комментарий"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && addExtra()}
            />
            <button style={S.btnPrimary} onClick={addExtra}><Plus size={16} /> Добавить</button>
          </div>
          {foodExtraTotal > 0 && (
            <div style={S.foodNote}>
              На еду сверх плановых продуктов в этом месяце: <b>{fmt(foodExtraTotal)}</b>
              {foodExtraTotal > 35000 && <span style={S.foodWarn}> — это больше плановой закупки (35 000 ₸)</span>}
            </div>
          )}
          {extras.length > 0 && (
            <div style={{ marginTop: 14 }}>
              {extras.map((e) => (
                <div key={e.id} style={S.row}>
                  <span style={{ ...S.dot, background: ALL_COLORS[e.category] }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={S.rowTitle}>{labelOf(e.category)}</div>
                    {e.note && <div style={S.rowNote}>{e.note}</div>}
                  </div>
                  <div style={S.rowDate}>{new Date(e.date).toLocaleDateString("ru-RU", { day: "2-digit", month: "short" })}</div>
                  <div style={S.rowAmount}>{fmt(e.amount)}</div>
                  <button style={S.iconBtn} onClick={() => removeExtra(e.id)} aria-label="Удалить"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
        </section>

        <footer style={S.footer}>
          Свободный остаток после всех платежей и взноса на депозит: <b style={{ color: plannedRemaining < 0 ? "#c0392b" : "#1f2937" }}>{fmt(plannedRemaining)}</b>. Данные сохраняются автоматически.
        </footer>
      </div>
    </div>
  );
}

function Card({ label, value, accent, icon }) {
  return (
    <div style={S.card}>
      <div style={{ ...S.cardIcon, color: accent }}>{icon}</div>
      <div style={S.cardLabel}>{label}</div>
      <div style={{ ...S.cardValue, color: accent }}>{value}</div>
    </div>
  );
}

const S = {
  page: { minHeight: "100vh", background: "#f4f5f7", fontFamily: "'Georgia', serif", padding: "24px 16px", boxSizing: "border-box" },
  container: { maxWidth: 880, margin: "0 auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, paddingBottom: 16, borderBottom: "2px solid #1f2937" },
  eyebrow: { fontFamily: "system-ui, sans-serif", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "#6b7280", marginBottom: 4 },
  title: { fontSize: 28, fontWeight: 700, color: "#1f2937", margin: 0 },
  periodBar: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 6, padding: "10px 14px", marginBottom: 16, fontFamily: "system-ui, sans-serif", fontSize: 13, color: "#374151" },
  periodText: { color: "#374151" },
  periodHint: { color: "#9ca3af", fontSize: 12 },
  resetBtn: { display: "flex", alignItems: "center", gap: 5, marginLeft: "auto", background: "none", border: "1px solid #d1d5db", borderRadius: 4, padding: "5px 10px", fontSize: 12, color: "#6b7280", cursor: "pointer", fontFamily: "system-ui, sans-serif" },
  remindBtn: { display: "flex", alignItems: "center", gap: 5, background: "#eef3f8", border: "1px solid #c5d6e8", borderRadius: 4, padding: "5px 10px", fontSize: 12, color: "#3b6ea5", cursor: "pointer", fontFamily: "system-ui, sans-serif", fontWeight: 600 },
  reminderBanner: { display: "flex", alignItems: "center", gap: 10, background: "#fdf6e9", border: "1px solid #ecd9b0", borderRadius: 6, padding: "12px 16px", marginBottom: 16, fontFamily: "system-ui, sans-serif", fontSize: 13, color: "#7a5e2e", lineHeight: 1.5 },
  cards: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 },
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 6, padding: "16px 18px" },
  cardIcon: { marginBottom: 8 },
  cardLabel: { fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#6b7280", marginBottom: 4 },
  cardValue: { fontSize: 22, fontWeight: 700 },
  panel: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 6, padding: 18, marginBottom: 16 },
  savingsPanel: { background: "#f1f8f3", border: "1px solid #cde6d4", borderRadius: 6, padding: 18, marginBottom: 16 },
  savingsValue: { fontFamily: "'Georgia', serif", fontSize: 32, fontWeight: 700, color: "#2f7d4f", marginTop: 10 },
  savingsHint: { fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#5a7a64", marginTop: 4 },
  foodNote: { fontFamily: "system-ui, sans-serif", fontSize: 13, color: "#374151", marginTop: 14, padding: "10px 12px", background: "#f7f8f4", border: "1px solid #e5e7eb", borderRadius: 5 },
  foodWarn: { color: "#c0392b" },
  trendRow: { padding: "12px 0", borderBottom: "1px solid #f3f4f6" },
  trendHead: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  trendLabel: { fontFamily: "system-ui, sans-serif", fontSize: 14, fontWeight: 600, color: "#1f2937" },
  trendCurrent: { fontFamily: "system-ui, sans-serif", fontSize: 15, fontWeight: 700, marginLeft: "auto" },
  trendDiff: { fontFamily: "system-ui, sans-serif", fontSize: 12, fontWeight: 600, width: "100%", textAlign: "right" },
  spark: { display: "flex", alignItems: "flex-end", gap: 4, height: 42, marginTop: 8 },
  sparkCol: { flex: 1, display: "flex", alignItems: "flex-end", maxWidth: 40, height: "100%" },
  trendEmpty: { fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#9ca3af", alignSelf: "center" },
  panelHead: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 },
  panelTitle: { fontFamily: "system-ui, sans-serif", fontSize: 13, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", color: "#374151" },
  badge: { fontFamily: "system-ui, sans-serif", fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 12 },
  barTrack: { height: 10, background: "#e5e7eb", borderRadius: 5, overflow: "hidden" },
  barFill: { height: "100%", transition: "width 0.4s ease" },
  barMeta: { display: "flex", justifyContent: "space-between", fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#6b7280", marginTop: 10 },
  checkRow: { display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: "1px solid #f3f4f6" },
  checkbox: { width: 24, height: 24, borderRadius: 5, border: "2px solid #d1d5db", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, transition: "all 0.15s" },
  checkLabel: { fontFamily: "system-ui, sans-serif", fontSize: 15, fontWeight: 600, flex: 1 },
  inlineAmount: { fontFamily: "system-ui, sans-serif", border: "1px solid #e5e7eb", borderRadius: 4, padding: "6px 8px", fontSize: 14, width: 100, textAlign: "right", color: "#1f2937", background: "#fafafa" },
  tg: { fontFamily: "system-ui, sans-serif", color: "#9ca3af", fontSize: 14, marginLeft: -6 },
  checklistFoot: { display: "flex", justifyContent: "space-between", fontFamily: "system-ui, sans-serif", fontSize: 14, color: "#374151", marginTop: 14, paddingTop: 12, borderTop: "2px solid #1f2937" },
  form: { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 },
  input: { fontFamily: "system-ui, sans-serif", border: "1px solid #d1d5db", borderRadius: 4, padding: "10px 12px", fontSize: 14, background: "#fff" },
  btnPrimary: { display: "flex", alignItems: "center", gap: 6, fontFamily: "system-ui, sans-serif", background: "#1f2937", color: "#fff", border: "none", borderRadius: 4, padding: "10px 18px", fontSize: 14, fontWeight: 600, cursor: "pointer" },
  row: { display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #f3f4f6" },
  dot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  rowTitle: { fontFamily: "system-ui, sans-serif", fontSize: 14, fontWeight: 600, color: "#1f2937" },
  rowNote: { fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#9ca3af", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rowDate: { fontFamily: "system-ui, sans-serif", fontSize: 12, color: "#9ca3af", width: 60, textAlign: "right" },
  rowAmount: { fontFamily: "system-ui, sans-serif", fontSize: 15, fontWeight: 700, color: "#1f2937", width: 100, textAlign: "right" },
  iconBtn: { background: "none", border: "none", color: "#c0392b", cursor: "pointer", padding: 6, display: "flex" },
  footer: { fontFamily: "system-ui, sans-serif", fontSize: 13, color: "#6b7280", textAlign: "center", marginTop: 8, lineHeight: 1.6 },
};
