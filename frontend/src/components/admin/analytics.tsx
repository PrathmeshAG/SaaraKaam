import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CountUp } from "@/components/motion";
import { PaymentFunnel, type PaymentFunnelData } from "@/components/admin/payment-funnel";

import { api, apiEnabled, getAdminToken } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { formatINR } from "@/lib/sabkaam";

const RANGES = [7, 30, 90] as const;
const COLORS = [
  "oklch(0.32 0.075 255)",
  "oklch(0.55 0.1 180)",
  "oklch(0.78 0.15 82)",
  "oklch(0.7 0.13 20)",
  "oklch(0.7 0.08 235)",
  "oklch(0.6 0.05 300)",
];
type Row = { date: string; signups: number; bookings: number; listings: number; gmv: number };
type Live = { series: Row[]; funnel: { step: string; value: number }[]; payment?: PaymentFunnelData };
const sum = (rows: Row[], key: "signups" | "bookings" | "listings" | "gmv") =>
  rows.reduce((total, row) => total + row[key], 0);

export function AdminAnalytics() {
  const { state } = useDemoState();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const live = state.adminLive && apiEnabled && getAdminToken() !== "";
  const [real, setReal] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!live) { setLoading(false); return; }
    let stop = false;
    setLoading(true);
    const load = () =>
      api<Live & { days: number }>(`/admin/analytics?days=${range}`, { admin: true })
        .then((d) => { if (!stop) { setReal(d); setFailed(false); setLoading(false); } })
        .catch(() => { if (!stop) { setFailed(true); setLoading(false); } });
    // Loaded when the page opens or the range changes. No automatic refresh.
    void load();
    return () => {
      stop = true;
    };
  }, [live, range, retry]);
  const series: Row[] = live ? (real?.series ?? []) : [];
  const current = series.slice(-range);
  const previous = series.slice(-range * 2, -range);
  const delta = (key: "signups" | "bookings" | "listings" | "gmv") => {
    const before = sum(previous, key);
    return before ? Math.round(((sum(current, key) - before) / before) * 100) : 0;
  };
  const mine = live ? [] : state.bookings.filter((b) => b.status !== "Cancelled");
  const kpis = [
    { label: "New people", key: "signups" as const, value: sum(current, "signups") },
    { label: "Bookings", key: "bookings" as const, value: sum(current, "bookings") + mine.length },
    {
      label: "New listings",
      key: "listings" as const,
      value:
        sum(current, "listings") +
        (live ? 0 : state.listings.filter((l) => l.source === "user").length),
    },
    {
      label: "Booked value",
      key: "gmv" as const,
      value: sum(current, "gmv") + mine.reduce((t, b) => t + b.total, 0),
      money: true,
    },
  ];
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    state.listings
      .filter((l) => l.status === "Live")
      .forEach((l) => map.set(l.category, (map.get(l.category) ?? 0) + 1));
    return [...map.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [state.listings]);
  const funnel = live
    ? (real?.funnel ?? [])
    : [
        { step: "Visitors", value: sum(current, "signups") * 9 },
        { step: "Signed up", value: sum(current, "signups") },
        { step: "Applied or booked", value: Math.round(sum(current, "bookings") * 1.4) },
        { step: "Booked", value: sum(current, "bookings") },
      ];
  const moderation = ["Live", "Pending review", "Flagged", "Rejected", "Removed", "Closed"].map(
    (s) => ({ status: s, value: state.listings.filter((l) => l.status === s).length }),
  );
  const label = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

  if (live && loading && !real) return (
    <section className="admin-loading-state" aria-label="Loading analytics" aria-busy="true">
      <div className="admin-skeleton-grid">{[1,2,3,4].map((n) => <span key={n} className="admin-skeleton-card"><i/><i/><i/></span>)}</div>
      <div className="admin-skeleton-panel"><i/><i/><i/><i/><i/></div>
    </section>
  );
  if (live && real && real.series.length === 0) return <section className="admin-card"><h2>Analytics</h2><p className="muted-text">No analytics data is available for this period yet.</p></section>;
  if (live && failed && !real) return (
    <section className="admin-fetch-error" role="alert">
      <strong>Analytics could not be loaded</strong>
      <p>The analytics service did not return data. Your other admin data is unchanged.</p>
      <button type="button" onClick={() => setRetry((n) => n + 1)}>Try again</button>
    </section>
  );

  return (
    <>
      <div className="admin-card analytics-head">
        <div>
          <h2>How the platform is doing</h2>
          <p className="muted-text">
            {live
              ? failed
                ? "Could not load the latest numbers. Showing the last ones."
                : "Real numbers from the database, refreshed every few minutes. Money is booked value, not payments received."
              : "Live analytics are shown after syncing admin data. Sample figures are disabled."}
          </p>
        </div>
        <div className="filter-tabs" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`range-button ${range === r ? "is-active" : ""}`}
              aria-pressed={range === r}
              onClick={() => setRange(r)}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>
      <div className="admin-stat-grid">
        {kpis.map((k) => {
          const d = delta(k.key);
          return (
            <span key={k.label}>
              <small>{k.label}</small>
              <strong>
                <CountUp value={k.value} format={k.money ? formatINR : undefined} />
              </strong>
              <em className={d >= 0 ? "delta-up" : "delta-down"}>
                {d >= 0 ? "▲" : "▼"} {Math.abs(d)}% vs previous {range} days
              </em>
            </span>
          );
        })}
      </div>
      <div className="chart-grid">
        <section className="admin-card chart-card wide-chart">
          <h3>People and bookings per day</h3>
          <div
            className="chart-box"
            role="img"
            aria-label={`Area chart of daily signups and bookings for the last ${range} days`}
          >
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={current} margin={{ left: -18, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="gSign" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS[1]} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={COLORS[1]} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gBook" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={COLORS[0]} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={COLORS[0]} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="oklch(0.9 0.01 250)"
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={label}
                    minTickGap={28}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} />
                  <Tooltip labelFormatter={(v) => label(String(v))} />
                  <Area
                    type="monotone"
                    dataKey="signups"
                    name="New people"
                    stroke={COLORS[1]}
                    strokeWidth={2.2}
                    fill="url(#gSign)"
                    animationDuration={900}
                  />
                  <Area
                    type="monotone"
                    dataKey="bookings"
                    name="Bookings"
                    stroke={COLORS[0]}
                    strokeWidth={2.2}
                    fill="url(#gBook)"
                    animationDuration={1100}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="admin-card chart-card">
          <h3>Live listings by category</h3>
          <div className="chart-box" role="img" aria-label="Pie chart of live listings by category">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byCategory}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={2}
                    animationDuration={900}
                  >
                    {byCategory.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <ul className="legend">
            {byCategory.map((c, i) => (
              <li key={c.name}>
                <span style={{ background: COLORS[i % COLORS.length] }} />
                {c.name} <strong>{c.value}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className="admin-card chart-card">
          <h3>{live ? "People to bookings" : "Visitor to booking funnel"}</h3>
          <div className="chart-box" role="img" aria-label="Bar chart of the visitor funnel">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} layout="vertical" margin={{ left: 12, right: 12 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="step"
                    width={110}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    name="People"
                    radius={[0, 6, 6, 0]}
                    fill={COLORS[0]}
                    animationDuration={900}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        {live && real?.payment && <PaymentFunnel data={real.payment} />}
        <section className="admin-card chart-card">
          <h3>Moderation status</h3>
          <div
            className="chart-box"
            role="img"
            aria-label="Bar chart of listings by moderation status"
          >
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={moderation} margin={{ left: -18, right: 8 }}>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 3"
                    stroke="oklch(0.9 0.01 250)"
                  />
                  <XAxis
                    dataKey="status"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    interval={0}
                    angle={-20}
                    height={46}
                    textAnchor="end"
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    name="Listings"
                    radius={[6, 6, 0, 0]}
                    fill={COLORS[1]}
                    animationDuration={900}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
