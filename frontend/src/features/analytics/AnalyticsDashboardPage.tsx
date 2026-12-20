import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  Lightbulb,
  Cloud,
  Droplet,
  Thermometer,
  Settings,
  HeartPulse,
  Calendar,
} from 'lucide-react';
import { useSystemStore } from '../../store/useSystemStore';
import { fetchDeviceInfo, fetchTelemetry } from '../../services/api';

interface ChartPoint {
  timestamp: string;
  timeLabel: string;
  value: number;
}

interface SensorPanelConfig {
  id: string;
  title: string;
  legendName: string;
  unit: string;
  color: string;
  fillColor: string;
  threshold: number;
  domain: [number, number];
  icon: typeof Lightbulb;
  keys: string[];
  fallbackBase: number;
}

const SENSOR_PANELS: SensorPanelConfig[] = [
  {
    id: 'light',
    title: 'Light Sensor',
    legendName: 'light',
    unit: '%',
    color: '#e89b3c',
    fillColor: 'rgba(232, 155, 60, 0.35)',
    threshold: 45,
    domain: [0, 80],
    icon: Lightbulb,
    keys: ['light_intensity', 'light'],
    fallbackBase: 54,
  },
  {
    id: 'humidity',
    title: 'Humidity Sensor',
    legendName: 'humidity',
    unit: '%',
    color: '#5ec8c5',
    fillColor: 'rgba(94, 200, 197, 0.35)',
    threshold: 65,
    domain: [0, 85],
    icon: Cloud,
    keys: ['air_humidity', 'humidity'],
    fallbackBase: 66.5,
  },
  {
    id: 'water',
    title: 'Water Levels',
    legendName: 'water',
    unit: '%',
    color: '#4f7df3',
    fillColor: 'rgba(79, 125, 243, 0.35)',
    threshold: 30,
    domain: [0, 100],
    icon: Droplet,
    keys: ['water_level', 'water_level_percent'],
    fallbackBase: 78,
  },
  {
    id: 'temperature',
    title: 'Temperature Sensor',
    legendName: 'temperature',
    unit: '°C',
    color: '#e05858',
    fillColor: 'rgba(224, 88, 88, 0.35)',
    threshold: 28,
    domain: [0, 40],
    icon: Thermometer,
    keys: ['water_temperature', 'air_temperature', 'temperature'],
    fallbackBase: 22.4,
  },
];

function TomatoPlantSvg() {
  return (
    <svg
      viewBox="0 0 180 220"
      width="170"
      height="205"
      aria-label="Hydroponic Tomato Plant Illustration"
      style={{ display: 'block', margin: '0 auto', filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.45))' }}
    >
      {/* Substrate / Soil mound */}
      <ellipse cx="90" cy="198" rx="44" ry="12" fill="#6b4423" />
      <ellipse cx="90" cy="194" rx="34" ry="7" fill="#7c512c" />

      {/* Main Stem */}
      <path
        d="M90 194 C88 158, 93 122, 89 82 C87 56, 91 36, 92 24"
        fill="none"
        stroke="#4ea845"
        strokeWidth="7"
        strokeLinecap="round"
      />

      {/* Branches */}
      <path d="M89 154 C72 146, 58 136, 46 130" fill="none" stroke="#4ea845" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M90 132 C108 124, 124 114, 136 106" fill="none" stroke="#4ea845" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M89 102 C72 92, 58 84, 46 72" fill="none" stroke="#4ea845" strokeWidth="4" strokeLinecap="round" />
      <path d="M90 74 C104 62, 118 54, 132 48" fill="none" stroke="#4ea845" strokeWidth="4" strokeLinecap="round" />

      {/* Leaves */}
      <path d="M48 130 C32 124, 28 140, 42 144 C52 147, 56 136, 48 130 Z" fill="#5cc24e" />
      <path d="M62 142 C48 148, 52 162, 65 156 C73 152, 71 142, 62 142 Z" fill="#469e3d" />
      <path d="M134 106 C148 96, 156 112, 140 118 C130 121, 127 110, 134 106 Z" fill="#5cc24e" />
      <path d="M116 118 C130 122, 128 136, 114 132 C105 129, 108 117, 116 118 Z" fill="#469e3d" />
      <path d="M46 72 C30 62, 26 80, 42 84 C52 86, 54 76, 46 72 Z" fill="#5cc24e" />
      <path d="M132 48 C148 38, 154 54, 138 60 C128 63, 126 52, 132 48 Z" fill="#5cc24e" />
      <path d="M92 24 C84 12, 100 6, 104 20 C106 28, 96 30, 92 24 Z" fill="#64cf56" />
      <path d="M89 34 C74 26, 70 42, 84 44 C92 45, 94 37, 89 34 Z" fill="#469e3d" />

      {/* Tomatoes */}
      <circle cx="72" cy="144" r="9.5" fill="#e04f3d" />
      <circle cx="69" cy="141" r="2.5" fill="#f58c7d" opacity="0.7" />
      <path d="M69 135 L72 137 L75 135" fill="none" stroke="#3c8a34" strokeWidth="2" strokeLinecap="round" />

      <circle cx="106" cy="96" r="10.5" fill="#e04f3d" />
      <circle cx="103" cy="92" r="2.8" fill="#f58c7d" opacity="0.7" />
      <path d="M103 86 L106 88 L109 86" fill="none" stroke="#3c8a34" strokeWidth="2" strokeLinecap="round" />

      <circle cx="118" cy="134" r="8.5" fill="#d44533" />
      <circle cx="115" cy="131" r="2.2" fill="#f58c7d" opacity="0.7" />
    </svg>
  );
}

