import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, isOverdue, pct, STATUS_META } from '../../lib/format';
import type { Profile, Task } from '../../lib/types';
import { useTeamData } from '../features/useTeamData';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';

const RANGES = [4, 8, 12] as const;
type Range = (typeof RANGES)[number];
const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** Monday 00:00 (local) of the week containing `d`. */
function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - offset);
  return x;
}

interface Stats {
  approved: number;
  firstPass: number;
  withDue: number;
  onTime: number;
  cycleDays: number[];
}

function summarise(tasks: Task[]): Stats {
  const s: Stats = { approved: tasks.length, firstPass: 0, withDue: 0, onTime: 0, cycleDays: [] };
  for (const t of tasks) {
    if (t.revision_count === 0) s.firstPass++;
    if (t.due_date) {
      s.withDue++;
      if (t.approved_at && Date.parse(t.approved_at) <= Date.parse(t.due_date)) s.onTime++;
    }
    if (t.approved_at) s.cycleDays.push((Date.parse(t.approved_at) - Date.parse(t.created_at)) / DAY);
  }
  return s;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const fmtDays = (d: number | null) => (d === null ? '—' : d < 1 ? `${Math.round(d * 24)}h` : `${d.toFixed(1)}d`);

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Prevent spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(tasks: Task[]) {
  const header = ['Key', 'Title', 'Status', 'Priority', 'Assignee', 'Created', 'Due', 'Submitted', 'Approved', 'Revisions', 'Tags'];
  const rows = tasks.map((t) => [
    t.task_key,
    t.title,
    STATUS_META[t.status].label,
    t.priority,
    t.assignee?.full_name ?? '',
    t.created_at,
    t.due_date ?? '',
    t.completed_at ?? '',
    t.approved_at ?? '',
    t.revision_count,
    t.tags.join(' '),
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tasks-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Reports(props: { tasks: Task[]; people: Profile[] }) {
  const team = useTeamData({ tasks: props.tasks, people: props.people, earned: [] }, 'reports');
  const [range, setRange] = useState<Range>(8);
  const [asTable, setAsTable] = useState(false);

  const since = useMemo(() => weekStart(new Date(Date.now() - (range - 1) * WEEK)), [range]);
  const approvedInRange = useMemo(
    () => team.tasks.filter((t) => t.status === 'approved' && t.approved_at && Date.parse(t.approved_at) >= since.getTime()),
    [team.tasks, since],
  );
  const stats = useMemo(() => summarise(approvedInRange), [approvedInRange]);

  const weeks = useMemo(() => {
    const out = Array.from({ length: range }, (_, i) => {
      const start = new Date(since.getTime() + i * WEEK);
      return { start, count: 0 };
    });
    for (const t of approvedInRange) {
      const i = Math.floor((weekStart(new Date(t.approved_at!)).getTime() - since.getTime()) / WEEK);
      const w = out[Math.min(Math.max(i, 0), out.length - 1)];
      if (w) w.count++;
    }
    return out;
  }, [approvedInRange, range, since]);

  const devRows = useMemo(() => {
    const devs = team.people.filter((p) => p.role === 'dev' && p.status !== 'deactivated');
    return devs
      .map((d) => {
        const mine = approvedInRange.filter((t) => t.assigned_to === d.id);
        const s = summarise(mine);
        const open = team.tasks.filter((t) => t.assigned_to === d.id && t.status !== 'approved');
        return {
          dev: d,
          stats: s,
          open: open.length,
          overdue: open.filter((t) => isOverdue(t.due_date, t.status)).length,
        };
      })
      .sort((a, b) => b.stats.approved - a.stats.approved || a.dev.full_name.localeCompare(b.dev.full_name));
  }, [team.people, team.tasks, approvedInRange]);
  const maxDevApproved = Math.max(1, ...devRows.map((r) => r.stats.approved));

  const tiles = [
    { label: 'Tasks approved', value: String(stats.approved), foot: `Last ${range} weeks`, icon: 'task_alt' },
    { label: 'First-try approval rate', value: stats.approved ? `${pct(stats.firstPass, stats.approved)}%` : '—', foot: 'Approved with no change requests', icon: 'verified' },
    { label: 'On-time rate', value: stats.withDue ? `${pct(stats.onTime, stats.withDue)}%` : '—', foot: 'Approved by the due date', icon: 'event' },
    { label: 'Average cycle time', value: fmtDays(avg(stats.cycleDays)), foot: 'Created → approved', icon: 'timer' },
  ];

  return (
    <>
      <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-sm border border-outline-variant bg-surface-container-lowest p-0.5" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-[4px] px-gutter-md py-gutter-xs font-body text-label-md transition-colors ${
                range === r ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              {r} weeks
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-outline" onClick={() => downloadCsv(team.tasks)} disabled={!team.tasks.length}>
          <Icon name="download" size={18} /> Export all tasks (CSV)
        </button>
      </div>

      <section className="grid grid-cols-2 gap-gutter-md lg:grid-cols-4" aria-label="Summary">
        {tiles.map((t) => (
          <div key={t.label} className="card flex flex-col gap-gutter-xs p-gutter-lg">
            <span className="flex items-center gap-gutter-xs font-body text-label-md text-on-surface-variant">
              <Icon name={t.icon} size={16} /> {t.label}
            </span>
            <span className="font-headline text-headline-lg tabular-nums text-on-surface">{t.value}</span>
            <span className="font-body text-label-sm text-on-surface-variant">{t.foot}</span>
          </div>
        ))}
      </section>

      <section className="card flex flex-col gap-gutter-md p-gutter-lg md:p-gutter-xl">
        <header className="flex items-start justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Tasks approved per week</h2>
            <p className="font-body text-body-md text-on-surface-variant">Whole team, by the week a task was approved</p>
          </div>
          <button type="button" className="btn btn-outline btn-sm shrink-0" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            <Icon name={asTable ? 'bar_chart' : 'table_rows'} size={18} />
            {asTable ? 'Chart' : 'Table'}
          </button>
        </header>
        {asTable ? <WeeksTable weeks={weeks} /> : <WeeksChart weeks={weeks} />}
      </section>

      <section className="card overflow-hidden">
        <header className="p-gutter-lg md:px-gutter-xl">
          <h2 className="font-headline text-headline-md text-on-surface">By developer</h2>
          <p className="font-body text-body-md text-on-surface-variant">Last {range} weeks · open and overdue are as of now</p>
        </header>
        {devRows.length === 0 ? (
          <EmptyState icon="groups" title="No developers yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="border-y border-outline-variant bg-surface-container-low">
                <tr>
                  <th scope="col" className="th">Developer</th>
                  <th scope="col" className="th">Approved</th>
                  <th scope="col" className="th text-right">First try</th>
                  <th scope="col" className="th text-right">On time</th>
                  <th scope="col" className="th text-right">Avg cycle</th>
                  <th scope="col" className="th text-right">Open</th>
                  <th scope="col" className="th text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {devRows.map(({ dev, stats: s, open, overdue }) => (
                  <tr key={dev.id}>
                    <td className="td">
                      <a href={`/admin/team/${dev.id}`} className="flex items-center gap-gutter-sm whitespace-nowrap font-body text-title-md text-on-surface hover:text-primary hover:underline">
                        <Avatar name={dev.full_name} src={dev.avatar_url} size="sm" />
                        {dev.full_name}
                      </a>
                    </td>
                    <td className="td min-w-40">
                      <span className="flex items-center gap-gutter-sm">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-container-high" aria-hidden="true">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${(s.approved / maxDevApproved) * 100}%` }} />
                        </span>
                        <span className="w-6 text-right font-mono text-mono-md tabular-nums text-on-surface">{s.approved}</span>
                      </span>
                    </td>
                    <td className="td text-right font-mono text-mono-md tabular-nums text-on-surface">{s.approved ? `${pct(s.firstPass, s.approved)}%` : '—'}</td>
                    <td className="td text-right font-mono text-mono-md tabular-nums text-on-surface">{s.withDue ? `${pct(s.onTime, s.withDue)}%` : '—'}</td>
                    <td className="td text-right font-mono text-mono-md tabular-nums text-on-surface">{fmtDays(avg(s.cycleDays))}</td>
                    <td className="td text-right font-mono text-mono-md tabular-nums text-on-surface">{open}</td>
                    <td className={`td text-right font-mono text-mono-md tabular-nums ${overdue ? 'text-error' : 'text-on-surface'}`}>
                      {overdue ? (
                        <span className="inline-flex items-center gap-gutter-xs">
                          <Icon name="warning" size={14} />
                          {overdue}
                        </span>
                      ) : (
                        0
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function WeeksTable({ weeks }: { weeks: Array<{ start: Date; count: number }> }) {
  return (
    <table className="w-full border-collapse text-left">
      <thead className="border-b border-outline-variant">
        <tr>
          <th scope="col" className="th">Week of</th>
          <th scope="col" className="th text-right">Approved</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-outline-variant">
        {weeks.map((w) => (
          <tr key={w.start.toISOString()}>
            <td className="td font-body text-body-md text-on-surface">{fmtDate(w.start.toISOString())}</td>
            <td className="td text-right font-mono text-mono-md tabular-nums text-on-surface">{w.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Single-series column chart (SVG): ≤24px columns, 4px rounded tops, hairline grid, hover tooltip. */
function WeeksChart({ weeks }: { weeks: Array<{ start: Date; count: number }> }) {
  const [hover, setHover] = useState<number | null>(null);
  // Draw at the real pixel width so text stays at its intended size on every screen.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  const hasData = weeks.some((w) => w.count > 0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setW(Math.max(300, Math.round(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData]);
  const H = 240;
  const pad = { top: 16, right: 8, bottom: 28, left: 32 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const max = Math.max(...weeks.map((w) => w.count), 0);
  const step = max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : Math.ceil(max / 5 / 5) * 5;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const band = innerW / weeks.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;
  const last = weeks.length - 1;

  if (!hasData) {
    return <EmptyState icon="bar_chart" title="No approvals in this period" />;
  }

  return (
    <div ref={box} className="relative">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={`Tasks approved per week: ${weeks.map((w) => `${fmtDate(w.start.toISOString())} ${w.count}`).join(', ')}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke="var(--color-outline-variant)" strokeWidth={1} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-on-surface-variant font-mono" fontSize={11}>
              {t}
            </text>
          </g>
        ))}
        {weeks.map((w, i) => {
          const cx = pad.left + band * i + band / 2;
          const h = Math.max(0, y(0) - y(w.count));
          const r = Math.min(4, h, barW / 2);
          const x0 = cx - barW / 2;
          const y0 = y(w.count);
          // Rounded top, square base.
          const path = h
            ? `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${y(0)} Z`
            : '';
          return (
            <g key={w.start.toISOString()}>
              {path && <path d={path} fill="var(--color-primary)" opacity={hover === null || hover === i ? 1 : 0.55} />}
              {(i === last || hover === i) && w.count > 0 && (
                <text x={cx} y={y0 - 6} textAnchor="middle" className="fill-on-surface font-mono" fontSize={11} fontWeight={600}>
                  {w.count}
                </text>
              )}
              {(band >= 56 || i % 2 === last % 2) && (
                <text x={cx} y={H - 8} textAnchor="middle" className="fill-on-surface-variant font-mono" fontSize={11}>
                  {fmtDate(w.start.toISOString())}
                </text>
              )}
              {/* Hit target: the whole band, bigger than the mark. */}
              <rect
                x={pad.left + band * i}
                y={pad.top}
                width={band}
                height={innerH}
                fill="transparent"
                tabIndex={0}
                aria-label={`Week of ${fmtDate(w.start.toISOString())}: ${w.count} approved`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && weeks[hover] && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-sm border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-xs shadow-lg"
          style={{ left: `${((pad.left + band * hover + band / 2) / W) * 100}%` }}
        >
          <span className="block font-body text-title-md tabular-nums text-on-surface">{weeks[hover].count} approved</span>
          <span className="block font-body text-label-sm text-on-surface-variant">Week of {fmtDate(weeks[hover].start.toISOString())}</span>
        </div>
      )}
    </div>
  );
}