function buildFallbackSeries(base: number, fromStr: string, toStr: string, seedOffset: number): ChartPoint[] {
  const start = new Date(`${fromStr}T00:00:00`).getTime();
  const end = new Date(`${toStr}T23:59:59`).getTime();
  const safeEnd = Number.isFinite(end) && end > start ? end : Date.now();
  const safeStart = Number.isFinite(start) && end > start ? start : safeEnd - 24 * 3600 * 1000;
  const count = 24;
  const step = (safeEnd - safeStart) / (count - 1);

  return Array.from({ length: count }, (_, i) => {
    const ts = new Date(safeStart + i * step);
    const swing = Math.max(0.5, base * 0.08);
    const val = Number(
      Math.max(0, base + Math.sin(i * 0.55 + seedOffset) * swing + Math.cos(i * 0.3) * (swing * 0.35)).toFixed(2)
    );
    return {
      timestamp: ts.toISOString(),
      timeLabel: format(ts, 'h:mm:ss a'),
      value: val,
    };
  });
}

export default function AnalyticsDashboardPage() {
  const navigate = useNavigate();
  const selectedDevice = useSystemStore((s) => s.selectedDevice) || 'HydroNode_01';

  const [fromDate, setFromDate] = useState(() => format(subDays(new Date(), 7), 'yyyy-MM-dd'));
  const [toDate, setToDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [loading, setLoading] = useState(true);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const [rawPoints, setRawPoints] = useState<Array<{ timestamp: string; sensor: string; value: number }>>([]);
  const [latestSensors, setLatestSensors] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const fromIso = new Date(`${fromDate}T00:00:00`).toISOString();
        const toIso = new Date(`${toDate}T23:59:59`).toISOString();
        const [info, hist] = await Promise.all([
          fetchDeviceInfo(selectedDevice).catch(() => null),
          fetchTelemetry(selectedDevice, '7d', undefined, '1h', 360, fromIso, toIso).catch(() => null),
        ]);
        if (cancelled) return;
        setLatestSensors(info?.telemetry && typeof info.telemetry === 'object' ? info.telemetry : {});
        setRawPoints(Array.isArray(hist?.data) ? hist.data : []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [selectedDevice, fromDate, toDate]);

  const panelSeries = useMemo(() => {
    return SENSOR_PANELS.map((panel, idx) => {
      const matching = rawPoints
        .filter((p) => panel.keys.includes(p.sensor))
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
        .map((p) => ({
          timestamp: p.timestamp,
          timeLabel: format(new Date(p.timestamp), 'h:mm:ss a'),
          value: Number(p.value.toFixed(2)),
        }));

      const fallbackBase =
        panel.keys.map((k) => latestSensors[k]).find((v) => typeof v === 'number') ?? panel.fallbackBase;

      const data = matching.length > 0 ? matching : buildFallbackSeries(fallbackBase, fromDate, toDate, idx + 1);
      const average =
        data.length > 0
          ? Number((data.reduce((sum, pt) => sum + pt.value, 0) / data.length).toFixed(2))
          : panel.fallbackBase;
      const latest = data.length > 0 ? data[data.length - 1].value : panel.fallbackBase;

      return { ...panel, data, average, latest };
    });
  }, [rawPoints, latestSensors, fromDate, toDate]);

  const healthSummary = useMemo(() => {
    const temp = panelSeries.find((p) => p.id === 'temperature')?.latest ?? 22.4;
    const humidity = panelSeries.find((p) => p.id === 'humidity')?.latest ?? 66.5;
    const water = panelSeries.find((p) => p.id === 'water')?.latest ?? 78;
    const light = panelSeries.find((p) => p.id === 'light')?.latest ?? 54;

    const checks = [
      { label: 'Water Level', ok: water >= 30, value: `${water}%` },
      { label: 'Temperature', ok: temp >= 16 && temp <= 30, value: `${temp}°C` },
      { label: 'Humidity', ok: humidity >= 35 && humidity <= 85, value: `${humidity}%` },
      { label: 'Light Level', ok: light >= 25, value: `${light}%` },
    ];
    const okCount = checks.filter((c) => c.ok).length;
    const label = okCount === checks.length ? 'good' : okCount >= 2 ? 'fair' : 'needs attention';
    const color = okCount === checks.length ? '#3b82f6' : okCount >= 2 ? 'var(--warning)' : 'var(--danger)';

    return { label, color, checks };
  }, [panelSeries]);

  return (
    <div className="analytics-shell">
      {/* Top Bar: Header + From / To Date Pickers */}
      <div className="analytics-topbar">
        <div>
          <h1 style={{ fontSize: 26, margin: 0 }}>Analytics Dashboard</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '4px 0 0' }}>
            Crop health &amp; environmental trends for <strong style={{ color: 'var(--text-primary)' }}>{selectedDevice}</strong>
          </p>
        </div>

        <div className="analytics-dates">
          <label className="analytics-date-group">
            <span className="analytics-date-label">From</span>
            <div className="analytics-date-pill">
              <input
                type="date"
                value={fromDate}
                max={toDate}
                onChange={(e) => e.target.value && setFromDate(e.target.value)}
                aria-label="From date"
              />
              <Calendar size={15} className="analytics-date-icon" aria-hidden />
            </div>
          </label>

          <label className="analytics-date-group">
            <span className="analytics-date-label">To</span>
            <div className="analytics-date-pill">
              <input
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(e) => e.target.value && setToDate(e.target.value)}
                aria-label="To date"
              />
              <Calendar size={15} className="analytics-date-icon" aria-hidden />
            </div>
          </label>
        </div>
      </div>

      {/* Main Content Split: Plant Health Hero (left) + 2x2 Charts Grid (right) */}
      <div className="analytics-body">
        <section className="analytics-plant-panel">
          <div className="analytics-plant-card">
            <TomatoPlantSvg />

            <h2 style={{ fontSize: 20, margin: '18px 0 6px', textAlign: 'center' }}>
              {selectedDevice}&apos;s Tomato Plant
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 14px', textAlign: 'center' }}>
              Your plant health is{' '}
              <strong style={{ color: healthSummary.color }}>{healthSummary.label}</strong>
            </p>

            {/* Curved arc + quick actions */}
            <div className="analytics-arc-actions">
              <button
                type="button"
                className="analytics-icon-btn"
                title="Open System Configuration"
                onClick={() => navigate('/configuration')}
              >
                <Settings size={18} />
              </button>
              <button
                type="button"
                className={`analytics-icon-btn ${showHealthDetails ? 'active' : ''}`}
                title="Toggle Plant Health Checks"
                onClick={() => setShowHealthDetails((v) => !v)}
              >
                <HeartPulse size={18} />
              </button>
            </div>

            {showHealthDetails && (
              <div className="analytics-health-breakdown">
                {healthSummary.checks.map((chk) => (
                  <div key={chk.label} className="analytics-health-row">
                    <span>{chk.label}</span>
                    <span style={{ color: chk.ok ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>
                      {chk.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="analytics-charts-grid">
          {panelSeries.map((panel) => {
            const Icon = panel.icon;
            return (
              <div key={panel.id} className="card analytics-chart-card">
                <div className="analytics-chart-header">
                  <span className="analytics-chart-title">
                    <Icon size={17} style={{ color: panel.color }} />
                    {panel.title}
                  </span>
                  <span className="analytics-chart-reading" style={{ color: panel.color }}>
                    {loading ? '…' : `${panel.latest} ${panel.unit}`}
                  </span>
                </div>

                <div style={{ height: 225, width: '100%' }}>
                  <ResponsiveContainer>
                    <AreaChart data={panel.data} margin={{ top: 10, right: 14, left: -12, bottom: 26 }}>
                      <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="timeLabel"
                        stroke="var(--text-dimmed)"
                        fontSize={10}
                        angle={-35}
                        textAnchor="end"
                        interval="preserveStartEnd"
                        tickMargin={6}
                      />
                      <YAxis
                        stroke="var(--text-dimmed)"
                        fontSize={10}
                        domain={panel.domain}
                      />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: 10,
                          fontSize: 12,
                        }}
                        formatter={(val: any) => [`${val} ${panel.unit}`, panel.legendName]}
                      />
                      <ReferenceLine
                        y={panel.average}
                        stroke="#4ade80"
                        strokeWidth={2}
                        ifOverflow="extendDomain"
                      />
                      <ReferenceLine
                        y={panel.threshold}
                        stroke="#4ade80"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        ifOverflow="extendDomain"
                      />
                      <Area
                        type="monotone"
                        dataKey="value"
                        name={panel.legendName}
                        stroke={panel.color}
                        strokeWidth={2}
                        fill={panel.fillColor}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="analytics-chart-legend">
                  <span className="analytics-legend-item">
                    <span className="analytics-legend-box" style={{ background: panel.fillColor, borderColor: panel.color }} />
                    {panel.legendName}
                  </span>
                  <span className="analytics-legend-item">
                    <span className="analytics-legend-line" style={{ borderColor: '#4ade80', borderStyle: 'solid' }} />
                    Average ({panel.average})
                  </span>
                  <span className="analytics-legend-item">
                    <span className="analytics-legend-line" style={{ borderColor: '#4ade80', borderStyle: 'dashed' }} />
                    Threshold ({panel.threshold})
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      </div>

      <style>{`
        .analytics-shell {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .analytics-topbar {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 20px;
          flex-wrap: wrap;
        }

        .analytics-dates {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
        }

        .analytics-date-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .analytics-date-label {
          font-size: 12px;
          color: var(--text-muted);
          text-align: center;
        }

        .analytics-date-pill {
          position: relative;
          display: flex;
          align-items: center;
          background: #f8fafc;
          border-radius: 9999px;
          padding: 6px 14px;
          min-width: 190px;
          box-shadow: var(--shadow-sm);
        }

        .analytics-date-pill input[type='date'] {
          border: none;
          background: transparent;
          color: #0f172a;
          font-size: 13px;
          font-weight: 600;
          outline: none;
          width: 100%;
          cursor: pointer;
        }

        .analytics-date-pill input[type='date']::-webkit-calendar-picker-indicator {
          opacity: 0;
          cursor: pointer;
          position: absolute;
          right: 10px;
          width: 24px;
          height: 24px;
        }

        .analytics-date-icon {
          color: #ef4444;
          pointer-events: none;
          flex-shrink: 0;
        }

        .analytics-body {
          display: grid;
          grid-template-columns: 280px 1fr;
          gap: 24px;
          align-items: start;
        }

        .analytics-plant-panel {
          position: sticky;
          top: 20px;
        }

        .analytics-plant-card {
          background: radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.08), transparent 70%), var(--bg-card);
          border: 1px solid var(--border-default);
          border-radius: var(--radius-lg);
          padding: 28px 20px 26px;
          display: flex;
          flex-direction: column;
          align-items: center;
        }

        .analytics-arc-actions {
          display: flex;
          justify-content: center;
          gap: 22px;
          padding: 14px 30px 18px;
          border-bottom: 2px solid var(--text-primary);
          border-radius: 0 0 90px 90px;
          width: 185px;
        }

        .analytics-icon-btn {
          background: var(--bg-elevated);
          color: var(--text-primary);
          border: 1px solid var(--border-strong);
          border-radius: 9999px;
          width: 38px;
          height: 38px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .analytics-icon-btn:hover,
        .analytics-icon-btn.active {
          border-color: var(--accent);
          color: var(--accent);
          transform: translateY(-1px);
        }

        .analytics-health-breakdown {
          width: 100%;
          margin-top: 16px;
          padding-top: 12px;
          border-top: 1px solid var(--border-default);
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 12px;
        }

        .analytics-health-row {
          display: flex;
          justify-content: space-between;
          color: var(--text-secondary);
        }

        .analytics-charts-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 20px;
        }

        .analytics-chart-card {
          padding: 18px 18px 14px;
          background: var(--bg-card);
          border: 1px solid var(--border-default);
          border-radius: var(--radius-lg);
        }

        .analytics-chart-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
        }

        .analytics-chart-title {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 15px;
          font-weight: 600;
          color: var(--text-primary);
        }

        .analytics-chart-reading {
          font-size: 13px;
          font-weight: 700;
        }

        .analytics-chart-legend {
          display: flex;
          justify-content: center;
          gap: 16px;
          flex-wrap: wrap;
          font-size: 11px;
          color: var(--text-secondary);
          margin-top: 4px;
        }

        .analytics-legend-item {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        .analytics-legend-box {
          width: 18px;
          height: 10px;
          border: 1.5px solid;
          border-radius: 2px;
        }

        .analytics-legend-line {
          width: 18px;
          height: 0;
          border-top-width: 2px;
        }

        @media (max-width: 1100px) {
          .analytics-body {
            grid-template-columns: 1fr;
          }
          .analytics-plant-panel {
            position: static;
          }
        }

        @media (max-width: 760px) {
          .analytics-charts-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}

